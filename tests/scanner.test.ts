import { describe, expect, it } from "vitest";
import { ENTROPY_RULE_ID, compileCustomRules, maskSecret, scanText } from "../src/core/scanner";
import { TOKENS } from "./fixtures";

describe("scanner — positions, previews and summaries", () => {
  it("reports 1-based line and column of the secret value", () => {
    const text = ["// header", "const a = 1;", `const key = "${TOKENS.openai}";`, ""].join("\n");
    const result = scanText(text);
    expect(result.findings).toHaveLength(1);
    const finding = result.findings[0];
    expect(finding.ruleId).toBe("openai-api-key");
    expect(finding.line).toBe(3);
    expect(finding.column).toBe("const key = \"".length + 1);
    expect(finding.endLine).toBe(3);
    expect(finding.endColumn).toBe(finding.column + TOKENS.openai.length);
    expect(text.slice(finding.start, finding.end)).toBe(TOKENS.openai);
  });

  it("masks the preview and never embeds the raw secret in the finding", () => {
    const result = scanText(`const key = "${TOKENS.openai}";`);
    const finding = result.findings[0];
    expect(finding.preview).toBe(`${TOKENS.openai.slice(0, 4)}…${TOKENS.openai.slice(-4)}`);
    expect(JSON.stringify(finding)).not.toContain(TOKENS.openai);
  });

  it("maskSecret handles short, medium and long values", () => {
    expect(maskSecret("abcdefghijklmnop")).toBe("abcd…mnop");
    expect(maskSecret("abcdefgh")).toBe("ab…gh");
    expect(maskSecret("abc")).toBe("•••");
    expect(maskSecret("")).toBe("");
  });

  it("counts multiple findings, severities and byRule", () => {
    const text = [
      `const a = "${TOKENS.stripe}";`,
      `const b = "${TOKENS.githubPat}";`,
      `const c = "${TOKENS.googleAi}";`,
      `const password = "${TOKENS.genericPassword}";`
    ].join("\n");
    const result = scanText(text, { enableEntropy: false });
    expect(result.findings).toHaveLength(4);
    expect(result.errors).toBe(3);
    expect(result.warnings).toBe(1);
    expect(result.byRule["stripe-secret-key"]).toBe(1);
    expect(result.byRule["github-classic-pat"]).toBe(1);
    expect(result.byRule["generic-password-assignment"]).toBe(1);
  });
});

describe("scanner — overlap de-duplication", () => {
  it("prefers openrouter-api-key over the generic openai prefix", () => {
    const result = scanText(`const key = "${TOKENS.openrouter}";`);
    expect(result.findings.map((f) => f.ruleId)).toEqual(["openrouter-api-key"]);
  });

  it("prefers db-connection-string over url-embedded-password", () => {
    const result = scanText(`DATABASE_URL=postgres://appuser:${TOKENS.dbPassword}@db.example.com:5432/app`);
    expect(result.findings.map((f) => f.ruleId)).toEqual(["db-connection-string"]);
  });

  it("prefers private-key-block over private-key-header", () => {
    const result = scanText(TOKENS.privateKey);
    expect(result.findings.map((f) => f.ruleId)).toEqual(["private-key-block"]);
    expect(result.findings[0].line).toBe(1);
    expect(result.findings[0].endLine).toBe(3);
  });

  it("prefers an explicit rule over the entropy rule for the same string", () => {
    const result = scanText(`const x = "${TOKENS.highEntropy}";`, { enableEntropy: true });
    expect(result.findings.map((f) => f.ruleId)).toEqual(["high-entropy-string"]);

    const explicit = scanText(`const token = "${TOKENS.stripe}";`, { enableEntropy: true });
    expect(explicit.findings.map((f) => f.ruleId)).toEqual(["stripe-secret-key"]);
  });
});

describe("scanner — options", () => {
  it("respects disabledRuleIds from .secretguardignore rule: lines", () => {
    const text = `const key = "${TOKENS.openai}";\nconst s = "${TOKENS.stripe}";`;
    const result = scanText(text, { disabledRuleIds: ["openai-api-key"], enableEntropy: false });
    expect(result.findings.map((f) => f.ruleId)).toEqual(["stripe-secret-key"]);
  });

  it("can disable the entropy rule", () => {
    const text = `const signingValue = "${TOKENS.highEntropy}";`;
    expect(scanText(text).findings.map((f) => f.ruleId)).toEqual([ENTROPY_RULE_ID]);
    expect(scanText(text, { enableEntropy: false }).findings).toEqual([]);
    expect(scanText(text, { disabledRuleIds: [ENTROPY_RULE_ID] }).findings).toEqual([]);
  });

  it("honours a raised entropy threshold", () => {
    const text = `const signingValue = "${TOKENS.highEntropy}";`;
    expect(scanText(text, { entropyThreshold: 5.9 }).findings).toEqual([]);
  });

  it("truncates text over maxBytes and marks the result as truncated", () => {
    const text = `const a = 1;\n` + "x".repeat(40) + `\nconst key = "${TOKENS.openai}";`;
    const result = scanText(text, { maxBytes: 60 });
    expect(result.truncated).toBe(true);
    expect(result.scannedBytes).toBe(60);
    expect(result.findings).toEqual([]);
  });

  it("runs custom regex rules and supports the (?i) prefix", () => {
    const result = scanText('const t = "CORP_AbCdEfGhIjKlMnOpQrStUvWx";', {
      customRules: [
        { name: "Internal token", pattern: "(?i)corp_[A-Za-z0-9]{24}", severity: "error" },
        { name: "Broken", pattern: "([unclosed" }
      ]
    });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].ruleId).toBe("custom:internal-token");
    expect(result.findings[0].severity).toBe("error");
    expect(result.findings[0].ruleName).toBe("Internal token");
  });

  it("compileCustomRules skips blank and invalid entries", () => {
    const compiled = compileCustomRules([
      { name: "", pattern: "" },
      { name: "Broken", pattern: "(" },
      { name: "Dup", pattern: "one" },
      { name: "Dup", pattern: "two" }
    ]);
    expect(compiled).toHaveLength(2);
    expect(compiled[0].id).toBe("custom:dup");
    expect(compiled[1].id).toBe("custom:dup-2");
  });

  it("does not loop forever on zero-length regex matches", () => {
    const result = scanText("abc", { customRules: [{ name: "Empty", pattern: "x*" }] });
    expect(Array.isArray(result.findings)).toBe(true);
  });
});
