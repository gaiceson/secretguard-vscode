import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { parseCliArgs, runCli } from "../src/cli";
import { TOKENS } from "./fixtures";

let root = "";
let plainDir = "";

async function initRepo(dir: string): Promise<void> {
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  execFileSync("git", ["-C", dir, "config", "user.email", "tester@example.com"]);
  execFileSync("git", ["-C", dir, "config", "user.name", "Tester"]);
  execFileSync("git", ["-C", dir, "config", "commit.gpgsign", "false"]);
}

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-cli-"));
  plainDir = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-cli-plain-"));
  await initRepo(root);
});

afterEach(async () => {
  if (root) await fs.rm(root, { recursive: true, force: true });
  if (plainDir) await fs.rm(plainDir, { recursive: true, force: true });
});

describe("cli — argument parsing", () => {
  it("parses --root and --quiet", () => {
    expect(parseCliArgs(["--staged", "--root", "/tmp/x", "--quiet"], "/cwd")).toEqual({ root: "/tmp/x", quiet: true });
    expect(parseCliArgs([], "/cwd")).toEqual({ root: "/cwd", quiet: false });
  });
});

describe("cli — pre-commit scan", () => {
  it("passes when nothing is staged", async () => {
    const { out, err, io } = capture();
    const code = await runCli(["--staged", "--root", root], io);
    expect(code).toBe(0);
    expect(out.join("\n")).toContain("pre-commit scan passed");
    expect(err).toEqual([]);
  });

  it("blocks a commit with staged secrets and prints masked previews only", async () => {
    await fs.writeFile(path.join(root, "config.ts"), `export const key = "${TOKENS.openai}";\n`);
    execFileSync("git", ["-C", root, "add", "config.ts"]);

    const { err, io } = capture();
    const code = await runCli(["--staged", "--root", root], io);
    expect(code).toBe(1);
    const output = err.join("\n");
    expect(output).toContain("commit blocked");
    expect(output).toContain("config.ts:1:21");
    expect(output).toContain("OpenAI API key (openai-api-key)");
    expect(output).toContain(TOKENS.openai.slice(0, 4) + "…");
    expect(output).not.toContain(TOKENS.openai);
    expect(output).toContain("git commit --no-verify");
    expect(output).toContain(".secretguardignore");
  });

  it("silences the success message with --quiet", async () => {
    const { out, io } = capture();
    const code = await runCli(["--staged", "--root", root, "--quiet"], io);
    expect(code).toBe(0);
    expect(out).toEqual([]);
  });

  it("applies custom rules from .vscode/settings.json", async () => {
    await fs.mkdir(path.join(root, ".vscode"), { recursive: true });
    await fs.writeFile(
      path.join(root, ".vscode/settings.json"),
      JSON.stringify({ "secretguard.customRules": [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }] })
    );
    await fs.writeFile(path.join(root, "token.ts"), `const t = "corp_AbCdEfGhIjKlMnOpQrStUvWx";\n`);
    execFileSync("git", ["-C", root, "add", "-A"]);

    const { err, io } = capture();
    const code = await runCli(["--staged", "--root", root], io);
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("custom:corp-token");
  });

  it("exits 0 outside a git repository", async () => {
    const { err, io } = capture();
    const code = await runCli(["--staged", "--root", plainDir], io);
    expect(code).toBe(0);
    expect(err.join("\n")).toContain("not a Git repository");
  });
});
