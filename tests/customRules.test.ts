import { describe, expect, it } from "vitest";
import { customRuleId, parseCustomRules, validateCustomPattern } from "../src/core/customRules";

describe("customRules — parsing", () => {
  it("keeps valid rules and normalizes severity", () => {
    const rules = parseCustomRules([
      { name: " Internal token ", pattern: " corp_[A-Za-z0-9]{32} ", severity: "error" },
      { name: "Other", pattern: "other_[0-9]+" },
      { name: "Bad severity", pattern: "x", severity: "critical" }
    ]);
    expect(rules).toEqual([
      { name: "Internal token", pattern: "corp_[A-Za-z0-9]{32}", severity: "error" },
      { name: "Other", pattern: "other_[0-9]+", severity: "warning" },
      { name: "Bad severity", pattern: "x", severity: "warning" }
    ]);
  });

  it("drops malformed items", () => {
    expect(parseCustomRules(undefined)).toEqual([]);
    expect(parseCustomRules("nope")).toEqual([]);
    expect(parseCustomRules([null, 1, "x", { name: "", pattern: "abc" }, { name: "No pattern" }, { pattern: "x" }])).toEqual([]);
  });
});

describe("customRules — validation", () => {
  it("accepts valid patterns", () => {
    expect(validateCustomPattern("corp_[A-Za-z0-9]{32}")).toBeNull();
    expect(validateCustomPattern("(?i)corp_[a-z0-9]+")).toBeNull();
  });

  it("rejects empty, overly long and invalid patterns", () => {
    expect(validateCustomPattern("")).toContain("empty");
    expect(validateCustomPattern("   ")).toContain("empty");
    expect(validateCustomPattern("a".repeat(501))).toContain("too long");
    expect(validateCustomPattern("([unclosed")).toContain("Invalid regular expression");
    expect(validateCustomPattern("(?i)")).toContain("empty");
  });

  it("builds stable rule ids", () => {
    expect(customRuleId("Internal Token")).toBe("custom:internal-token");
    expect(customRuleId("한글 룰")).toBe("custom:rule");
  });
});
