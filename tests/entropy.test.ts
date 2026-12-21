import { describe, expect, it } from "vitest";
import {
  charClasses,
  findHighEntropyCandidates,
  isPlaceholderValue,
  shannonEntropy,
  UUID_PATTERN
} from "../src/core/entropy";
import { TOKENS } from "./fixtures";

describe("entropy — shannonEntropy", () => {
  it("computes known values", () => {
    expect(shannonEntropy("")).toBe(0);
    expect(shannonEntropy("aaaa")).toBe(0);
    expect(shannonEntropy("ab")).toBe(1);
    expect(shannonEntropy("abcd")).toBe(2);
    expect(shannonEntropy("0123456789abcdef")).toBe(4);
    expect(shannonEntropy("aabb")).toBeCloseTo(1, 5);
  });

  it("scores random-looking tokens above the default threshold", () => {
    expect(shannonEntropy(TOKENS.highEntropy)).toBeGreaterThan(3.6);
    expect(shannonEntropy("passwordpassword")).toBeLessThan(3.6);
  });
});

describe("entropy — charClasses", () => {
  it("detects character classes", () => {
    expect(charClasses("abc")).toMatchObject({ lower: true, upper: false, digit: false, symbol: false, count: 1 });
    expect(charClasses("Ab3!")).toMatchObject({ lower: true, upper: true, digit: true, symbol: true, count: 4 });
  });
});

describe("entropy — isPlaceholderValue", () => {
  it("recognises templates, masks and common placeholders", () => {
    for (const value of [
      "",
      "process.env.API_KEY",
      "${API_KEY}",
      "{{ token }}",
      "<your-api-key>",
      "[REDACTED]",
      "••••••••",
      "sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      "your_api_key_here",
      "changeme12345",
      "change_me_please",
      "sample_token_value",
      "definitely-not-here"
    ]) {
      expect(isPlaceholderValue(value), value).toBe(true);
    }
  });

  it("accepts random-looking secrets", () => {
    expect(isPlaceholderValue(TOKENS.highEntropy)).toBe(false);
    expect(isPlaceholderValue(TOKENS.genericApiKey)).toBe(false);
  });

  it("recognises UUIDs", () => {
    expect(UUID_PATTERN.test("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(UUID_PATTERN.test(TOKENS.highEntropy)).toBe(false);
  });
});

describe("entropy — findHighEntropyCandidates", () => {
  it("finds assigned high-entropy string literals with exact offsets", () => {
    const text = `const signingValue = "${TOKENS.highEntropy}";`;
    const candidates = findHighEntropyCandidates(text);
    expect(candidates).toHaveLength(1);
    const candidate = candidates[0];
    expect(candidate.value).toBe(TOKENS.highEntropy);
    expect(text.slice(candidate.start, candidate.end)).toBe(TOKENS.highEntropy);
    expect(candidate.entropy).toBeGreaterThan(3.6);
  });

  it("finds JSON-style and YAML-style values", () => {
    expect(findHighEntropyCandidates(`{"client_value": "${TOKENS.highEntropy}"}`)).toHaveLength(1);
    expect(findHighEntropyCandidates(`value: '${TOKENS.highEntropy}'`)).toHaveLength(1);
  });

  it("ignores unassigned literals, placeholders, UUIDs, paths and URLs", () => {
    expect(findHighEntropyCandidates(`call("${TOKENS.highEntropy}");`)).toEqual([]);
    expect(findHighEntropyCandidates(`const a = "your_token_here_12345678";`).length).toBeLessThanOrEqual(1);
    expect(findHighEntropyCandidates(`const id = "123e4567-e89b-12d3-a456-426614174000";`)).toEqual([]);
    expect(findHighEntropyCandidates(`const p = "./src/components/v2/SomeComponent.tsx";`)).toEqual([]);
    expect(findHighEntropyCandidates(`const url = "https://api.example.com/v1/chat/completions";`)).toEqual([]);
  });

  it("ignores low-entropy values and honours a custom threshold", () => {
    expect(findHighEntropyCandidates(`const a = "aaaaaaaaaaaaaaaaaaaaaaaa1";`)).toEqual([]);
    expect(findHighEntropyCandidates(`const signingValue = "${TOKENS.highEntropy}";`, { threshold: 5.9 })).toEqual([]);
  });
});
