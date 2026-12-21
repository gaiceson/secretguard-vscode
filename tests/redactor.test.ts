import { describe, expect, it } from "vitest";
import { applyRedaction, applyRedactions, REDACTED_TOKEN, sanitizeEnvName, suggestEnvName, toEnvName } from "../src/core/redactor";
import { scanText } from "../src/core/scanner";
import { TOKENS } from "./fixtures";

describe("redactor — environment variable names", () => {
  it("converts identifiers to UPPER_SNAKE_CASE", () => {
    expect(toEnvName("apiKey")).toBe("API_KEY");
    expect(toEnvName("stripeSecretKey")).toBe("STRIPE_SECRET_KEY");
    expect(toEnvName("openai_api_key")).toBe("OPENAI_API_KEY");
    expect(toEnvName("SMTP-Password")).toBe("SMTP_PASSWORD");
    expect(toEnvName("1password")).toBe("SECRET_1PASSWORD");
    expect(toEnvName("***")).toBe("SECRET_KEY");
  });

  it("sanitizes env names", () => {
    expect(sanitizeEnvName("my key!")).toBe("my_key");
    expect(sanitizeEnvName("")).toBe("SECRET_KEY");
    expect(sanitizeEnvName("9lives")).toBe("SECRET_9lives");
  });

  it("suggests names from the surrounding assignment", () => {
    const text = `const stripeSecretKey = "${TOKENS.stripe}";`;
    const finding = scanText(text).findings[0];
    expect(suggestEnvName(text, finding)).toBe("STRIPE_SECRET_KEY");

    const env = `STRIPE_SECRET_KEY=${TOKENS.stripe}`;
    const envFinding = scanText(env).findings[0];
    expect(suggestEnvName(env, envFinding)).toBe("STRIPE_SECRET_KEY");

    const json = `{\n  "stripeSecretKey": "${TOKENS.stripe}"\n}`;
    const jsonFinding = scanText(json).findings[0];
    expect(suggestEnvName(json, jsonFinding)).toBe("STRIPE_SECRET_KEY");

    const typed = `const stripeSecretKey: string = "${TOKENS.stripe}";`;
    expect(suggestEnvName(typed, scanText(typed).findings[0])).toBe("STRIPE_SECRET_KEY");
  });

  it("falls back to rule hints for generic identifiers or bare values", () => {
    const generic = `const value = "${TOKENS.openai}";`;
    expect(suggestEnvName(generic, scanText(generic).findings[0])).toBe("OPENAI_API_KEY");

    const bare = `{"key": "${TOKENS.stripe}"}`;
    expect(suggestEnvName(bare, scanText(bare).findings[0])).toBe("STRIPE_SECRET_KEY");

    const jwtText = `const token = "${TOKENS.jwt}";`;
    expect(suggestEnvName(jwtText, scanText(jwtText).findings[0])).toBe("JWT_SECRET");

    const unknown = `"abc1234567890xyz"`;
    expect(suggestEnvName(unknown, { start: 1, ruleId: "some-unknown-rule" })).toBe("SECRET_KEY");
  });
});

describe("redactor — applying fixes", () => {
  it("replaces the secret range with [REDACTED] or process.env.<NAME>", () => {
    const text = `const key = "${TOKENS.openai}";`;
    const finding = scanText(text).findings[0];
    expect(applyRedaction(text, finding, "redacted")).toBe('const key = "[REDACTED]";');
    expect(applyRedaction(text, finding, "env", "OPENAI_API_KEY")).toBe("const key = process.env.OPENAI_API_KEY;");
    expect(applyRedaction(text, finding, "env", "bad name!")).toBe("const key = process.env.bad_name;");
  });

  it("only replaces the secret value, keeping the rest of the line intact", () => {
    const text = `const h = { Authorization: "Bearer ${TOKENS.bearer}", other: 1 };`;
    const finding = scanText(text).findings[0];
    const fixed = applyRedaction(text, finding, "redacted");
    expect(fixed).toBe('const h = { Authorization: "Bearer [REDACTED]", other: 1 };');
    expect(fixed).not.toContain(TOKENS.bearer);
  });

  it("applies multiple redactions from the end without shifting offsets", () => {
    const text = `const a = "${TOKENS.openai}";\nconst b = "${TOKENS.stripe}";\nconst c = 1;`;
    const findings = scanText(text).findings;
    expect(findings).toHaveLength(2);
    const out = applyRedactions(text, findings, "redacted");
    expect(out).toBe('const a = "[REDACTED]";\nconst b = "[REDACTED]";\nconst c = 1;');
    expect(out).not.toContain(TOKENS.openai);
    expect(out).not.toContain(TOKENS.stripe);
  });

  it("uses per-finding env names when provided", () => {
    const text = `const a = "${TOKENS.openai}";\nconst b = "${TOKENS.stripe}";`;
    const findings = scanText(text).findings;
    const out = applyRedactions(text, findings, "env", (f) => suggestEnvName(text, f));
    expect(out).toBe("const a = process.env.A;\nconst b = process.env.B;");
  });

  it("exposes the REDACTED token constant", () => {
    expect(REDACTED_TOKEN).toBe("[REDACTED]");
  });
});
