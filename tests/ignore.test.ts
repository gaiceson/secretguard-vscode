import { describe, expect, it } from "vitest";
import { IgnoreMatcher, normalizeRelativePath, parseIgnoreLines, parseSecretGuardIgnore } from "../src/core/ignore";

describe("ignore — .secretguardignore parsing", () => {
  it("normalizes relative paths", () => {
    expect(normalizeRelativePath(".\\src\\config.ts")).toBe("src/config.ts");
    expect(normalizeRelativePath("./src//app.ts")).toBe("src/app.ts");
    expect(normalizeRelativePath("/leading/slash")).toBe("leading/slash");
  });

  it("splits rule:<id> lines out of path patterns", () => {
    const parsed = parseSecretGuardIgnore(
      [
        "# comment",
        "",
        "node_modules/",
        "dist/**",
        "rule:generic-password-assignment",
        "rule: high-entropy-string, generic-api-key-assignment",
        "*.log"
      ].join("\n")
    );
    expect(parsed.patternCount).toBe(3);
    expect(parsed.disabledRuleIds).toEqual([
      "generic-password-assignment",
      "high-entropy-string",
      "generic-api-key-assignment"
    ]);
    expect(parsed.matcher.ignores("node_modules/pkg/index.js")).toBe(true);
    expect(parsed.matcher.ignores("dist/bundle.js")).toBe(true);
    expect(parsed.matcher.ignores("src/app.ts")).toBe(false);
    expect(parsed.matcher.ignores("debug.log")).toBe(true);
  });

  it("returns empty rules for empty input", () => {
    const parsed = parseSecretGuardIgnore("");
    expect(parsed.patternCount).toBe(0);
    expect(parsed.disabledRuleIds).toEqual([]);
    expect(parsed.matcher.ignores("anything.ts")).toBe(false);
    expect(parseSecretGuardIgnore(undefined).patternCount).toBe(0);
  });
});

describe("ignore — matcher semantics", () => {
  it("matches directories, globs, anchors and negations", () => {
    const matcher = IgnoreMatcher.fromLines(
      ["build/", "*.min.js", "/root-only.txt", "src/**/*.test.ts", "*.log", "!keep.log", "logs/"].join("\n")
    );
    expect(matcher.ignores("build")).toBe(true);
    expect(matcher.ignores("build/output.js")).toBe(true);
    expect(matcher.ignores("sub/build/output.js")).toBe(true);
    expect(matcher.ignores("app.min.js")).toBe(true);
    expect(matcher.ignores("nested/app.min.js")).toBe(true);
    expect(matcher.ignores("root-only.txt")).toBe(true);
    expect(matcher.ignores("nested/root-only.txt")).toBe(false);
    expect(matcher.ignores("src/a/b/thing.test.ts")).toBe(true);
    expect(matcher.ignores("src/thing.test.ts")).toBe(true);
    expect(matcher.ignores("debug.log")).toBe(true);
    expect(matcher.ignores("keep.log")).toBe(false);
    expect(matcher.ignores("logs/app.txt")).toBe(true);
  });

  it("ignoresDirectory reports only the directory path itself", () => {
    const matcher = IgnoreMatcher.fromLines("node_modules/\n*.log\nrule:jwt");
    expect(matcher.ignoresDirectory("node_modules")).toBe(true);
    expect(matcher.ignoresDirectory("node_modules/pkg")).toBe(false);
  });

  it("parses comments and blank lines out", () => {
    expect(parseIgnoreLines("# c\n\n  \n*.env")).toHaveLength(1);
  });
});
