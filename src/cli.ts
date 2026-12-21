/**
 * SecretGuard pre-commit CLI.
 *
 * Runs outside VS Code (from the Git pre-commit hook installed by the extension):
 * scans the staged changes for secrets and exits non-zero when any are found.
 *
 *   node secretguard-cli.js --staged [--root <repo>] [--quiet]
 */

import { parseCustomRules } from "./core/customRules";
import { readWorkspaceCustomRules, scanStagedChanges } from "./core/git";
import type { CustomRule, StagedScanResult } from "./core/types";

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

const defaultIo: CliIo = {
  out: (line) => console.log(line),
  err: (line) => console.error(line)
};

export interface CliOptions {
  root: string;
  quiet: boolean;
}

export function parseCliArgs(argv: string[], cwd: string = process.cwd()): CliOptions {
  let root = cwd;
  let quiet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      root = argv[i + 1];
      i++;
    } else if (arg === "--quiet") {
      quiet = true;
    }
  }
  return { root, quiet };
}

export async function runCli(argv: string[], io: CliIo = defaultIo, cwd: string = process.cwd()): Promise<number> {
  const options = parseCliArgs(argv, cwd);
  let customRules: CustomRule[] = [];
  try {
    customRules = parseCustomRules(await readWorkspaceCustomRules(options.root));
  } catch {
    customRules = [];
  }

  let result: StagedScanResult;
  try {
    result = await scanStagedChanges(options.root, { customRules });
  } catch (error) {
    io.err(`SecretGuard: pre-commit scan failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  if (!result.isGitRepo) {
    io.err("SecretGuard: not a Git repository — skipping the pre-commit secret scan.");
    return 0;
  }

  if (result.totalFindings === 0) {
    if (!options.quiet) {
      io.out(`SecretGuard: pre-commit scan passed (${result.filesScanned} staged file(s), no secrets detected).`);
    }
    return 0;
  }

  io.err(`SecretGuard: commit blocked — ${result.totalFindings} potential secret(s) found in staged changes.`);
  io.err("");
  for (const finding of result.findings) {
    const level = finding.severity === "error" ? "ERROR" : "WARN ";
    io.err(`  ${finding.path}:${finding.line}:${finding.column}  [${level}] ${finding.ruleName} (${finding.ruleId})  ${finding.preview}`);
  }
  io.err("");
  io.err("Fix: move the value to an environment variable or replace it with [REDACTED], then stage the change again.");
  io.err('Ignore a path or rule: add it to .secretguardignore (for example "rule:generic-password-assignment").');
  io.err("Emergency bypass: git commit --no-verify");
  return 1;
}

if (typeof require === "function" && typeof module !== "undefined" && require.main === module) {
  void runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
