import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
  buildPreCommitHookScript,
  collectStagedFiles,
  installPreCommitHook,
  isGitRepository,
  isPreCommitHookInstalled,
  parseJsonc,
  readWorkspaceCustomRules,
  removePreCommitHook,
  resolveGitDir,
  scanStagedChanges
} from "../src/core/git";
import { TOKENS } from "./fixtures";

let root = "";
let plainDir = "";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
}

async function initRepo(dir: string): Promise<void> {
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  git(dir, "config", "user.email", "tester@example.com");
  git(dir, "config", "user.name", "Tester");
  git(dir, "config", "commit.gpgsign", "false");
}

async function write(dir: string, rel: string, content: string): Promise<void> {
  const full = path.join(dir, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-git-"));
  plainDir = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-nogit-"));
});

afterEach(async () => {
  if (root) await fs.rm(root, { recursive: true, force: true });
  if (plainDir) await fs.rm(plainDir, { recursive: true, force: true });
});

describe("git — staged scan", () => {
  it("reports not-a-git-repo for plain folders", async () => {
    expect(await isGitRepository(plainDir)).toBe(false);
    const result = await scanStagedChanges(plainDir);
    expect(result.isGitRepo).toBe(false);
    expect(result.totalFindings).toBe(0);
    expect(await installPreCommitHook(plainDir, "/tmp/cli.js")).toMatchObject({ status: "no-git", hookPath: "" });
    expect(await removePreCommitHook(plainDir)).toMatchObject({ status: "no-git" });
  });

  it("scans only staged content, not unstaged working-tree edits", async () => {
    await initRepo(root);
    await write(root, "src/app.ts", `export const key = "${TOKENS.openai}";\n`);
    git(root, "add", "src/app.ts");
    await write(root, "src/draft.ts", `export const draft = "${TOKENS.stripe}";\n`);
    await write(root, "README.md", "# clean\n");
    git(root, "add", "README.md");

    const staged = await collectStagedFiles(root);
    expect(staged.map((file) => file.path).sort()).toEqual(["README.md", "src/app.ts"]);

    const result = await scanStagedChanges(root);
    expect(result.isGitRepo).toBe(true);
    expect(result.filesScanned).toBe(2);
    expect(result.totalFindings).toBe(1);
    expect(result.findings[0]).toMatchObject({ path: "src/app.ts", ruleId: "openai-api-key", severity: "error" });
    expect(result.findings.some((finding) => finding.path === "src/draft.ts")).toBe(false);
  });

  it("uses the staged version even when the working tree was fixed afterwards", async () => {
    await initRepo(root);
    await write(root, "config.ts", `export const key = "${TOKENS.openai}";\n`);
    git(root, "add", "config.ts");
    await write(root, "config.ts", "export const key = process.env.OPENAI_API_KEY;\n");

    const result = await scanStagedChanges(root);
    expect(result.totalFindings).toBe(1);
  });

  it("respects .secretguardignore and custom rules from .vscode/settings.json", async () => {
    await initRepo(root);
    await write(root, ".secretguardignore", "generated/\nrule:generic-password-assignment\n");
    await write(root, "generated/bundle.js", `const a = "${TOKENS.githubPat}";\n`);
    await write(root, "src/token.ts", `const t = "corp_AbCdEfGhIjKlMnOpQrStUvWx";\nconst password = "${TOKENS.genericPassword}";\n`);
    await write(
      root,
      ".vscode/settings.json",
      `{\n  // comment\n  "editor.tabSize": 2,\n  "secretguard.customRules": [\n    { "name": "Corp token", "pattern": "corp_[A-Za-z0-9]{24}", "severity": "error" },\n  ],\n}\n`
    );
    git(root, "add", "-A");

    const customRules = await readWorkspaceCustomRules(root);
    expect(customRules).toHaveLength(1);

    const result = await scanStagedChanges(root, { customRules: customRules as any });
    expect(result.findings.map((finding) => finding.ruleId)).toEqual(["custom:corp-token"]);
    expect(result.findings[0].path).toBe("src/token.ts");
  });

  it("returns zero staged files on a clean repository", async () => {
    await initRepo(root);
    await write(root, "a.txt", "hello\n");
    git(root, "add", "a.txt");
    git(root, "commit", "-q", "-m", "init");
    const result = await scanStagedChanges(root);
    expect(result.isGitRepo).toBe(true);
    expect(result.filesScanned).toBe(0);
    expect(result.totalFindings).toBe(0);
  });
});

describe("git — pre-commit hook management", () => {
  it("builds a Node hook script that calls the bundled CLI", () => {
    const script = buildPreCommitHookScript("/ext path/dist/secretguard-cli.js");
    expect(script.startsWith("#!/usr/bin/env node")).toBe(true);
    expect(script).toContain("SecretGuard pre-commit guard");
    expect(script).toContain('"/ext path/dist/secretguard-cli.js"');
    expect(script).toContain("--staged");
    expect(script).toContain("process.exit");
  });

  it("installs, detects and removes the hook", async () => {
    await initRepo(root);
    const gitDir = await resolveGitDir(root);
    expect(gitDir).toBe(path.join(root, ".git"));

    const cliPath = path.join(root, "dist/secretguard-cli.js");
    const installed = await installPreCommitHook(root, cliPath);
    expect(installed.status).toBe("installed");
    expect(installed.hookPath).toBe(path.join(root, ".git/hooks/pre-commit"));
    const content = await fs.readFile(installed.hookPath, "utf8");
    expect(content).toContain("SecretGuard pre-commit guard");
    expect(content).toContain(cliPath);
    const stat = await fs.stat(installed.hookPath);
    expect(stat.mode & 0o111).not.toBe(0);
    expect(await isPreCommitHookInstalled(root)).toBe(true);

    const again = await installPreCommitHook(root, cliPath);
    expect(again.status).toBe("already-installed");

    const removed = await removePreCommitHook(root);
    expect(removed.status).toBe("removed");
    expect(await isPreCommitHookInstalled(root)).toBe(false);
    expect((await removePreCommitHook(root)).status).toBe("not-installed");
  });

  it("never overwrites a foreign hook without force, and backs it up when forced", async () => {
    await initRepo(root);
    const hookPath = path.join(root, ".git/hooks/pre-commit");
    await fs.mkdir(path.dirname(hookPath), { recursive: true });
    await fs.writeFile(hookPath, "#!/bin/sh\necho foreign hook\n", "utf8");

    const blocked = await installPreCommitHook(root, "/cli.js");
    expect(blocked.status).toBe("existing-hook");
    expect(await fs.readFile(hookPath, "utf8")).toBe("#!/bin/sh\necho foreign hook\n");

    const forced = await installPreCommitHook(root, "/cli.js", { force: true, now: Date.UTC(2026, 11, 21, 12, 0, 0) });
    expect(forced.status).toBe("installed");
    expect(forced.backupPath).toBeTruthy();
    expect(await fs.readFile(forced.backupPath!, "utf8")).toBe("#!/bin/sh\necho foreign hook\n");
    expect(await fs.readFile(hookPath, "utf8")).toContain("SecretGuard pre-commit guard");
  });

  it("refuses to remove a foreign hook", async () => {
    await initRepo(root);
    const hookPath = path.join(root, ".git/hooks/pre-commit");
    await fs.mkdir(path.dirname(hookPath), { recursive: true });
    await fs.writeFile(hookPath, "#!/bin/sh\necho foreign hook\n", "utf8");
    const res = await removePreCommitHook(root);
    expect(res.status).toBe("foreign-hook");
    expect(await fs.readFile(hookPath, "utf8")).toContain("foreign hook");
  });
});

describe("git — JSONC parsing", () => {
  it("strips comments and trailing commas without touching strings", () => {
    const text = `{\n  // line comment\n  "url": "https://example.com/a//b",\n  /* block */\n  "list": [1, 2,],\n}`;
    expect(parseJsonc(text)).toEqual({ url: "https://example.com/a//b", list: [1, 2] });
  });

  it("returns [] for missing or invalid settings files", async () => {
    expect(await readWorkspaceCustomRules(plainDir)).toEqual([]);
    await write(plainDir, ".vscode/settings.json", "{ not json ]");
    expect(await readWorkspaceCustomRules(plainDir)).toEqual([]);
  });
});
