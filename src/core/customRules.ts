/**
 * Custom regex rules (Pro): parsing, validation and ids.
 * Stored in the `secretguard.customRules` configuration setting so the
 * pre-commit CLI can read the same rules from `.vscode/settings.json`.
 */

import { slugifyRuleName } from "./scanner";
import type { CustomRule } from "./types";

export function parseCustomRules(raw: unknown): CustomRule[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const pattern = typeof record.pattern === "string" ? record.pattern.trim() : "";
    if (!name || !pattern) continue;
    const severity = record.severity === "error" ? "error" : "warning";
    out.push({ name, pattern, severity });
  }
  return out;
}

/** Returns an error message, or null when the pattern is a valid regular expression. */
export function validateCustomPattern(pattern: string): string | null {
  const value = String(pattern ?? "").trim();
  if (!value) return "The pattern is empty.";
  if (value.length > 500) return "The pattern is too long (maximum 500 characters).";
  let source = value;
  if (source.startsWith("(?i)")) source = source.slice(4);
  if (!source) return "The pattern is empty.";
  try {
    new RegExp(source);
  } catch (error) {
    return `Invalid regular expression: ${error instanceof Error ? error.message : String(error)}`;
  }
  return null;
}

export function customRuleId(name: string): string {
  return `custom:${slugifyRuleName(name)}`;
}
