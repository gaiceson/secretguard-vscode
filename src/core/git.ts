/**
 * Git integration (Pro): staged-change scanning and the pre-commit guard.
 */

import { execFile } from "node:child_process";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";
import { DEFAULT_MAX_FILE_BYTES, HOOK_FILE_NAME, HOOK_MARKER, IGNORE_FILE_NAME } from "../config";
import { scanText } from "./scanner";
import { isBinaryPath, readSecretGuardIgnore } from "./workspace";
import type { FileScanResult, ScanOptions, StagedScanResult, WorkspaceFinding } from "./types";

const execFileAsync = promisify(execFile);

export interface GitRunResult {
  stdout: string;
  stderr: string;
}

export interface GitRunner {
  run(args: string[], options?: { cwd?: string }): Promise<GitRunResult>;
}

export const defaultGitRunner: GitRunner = {
  async run(args: string[]): Promise<GitRunResult> {
    const { stdout, stderr } = await execFileAsync("git", args, {
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true
    });
    return { stdout: String(stdout), stderr: String(stderr) };
  }
};

export async function isGitRepository(root: string, git: GitRunner = defaultGitRunner): Promise<boolean> {
  try {
    const result = await git.run(["-C", root, "rev-parse", "--is-inside-work-tree"]);
    return result.stdout.trim() === "true";
  } catch {
    return false;
  }
}

export async function resolveGitDir(root: string, git: GitRunner = defaultGitRunner): Promise<string | null> {
  try {
    const result = await git.run(["-C", root, "rev-parse", "--git-dir"]);
    const dir = result.stdout.trim();
    if (!dir) return null;
    return path.isAbsolute(dir) ? dir : path.resolve(root, dir);
  } catch {
    return null;
  }
}

export interface StagedFile {
  path: string;
  content: string;
}

/** Lists staged (index) files with their staged content — what a commit would contain. */
export async function collectStagedFiles(root: string, git: GitRunner = defaultGitRunner): Promise<StagedFile[]> {
  if (!(await isGitRepository(root, git))) return [];
  let listed = "";
  try {
    const result = await git.run(["-C", root, "diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"]);
    listed = result.stdout;
  } catch {
    return [];
  }
  const paths = listed.split("\0").filter(Boolean);
  const files: StagedFile[] = [];
  for (const relPath of paths) {
    try {
      const shown = await git.run(["-C", root, "show", `:${relPath}`]);
      files.push({ path: relPath, content: shown.stdout });
    } catch {
      // File may be unreadable or a submodule entry — skip it.
    }
  }
  return files;
}

export interface StagedScanOptions extends ScanOptions {
  maxFileBytes?: number;
  git?: GitRunner;
}

export async function scanStagedChanges(root: string, options: StagedScanOptions = {}): Promise<StagedScanResult> {
  const rootAbs = path.resolve(root);
  const git = options.git ?? defaultGitRunner;
  const base: StagedScanResult = {
    root: rootAbs,
    isGitRepo: false,
    scannedAt: Date.now(),
    filesScanned: 0,
    files: [],
    findings: [],
    totalFindings: 0,
    errors: 0,
    warnings: 0,
    byRule: {}
  };
  if (!(await isGitRepository(rootAbs, git))) return base;

  const ignore = await readSecretGuardIgnore(rootAbs);
  const disabledRuleIds = [...new Set([...(options.disabledRuleIds ?? []), ...ignore.disabledRuleIds])];
  const maxBytes = options.maxFileBytes ?? options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;
  const staged = await collectStagedFiles(rootAbs, git);

  const files: FileScanResult[] = [];
  const findings: WorkspaceFinding[] = [];
  const byRule: Record<string, number> = {};
  let errors = 0;
  let warnings = 0;

  for (const file of staged.sort((a, b) => a.path.localeCompare(b.path))) {
    if (ignore.matcher.ignores(file.path) || ignore.matcher.ignoresDirectory(file.path)) continue;
    if (isBinaryPath(file.path)) continue;
    if (file.content.slice(0, 8000).includes("\u0000")) continue;
    let text = file.content;
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const result = scanText(text, { ...options, disabledRuleIds, maxBytes });
    files.push({
      path: file.path,
      bytes: Buffer.byteLength(text, "utf8"),
      findings: result.findings,
      truncated: result.truncated || undefined
    });
    for (const finding of result.findings) {
      findings.push({ ...finding, path: file.path });
      byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
      if (finding.severity === "error") errors++;
      else warnings++;
    }
  }

  return {
    root: rootAbs,
    isGitRepo: true,
    scannedAt: Date.now(),
    filesScanned: files.length,
    files,
    findings,
    totalFindings: findings.length,
    errors,
    warnings,
    byRule
  };
}

/* ------------------------------------------------------------------ */
/* Pre-commit hook                                                     */
/* ------------------------------------------------------------------ */

export function buildPreCommitHookScript(cliPath: string): string {
  const posixCliPath = cliPath.split(path.sep).join("/");
  return [
    "#!/usr/bin/env node",
    `// ${HOOK_MARKER} — installed by the SecretGuard VS Code extension.`,
    "// Scans staged Git changes for API keys, tokens and secrets and blocks the commit if any are found.",
    "// Remove it with the command: SecretGuard: Remove Pre-commit Guard (Pro)",
    'const { spawnSync } = require("node:child_process");',
    `const cli = ${JSON.stringify(posixCliPath)};`,
    'const result = spawnSync(process.execPath, [cli, "--staged", "--root", process.cwd()], { stdio: "inherit" });',
    'if (result.error) {',
    '  console.error("SecretGuard pre-commit guard could not run:", result.error.message);',
    '  process.exit(1);',
    "}",
    'process.exit(typeof result.status === "number" ? result.status : 1);',
    ""
  ].join("\n");
}

export type HookInstallStatus = "installed" | "already-installed" | "existing-hook" | "no-git";
export interface HookInstallResult {
  status: HookInstallStatus;
  hookPath: string;
  backupPath?: string;
}

export async function installPreCommitHook(
  root: string,
  cliPath: string,
  options: { force?: boolean; now?: number; git?: GitRunner } = {}
): Promise<HookInstallResult> {
  const rootAbs = path.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return { status: "no-git", hookPath: "" };
  const hooksDir = path.join(gitDir, "hooks");
  const hookPath = path.join(hooksDir, HOOK_FILE_NAME);
  await fsp.mkdir(hooksDir, { recursive: true });

  let existing: string | null = null;
  try {
    existing = await fsp.readFile(hookPath, "utf8");
  } catch {
    existing = null;
  }
  if (existing !== null) {
    if (existing.includes(HOOK_MARKER)) return { status: "already-installed", hookPath };
    if (!options.force) return { status: "existing-hook", hookPath };
  }

  let backupPath: string | undefined;
  if (existing !== null) {
    const stamp = new Date(options.now ?? Date.now()).toISOString().replace(/[:.]/g, "-");
    backupPath = `${hookPath}.secretguard-backup-${stamp}`;
    await fsp.writeFile(backupPath, existing, "utf8");
    await fsp.chmod(backupPath, 0o755);
  }

  await fsp.writeFile(hookPath, buildPreCommitHookScript(cliPath), "utf8");
  await fsp.chmod(hookPath, 0o755);
  return backupPath ? { status: "installed", hookPath, backupPath } : { status: "installed", hookPath };
}

export type HookRemoveStatus = "removed" | "not-installed" | "foreign-hook" | "no-git";
export interface HookRemoveResult {
  status: HookRemoveStatus;
  hookPath: string;
}

export async function removePreCommitHook(root: string, options: { git?: GitRunner } = {}): Promise<HookRemoveResult> {
  const rootAbs = path.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return { status: "no-git", hookPath: "" };
  const hookPath = path.join(gitDir, "hooks", HOOK_FILE_NAME);
  let existing: string;
  try {
    existing = await fsp.readFile(hookPath, "utf8");
  } catch {
    return { status: "not-installed", hookPath };
  }
  if (!existing.includes(HOOK_MARKER)) return { status: "foreign-hook", hookPath };
  await fsp.unlink(hookPath);
  return { status: "removed", hookPath };
}

export async function isPreCommitHookInstalled(root: string, options: { git?: GitRunner } = {}): Promise<boolean> {
  const rootAbs = path.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return false;
  try {
    const content = await fsp.readFile(path.join(gitDir, "hooks", HOOK_FILE_NAME), "utf8");
    return content.includes(HOOK_MARKER);
  } catch {
    return false;
  }
}

/**
 * Reads custom regex rules from the workspace's `.vscode/settings.json`
 * (`secretguard.customRules`), so the pre-commit CLI honours the same rules
 * as the editor. Tolerates JSONC comments and trailing commas.
 */
export async function readWorkspaceCustomRules(root: string): Promise<unknown[]> {
  try {
    const raw = await fsp.readFile(path.join(root, ".vscode", "settings.json"), "utf8");
    const parsed = parseJsonc(raw);
    if (!parsed || typeof parsed !== "object") return [];
    const rules = (parsed as Record<string, unknown>)["secretguard.customRules"];
    return Array.isArray(rules) ? rules : [];
  } catch {
    return [];
  }
}

/** Minimal JSON-with-comments / trailing-comma parser for `.vscode/settings.json`. */
export function parseJsonc(text: string): unknown {
  let out = "";
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      continue;
    }
    out += ch;
  }
  // Remove trailing commas before } or ]
  const cleaned = out.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(cleaned);
}

export { IGNORE_FILE_NAME };
