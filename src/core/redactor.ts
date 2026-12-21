/**
 * Quick Fix helpers — replace a detected secret with `[REDACTED]` or with a
 * `process.env.<NAME>` reference whose variable name is suggested from the
 * surrounding assignment or from the rule that matched.
 */

import { RULE_ENV_HINTS } from "./rules";
import type { SecretFinding } from "./types";

export const REDACTED_TOKEN = "[REDACTED]";
export type FixStyle = "redacted" | "env";

const GENERIC_IDENTIFIERS = new Set([
  "key",
  "value",
  "val",
  "data",
  "secret",
  "token",
  "password",
  "passwd",
  "pwd",
  "api_key",
  "apikey",
  "access_key",
  "accesskey",
  "secret_key",
  "secretkey",
  "auth_token",
  "authtoken",
  "bearer_token",
  "private_key",
  "privatekey",
  "token_value",
  "secret_value",
  "string",
  "str",
  "text",
  "raw",
  "id",
  "code",
  "credential",
  "credentials",
  "connection_string",
  "connectionstring",
  "dsn"
]);

export function toEnvName(identifier: string): string {
  let name = identifier
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  if (!name) return "SECRET_KEY";
  if (/^[0-9]/.test(name)) name = `SECRET_${name}`;
  return name;
}

export function sanitizeEnvName(name: string): string {
  const cleaned = String(name ?? "")
    .replace(/[^A-Za-z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "SECRET_KEY";
  return /^[0-9]/.test(cleaned) ? `SECRET_${cleaned}` : cleaned;
}

/**
 * Looks at the text right before the secret on the same line:
 *   `const stripeSecretKey = "…"`, `"apiKey": "…"`, `export OPENAI_API_KEY=…`
 * and derives an environment variable name. Falls back to a rule-specific hint
 * or `SECRET_KEY`.
 */
export function suggestEnvName(text: string, finding: Pick<SecretFinding, "start" | "ruleId">): string {
  const before = text.slice(0, Math.max(0, finding.start));
  const nl = before.lastIndexOf("\n");
  const prefix = before.slice(nl + 1);
  const assignment = /(?:export\s+)?(?:const|let|var)?\s*["']?([A-Za-z_][A-Za-z0-9_]*)["']?\s*(?::[^=]*)?[:=]\s*["'`]?\s*$/.exec(
    prefix
  );
  const hint = RULE_ENV_HINTS[finding.ruleId];
  if (assignment) {
    const identifier = assignment[1];
    const lower = identifier.toLowerCase();
    const compact = lower.replace(/[^a-z0-9]/g, "");
    if (GENERIC_IDENTIFIERS.has(lower) || GENERIC_IDENTIFIERS.has(compact)) {
      return hint ?? "SECRET_KEY";
    }
    return toEnvName(identifier);
  }
  return hint ?? "SECRET_KEY";
}

/**
 * For the `process.env.<NAME>` Quick Fix: when the secret is the entire quoted
 * string literal ("…", '…' or `…`), the replacement also removes the quotes so
 * the result is an expression (`process.env.SECRET_KEY`) instead of a string.
 */
export function envReplacementSpan(text: string, finding: Pick<SecretFinding, "start" | "end">): { start: number; end: number } {
  const before = text[finding.start - 1];
  const after = text[finding.end];
  if ((before === '"' || before === "'" || before === "`") && before === after) {
    return { start: finding.start - 1, end: finding.end + 1 };
  }
  return { start: finding.start, end: finding.end };
}

export function applyRedaction(
  text: string,
  range: { start: number; end: number },
  style: FixStyle,
  envName: string = "SECRET_KEY"
): string {
  if (style === "redacted") {
    return text.slice(0, range.start) + REDACTED_TOKEN + text.slice(range.end);
  }
  const span = envReplacementSpan(text, range);
  return text.slice(0, span.start) + `process.env.${sanitizeEnvName(envName)}` + text.slice(span.end);
}

/** Applies several redactions to the same text, from the end so offsets stay valid. */
export function applyRedactions<T extends Pick<SecretFinding, "start" | "end">>(
  text: string,
  findings: T[],
  style: FixStyle,
  envNameFor?: (finding: T) => string
): string {
  const sorted = [...findings].sort((a, b) => b.start - a.start);
  let out = text;
  let boundary = Number.POSITIVE_INFINITY;
  for (const finding of sorted) {
    if (finding.end > boundary) continue; // overlapping finding already covered
    out = applyRedaction(out, finding, style, envNameFor ? envNameFor(finding) : "SECRET_KEY");
    boundary = finding.start;
  }
  return out;
}
