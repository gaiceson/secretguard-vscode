import { describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { buildJsonReport, buildMarkdownReport, timestampForFile } from "../src/core/report";
import { scanWorkspace } from "../src/core/workspace";
import { TOKENS } from "./fixtures";

const META = {
  productName: "SecretGuard",
  productVersion: "1.0.0",
  generatedAt: new Date("2026-12-21T12:00:00.000Z"),
  workspaceName: "demo-project"
};

async function makeWorkspace(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-report-"));
  await fs.mkdir(path.join(root, "src"), { recursive: true });
  await fs.writeFile(path.join(root, "src/config.ts"), `export const key = "${TOKENS.openai}";\nexport const ok = 1;\n`);
  await fs.writeFile(path.join(root, "src/clean.ts"), "export const hello = 'world';\n");
  await fs.writeFile(path.join(root, ".env"), `STRIPE_SECRET_KEY=${TOKENS.stripe}\n`);
  return root;
}

describe("report — markdown", () => {
  it("summarises findings with masked previews and no raw secrets", async () => {
    const root = await makeWorkspace();
    try {
      const result = await scanWorkspace(root);
      const markdown = buildMarkdownReport(result, META);
      expect(markdown).toContain("# SecretGuard Security Audit Report");
      expect(markdown).toContain("**Workspace:** demo-project");
      expect(markdown).toContain("**Generator:** SecretGuard 1.0.0");
      expect(markdown).toContain("**Findings:** 2");
      expect(markdown).toContain("## Summary by rule");
      expect(markdown).toContain("OpenAI API key (`openai-api-key`)");
      expect(markdown).toContain("### `src/config.ts`");
      expect(markdown).toContain("### `.env`");
      expect(markdown).toContain(TOKENS.openai.slice(0, 4) + "…");
      expect(markdown).not.toContain(TOKENS.openai);
      expect(markdown).not.toContain(TOKENS.stripe);
      expect(markdown).toContain("## Recommendations");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("reports a clean result when there are no findings", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-report-clean-"));
    try {
      await fs.writeFile(path.join(root, "clean.ts"), "export const ok = 1;\n");
      const markdown = buildMarkdownReport(await scanWorkspace(root), META);
      expect(markdown).toContain("No secrets or high-entropy credentials were detected");
      expect(markdown).toContain("**Findings:** 0");
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});

describe("report — JSON", () => {
  it("emits a structured report without raw secrets", async () => {
    const root = await makeWorkspace();
    try {
      const result = await scanWorkspace(root);
      const json = buildJsonReport(result, META);
      const parsed = JSON.parse(json);
      expect(parsed.generator).toBe("SecretGuard");
      expect(parsed.version).toBe("1.0.0");
      expect(parsed.generatedAt).toBe("2026-12-21T12:00:00.000Z");
      expect(parsed.workspace).toBe("demo-project");
      expect(parsed.summary.filesScanned).toBeGreaterThanOrEqual(3);
      expect(parsed.summary.totalFindings).toBe(2);
      expect(parsed.findings).toHaveLength(2);
      const finding = parsed.findings.find((f: any) => f.path === "src/config.ts");
      expect(finding).toMatchObject({ ruleId: "openai-api-key", line: 1, severity: "error", confidence: "high" });
      expect(finding.preview).toContain("…");
      expect(json).not.toContain(TOKENS.openai);
      expect(json).not.toContain(TOKENS.stripe);
      expect(Array.isArray(parsed.recommendations)).toBe(true);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("formats file-safe timestamps", () => {
    const stamp = timestampForFile(new Date(2026, 11, 21, 9, 5, 7));
    expect(stamp).toBe("20261221-090507");
  });
});
