import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { isBinaryPath, readSecretGuardIgnore, scanWorkspace } from "../src/core/workspace";
import { TOKENS } from "./fixtures";

let root = "";

async function write(rel: string, content: string | Buffer): Promise<void> {
  const full = path.join(root, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-ws-"));
});

afterEach(async () => {
  if (root) await fs.rm(root, { recursive: true, force: true });
});

describe("workspace — scanning", () => {
  it("scans text files, applies .secretguardignore and skips noise", async () => {
    await write(
      ".secretguardignore",
      ["# project ignore", "dist/", "*.log", "rule:generic-password-assignment"].join("\n")
    );
    await write("src/config.ts", `export const key = "${TOKENS.openai}";\nexport const pw = { password: "${TOKENS.genericPassword}" };\n`);
    await write("src/clean.ts", "export const ok = 1;\n");
    await write(".env", `STRIPE_SECRET_KEY=${TOKENS.stripe}\n`);
    await write("dist/bundle.js", `const leaked = "${TOKENS.githubPat}";\n`);
    await write("debug.log", `token = "${TOKENS.githubOauth}"\n`);
    await write("node_modules/pkg/index.js", `const x = "${TOKENS.googleAi}";\n`);
    await write("package-lock.json", `{"x": "${TOKENS.gitlab}"}\n`);
    await write("assets/logo.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));
    await write("notes/nul.txt", Buffer.from("abc\u0000def", "utf8"));

    const result = await scanWorkspace(root);
    const scannedPaths = result.files.map((file) => file.path);
    expect(scannedPaths).toEqual([".env", ".secretguardignore", "src/clean.ts", "src/config.ts"]);

    const paths = result.findings.map((finding) => finding.path);
    expect(paths).toContain("src/config.ts");
    expect(paths).toContain(".env");
    expect(paths).not.toContain("dist/bundle.js");
    expect(paths).not.toContain("debug.log");
    expect(paths).not.toContain("node_modules/pkg/index.js");
    expect(paths).not.toContain("package-lock.json");

    // rule:generic-password-assignment disabled via .secretguardignore
    expect(result.byRule["generic-password-assignment"]).toBeUndefined();
    expect(result.byRule["openai-api-key"]).toBe(1);
    expect(result.byRule["stripe-secret-key"]).toBe(1);

    expect(result.skippedReasons.ignored).toBeGreaterThanOrEqual(2);
    expect(result.skippedReasons["default_dir"]).toBeGreaterThanOrEqual(1);
    expect(result.skippedReasons.lockfile).toBeGreaterThanOrEqual(1);
    expect(result.skippedReasons.binary).toBeGreaterThanOrEqual(2);
  });

  it("respects maxFileBytes and records skipped reasons", async () => {
    await write("big.txt", "a".repeat(2000));
    await write("small.ts", `const key = "${TOKENS.googleAi}";\n`);
    const result = await scanWorkspace(root, { maxFileBytes: 500 });
    expect(result.files.map((file) => file.path)).toEqual(["small.ts"]);
    expect(result.skippedReasons.too_large).toBe(1);
    expect(result.totalFindings).toBe(1);
  });

  it("returns correct line/column metadata and error/warning counts", async () => {
    await write("src/a.ts", `// x\n// y\nconst key = "${TOKENS.stripe}";\nconst pw = "Tr0ub4dor&3xK";\nconst password = "Tr0ub4dor&3xK";\n`);
    const result = await scanWorkspace(root);
    const stripe = result.findings.find((finding) => finding.ruleId === "stripe-secret-key");
    expect(stripe).toMatchObject({ path: "src/a.ts", line: 3, column: 14, severity: "error" });
    expect(result.errors).toBe(1);
    expect(result.warnings).toBeGreaterThanOrEqual(1);
  });

  it("supports custom rules and disabling them", async () => {
    await write("src/token.ts", `const t = "corp_AbCdEfGhIjKlMnOpQrStUvWx";\n`);
    const enabled = await scanWorkspace(root, {
      customRules: [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }]
    });
    expect(enabled.findings.map((f) => f.ruleId)).toEqual(["custom:corp-token"]);

    const disabled = await scanWorkspace(root, {
      customRules: [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }],
      disabledRuleIds: ["custom:corp-token"]
    });
    expect(disabled.findings).toEqual([]);
  });

  it("returns an empty result for a missing directory and reports unreadable roots", async () => {
    const missing = await scanWorkspace(path.join(root, "does-not-exist"));
    expect(missing.filesScanned).toBe(0);
    expect(missing.filesSkipped).toBe(1);
    expect(missing.skippedReasons.unreadable).toBe(1);
  });
});

describe("workspace — helpers", () => {
  it("detects binary paths by extension", () => {
    expect(isBinaryPath("assets/logo.PNG")).toBe(true);
    expect(isBinaryPath("dist/archive.vsix")).toBe(true);
    expect(isBinaryPath("src/index.ts")).toBe(false);
    expect(isBinaryPath(".env")).toBe(false);
  });

  it("reads .secretguardignore or returns an empty rule set", async () => {
    const empty = await readSecretGuardIgnore(root);
    expect(empty.patternCount).toBe(0);
    await write(".secretguardignore", "dist/\n");
    const parsed = await readSecretGuardIgnore(root);
    expect(parsed.patternCount).toBe(1);
    expect(parsed.matcher.ignores("dist/x.js")).toBe(true);
  });
});
