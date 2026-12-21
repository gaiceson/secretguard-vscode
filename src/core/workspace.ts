/**
 * Workspace-wide scanning (Pro): walks a folder, respects `.secretguardignore`,
 * skips binaries / lock files / oversized files and runs the scanner on each
 * text file.
 */

import * as fsp from "node:fs/promises";
import * as path from "node:path";
import {
  ALWAYS_SKIPPED_DIRS,
  BINARY_EXTENSIONS,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_SKIPPED_FILE_NAMES,
  IGNORE_FILE_NAME
} from "../config";
import { EMPTY_IGNORE_RULES, parseSecretGuardIgnore, type SecretIgnoreRules } from "./ignore";
import { scanText } from "./scanner";
import type { FileScanResult, ScanOptions, WorkspaceFinding, WorkspaceScanResult } from "./types";

export function looksBinary(buffer: Uint8Array): boolean {
  const len = Math.min(buffer.length, 8000);
  for (let i = 0; i < len; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

export function isBinaryPath(relPath: string): boolean {
  const ext = path.extname(relPath.toLowerCase());
  return BINARY_EXTENSIONS.has(ext);
}

export function toPosixPath(p: string): string {
  return p.split(path.sep).join("/");
}

export async function readSecretGuardIgnore(root: string): Promise<SecretIgnoreRules> {
  try {
    const content = await fsp.readFile(path.join(root, IGNORE_FILE_NAME), "utf8");
    return parseSecretGuardIgnore(content);
  } catch {
    return EMPTY_IGNORE_RULES;
  }
}

export interface WorkspaceScanOptions extends ScanOptions {
  /** Files larger than this many bytes are skipped (default 512 KB). */
  maxFileBytes?: number;
}

export async function scanWorkspace(root: string, options: WorkspaceScanOptions = {}): Promise<WorkspaceScanResult> {
  const rootAbs = path.resolve(root);
  const ignore = await readSecretGuardIgnore(rootAbs);
  const disabledRuleIds = [...new Set([...(options.disabledRuleIds ?? []), ...ignore.disabledRuleIds])];
  const scanOptions: ScanOptions = { ...options, disabledRuleIds };
  const maxBytes = options.maxFileBytes ?? options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;

  const skippedReasons: Record<string, number> = {};
  const files: FileScanResult[] = [];
  const findings: WorkspaceFinding[] = [];
  const byRule: Record<string, number> = {};
  let filesSkipped = 0;
  let errors = 0;
  let warnings = 0;
  let truncatedFiles = 0;

  const skip = (reason: string): void => {
    filesSkipped++;
    skippedReasons[reason] = (skippedReasons[reason] ?? 0) + 1;
  };

  const walk = async (dirAbs: string, relDir: string): Promise<void> => {
    let entries;
    try {
      entries = await fsp.readdir(dirAbs, { withFileTypes: true });
    } catch {
      skip("unreadable");
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = path.join(dirAbs, entry.name);
      if (entry.isSymbolicLink()) {
        skip("symlink");
        continue;
      }
      if (entry.isDirectory()) {
        if (ALWAYS_SKIPPED_DIRS.includes(entry.name)) {
          skip("default_dir");
          continue;
        }
        if (ignore.matcher.ignoresDirectory(rel) || ignore.matcher.ignores(rel)) {
          skip("ignored");
          continue;
        }
        await walk(abs, rel);
        continue;
      }
      if (!entry.isFile()) {
        skip("other");
        continue;
      }
      if (DEFAULT_SKIPPED_FILE_NAMES.includes(entry.name)) {
        skip("lockfile");
        continue;
      }
      if (ignore.matcher.ignores(rel)) {
        skip("ignored");
        continue;
      }
      if (isBinaryPath(rel)) {
        skip("binary");
        continue;
      }
      let stat;
      try {
        stat = await fsp.stat(abs);
      } catch {
        skip("unreadable");
        continue;
      }
      if (stat.size > maxBytes) {
        skip("too_large");
        continue;
      }
      let buffer: Buffer;
      try {
        buffer = await fsp.readFile(abs);
      } catch {
        skip("unreadable");
        continue;
      }
      if (looksBinary(buffer)) {
        skip("binary");
        continue;
      }
      let text = buffer.toString("utf8");
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      const result = scanText(text, { ...scanOptions, maxBytes });
      files.push({
        path: rel,
        bytes: buffer.length,
        findings: result.findings,
        truncated: result.truncated || undefined
      });
      if (result.truncated) truncatedFiles++;
      for (const finding of result.findings) {
        findings.push({ ...finding, path: rel });
        byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
        if (finding.severity === "error") errors++;
        else warnings++;
      }
    }
  };

  try {
    const stat = await fsp.stat(rootAbs);
    if (!stat.isDirectory()) {
      return {
        root: rootAbs,
        scannedAt: Date.now(),
        filesScanned: 0,
        filesSkipped: 0,
        skippedReasons: { not_a_directory: 1 },
        files: [],
        findings: [],
        totalFindings: 0,
        errors: 0,
        warnings: 0,
        byRule: {},
        truncatedFiles: 0
      };
    }
  } catch {
    /* let walk report it as unreadable */
  }

  await walk(rootAbs, "");

  return {
    root: rootAbs,
    scannedAt: Date.now(),
    filesScanned: files.length,
    filesSkipped,
    skippedReasons,
    files,
    findings,
    totalFindings: findings.length,
    errors,
    warnings,
    byRule,
    truncatedFiles
  };
}
