/**
 * Secret scanner — runs the built-in rule catalog plus optional custom rules and
 * entropy detection over a piece of text and returns de-duplicated findings.
 */

import { DEFAULT_ENTROPY_THRESHOLD, DEFAULT_MAX_FILE_BYTES } from "../config";
import { findHighEntropyCandidates, shannonEntropy } from "./entropy";
import { SECRET_RULES } from "./rules";
import type { CustomRule, ScanOptions, ScanResult, SecretFinding, SecretRule } from "./types";

export const ENTROPY_RULE_ID = "high-entropy-string";
export const ENTROPY_RULE_NAME = "High-entropy secret-like string";

/** Masked preview such as "sk-p…4f9a" — never exposes the full secret. */
export function maskSecret(secret: string): string {
  if (!secret) return "";
  if (secret.length >= 16) return `${secret.slice(0, 4)}…${secret.slice(-4)}`;
  if (secret.length >= 8) return `${secret.slice(0, 2)}…${secret.slice(-2)}`;
  return "•".repeat(Math.min(secret.length, 8));
}

export function slugifyRuleName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "rule"
  );
}

/** Converts user-defined custom rules into executable SecretRules (invalid regexes skipped). */
export function compileCustomRules(custom: CustomRule[] | undefined): SecretRule[] {
  const out: SecretRule[] = [];
  if (!Array.isArray(custom)) return out;
  const seen = new Set<string>();
  for (const [index, raw] of custom.entries()) {
    const pattern = typeof raw?.pattern === "string" ? raw.pattern.trim() : "";
    if (!pattern) continue;
    let base = pattern;
    let flags = "g";
    if (base.startsWith("(?i)")) {
      base = base.slice(4);
      flags += "i";
    }
    try {
      new RegExp(base, flags);
    } catch {
      continue;
    }
    const name = typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim() : `Custom rule ${index + 1}`;
    const baseId = `custom:${slugifyRuleName(name)}`;
    let id = baseId;
    let suffix = 2;
    while (seen.has(id)) id = `${baseId}-${suffix++}`;
    seen.add(id);
    out.push({
      id,
      name,
      category: "custom",
      description: `Possible ${name} detected (custom rule).`,
      pattern: new RegExp(base, flags),
      severity: raw.severity === "error" ? "error" : "warning",
      confidence: "medium"
    });
  }
  return out;
}

function computeLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function positionAt(lineStarts: number[], offset: number): { line: number; column: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - lineStarts[lo] + 1 };
}

export function scanText(text: string, options: ScanOptions = {}): ScanResult {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;
  let body = typeof text === "string" ? text : "";
  let truncated = false;
  if (body.length > maxBytes) {
    body = body.slice(0, maxBytes);
    truncated = true;
  }

  const disabled = new Set(options.disabledRuleIds ?? []);
  const rules: SecretRule[] = [...SECRET_RULES, ...compileCustomRules(options.customRules)];
  const lineStarts = computeLineStarts(body);
  const collected: Array<{ finding: SecretFinding; order: number }> = [];
  let order = 0;

  for (const rule of rules) {
    if (disabled.has(rule.id)) continue;
    const baseFlags = rule.pattern.flags.replace(/[gy]/g, "");
    const flags = Array.from(new Set((baseFlags + "gd").split(""))).join("");
    let re: RegExp;
    try {
      re = new RegExp(rule.pattern.source, flags);
    } catch {
      continue;
    }
    const group = rule.secretGroup ?? 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(body)) !== null) {
      if (match[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const indices = (match as RegExpExecArray & { indices?: Array<[number, number] | undefined> }).indices;
      const span = indices?.[group];
      if (!span) continue;
      const [start, end] = span;
      if (end <= start) continue;
      const secret = body.slice(start, end);
      if (rule.validate && !rule.validate(secret, match[0])) continue;
      const pos = positionAt(lineStarts, start);
      const endPos = positionAt(lineStarts, end);
      collected.push({
        order: order++,
        finding: {
          ruleId: rule.id,
          ruleName: rule.name,
          category: rule.category,
          severity: rule.severity,
          confidence: rule.confidence,
          description: rule.description,
          start,
          end,
          line: pos.line,
          column: pos.column,
          endLine: endPos.line,
          endColumn: endPos.column,
          preview: maskSecret(secret),
          length: secret.length,
          entropy: Math.round(shannonEntropy(secret) * 100) / 100
        }
      });
    }
  }

  if (options.enableEntropy !== false && !disabled.has(ENTROPY_RULE_ID)) {
    const candidates = findHighEntropyCandidates(body, {
      threshold: options.entropyThreshold ?? DEFAULT_ENTROPY_THRESHOLD
    });
    for (const candidate of candidates) {
      const pos = positionAt(lineStarts, candidate.start);
      const endPos = positionAt(lineStarts, candidate.end);
      const entropy = Math.round(candidate.entropy * 100) / 100;
      collected.push({
        order: order++,
        finding: {
          ruleId: ENTROPY_RULE_ID,
          ruleName: ENTROPY_RULE_NAME,
          category: "entropy",
          severity: "warning",
          confidence: "medium",
          description: `High-entropy string detected (entropy ${entropy.toFixed(2)} bits/char) — may be an unknown secret.`,
          start: candidate.start,
          end: candidate.end,
          line: pos.line,
          column: pos.column,
          endLine: endPos.line,
          endColumn: endPos.column,
          preview: maskSecret(candidate.value),
          length: candidate.value.length,
          entropy
        }
      });
    }
  }

  // Sort by position, keeping rule order as the tie-breaker (stable).
  collected.sort((a, b) => a.finding.start - b.finding.start || a.order - b.order);

  // De-duplicate overlapping findings: the first (higher-priority) rule wins.
  const findings: SecretFinding[] = [];
  for (const { finding } of collected) {
    if (findings.some((kept) => finding.start < kept.end && kept.start < finding.end)) continue;
    findings.push(finding);
  }

  const byRule: Record<string, number> = {};
  let errors = 0;
  let warnings = 0;
  for (const finding of findings) {
    byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
    if (finding.severity === "error") errors++;
    else warnings++;
  }

  return {
    findings,
    scannedBytes: body.length,
    truncated,
    byRule,
    errors,
    warnings
  };
}
