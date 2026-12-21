import { describe, expect, it } from "vitest";
import { RULE_COUNT, RULE_ENV_HINTS, SECRET_RULES, ruleById } from "../src/core/rules";
import { scanText } from "../src/core/scanner";
import { BENIGN_SAMPLES, RULE_SAMPLES } from "./fixtures";

describe("rules — catalog integrity", () => {
  it("ships 30+ built-in secret patterns with unique ids", () => {
    expect(RULE_COUNT).toBeGreaterThanOrEqual(30);
    const ids = SECRET_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every rule has a name, description, category, severity and compilable regex", () => {
    for (const rule of SECRET_RULES) {
      expect(rule.id).toMatch(/^[a-z0-9-]+$/);
      expect(rule.name.length).toBeGreaterThan(2);
      expect(rule.description.endsWith(".")).toBe(true);
      expect(["error", "warning"]).toContain(rule.severity);
      expect(["high", "medium"]).toContain(rule.confidence);
      expect(rule.category.length).toBeGreaterThan(1);
      expect(() => new RegExp(rule.pattern.source, rule.pattern.flags + "g")).not.toThrow();
      expect(ruleById(rule.id)).toBe(rule);
    }
  });

  it("has process.env name hints for every built-in rule (plus the entropy rule)", () => {
    for (const rule of SECRET_RULES) {
      expect(RULE_ENV_HINTS[rule.id], `missing env hint for ${rule.id}`).toBeTruthy();
    }
    expect(RULE_ENV_HINTS["high-entropy-string"]).toBeTruthy();
  });

  it("has a positive sample for every explicit rule", () => {
    const sampled = new Set(RULE_SAMPLES.map((sample) => sample.ruleId));
    for (const rule of SECRET_RULES) {
      expect(sampled.has(rule.id), `missing sample for ${rule.id}`).toBe(true);
    }
  });
});

describe("rules — positive samples", () => {
  it.each(RULE_SAMPLES.map((sample) => [sample.ruleId, sample] as const))("%s is detected", (ruleId, sample) => {
    const result = scanText(sample.text);
    expect(result.findings.length, `no finding for ${ruleId}: ${sample.text}`).toBeGreaterThan(0);
    expect(result.findings[0].ruleId).toBe(ruleId);
  });

  it("reports the exact secret value range (capturing groups)", () => {
    const stripe = scanText(`const stripeKey = "${RULE_SAMPLES.find((s) => s.ruleId === "stripe-secret-key")!.text.split('"')[1]}";`);
    expect(stripe.findings).toHaveLength(1);
    expect(stripe.findings[0].ruleId).toBe("stripe-secret-key");
    expect(stripe.findings[0].length).toBeGreaterThan(20);
  });
});

describe("rules — benign samples & false positives", () => {
  it.each(BENIGN_SAMPLES.map((sample, index) => [index, sample] as const))("benign sample %i has no findings", (_index, sample) => {
    expect(scanText(sample).findings).toEqual([]);
  });

  it("ignores placeholder assignments such as your_api_key_here", () => {
    expect(scanText('const apiKey = "your_api_key_here";').findings).toEqual([]);
    expect(scanText("API_KEY=changeme12345").findings).toEqual([]);
    expect(scanText('password = "<enter password>"').findings).toEqual([]);
  });
});
