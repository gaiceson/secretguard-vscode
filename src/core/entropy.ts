/**
 * Shannon-entropy detection for unknown / high-entropy secrets.
 *
 * Explicit provider rules live in `rules.ts`; this module catches secrets that
 * do not carry a known prefix (assigned high-entropy string literals).
 */

import { DEFAULT_ENTROPY_MIN_LENGTH, DEFAULT_ENTROPY_THRESHOLD } from "../config";

/** Shannon entropy in bits per character. Empty string → 0. */
export function shannonEntropy(value: string): number {
  if (!value) return 0;
  const chars = Array.from(value);
  const freq = new Map<string, number>();
  for (const ch of chars) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / chars.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export interface CharClasses {
  lower: boolean;
  upper: boolean;
  digit: boolean;
  symbol: boolean;
  count: number;
}

export function charClasses(value: string): CharClasses {
  const classes: CharClasses = { lower: false, upper: false, digit: false, symbol: false, count: 0 };
  for (const ch of value) {
    if (ch >= "a" && ch <= "z") classes.lower = true;
    else if (ch >= "A" && ch <= "Z") classes.upper = true;
    else if (ch >= "0" && ch <= "9") classes.digit = true;
    else classes.symbol = true;
  }
  classes.count = [classes.lower, classes.upper, classes.digit, classes.symbol].filter(Boolean).length;
  return classes;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PLACEHOLDER_TOKENS = new Set([
  "example",
  "examples",
  "sample",
  "samples",
  "placeholder",
  "changeme",
  "dummy",
  "fake",
  "mock",
  "test",
  "testing",
  "todo",
  "fixme",
  "redacted",
  "secret",
  "secrets",
  "password",
  "passwd",
  "pwd",
  "pass",
  "your",
  "yourkey",
  "yourkeyhere",
  "yourtoken",
  "yoursecret",
  "insert",
  "replace",
  "none",
  "null",
  "undefined",
  "true",
  "false",
  "localhost",
  "development",
  "production",
  "staging",
  "local",
  "default",
  "value",
  "values"
]);

/**
 * Heuristic test for obvious placeholders / template expressions that should
 * never be reported as leaked secrets by the generic (medium-confidence) rules.
 */
export function isPlaceholderValue(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  const lower = value.toLowerCase();
  if (
    value.includes("process.env") ||
    value.includes("${") ||
    value.includes("{{") ||
    value.includes("<%") ||
    lower.includes("[redacted]")
  ) {
    return true;
  }
  // Wrapped placeholders: <...>, [...], {...}, (...)
  if (/^[<\[{(].*[>\]})]$/.test(value)) return true;
  // Mask characters only (e.g. "••••••", "******", "xxxxxxxx")
  if (/^[•*#xX._\-]+$/.test(value)) return true;
  // Long runs of x / 0 used as fillers.
  if (/x{4,}/.test(lower) || /0{4,}/.test(lower)) return true;
  if (lower.startsWith("changeme") || lower.startsWith("change_me") || lower.startsWith("change-me")) return true;
  if (lower.startsWith("your") || lower.endsWith("here")) return true;
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((token) => PLACEHOLDER_TOKENS.has(token))) return true;
  return false;
}

export interface EntropyCandidate {
  value: string;
  /** Offset of the first character of the value in the scanned text. */
  start: number;
  /** Offset one past the last character of the value. */
  end: number;
  entropy: number;
}

export interface EntropyOptions {
  threshold?: number;
  minLength?: number;
  maxLength?: number;
}

/** Quoted string literal directly assigned with `=` or `:`. */
const ASSIGNED_QUOTED_RE = /(?:[:=]\s*)(["'`])([A-Za-z0-9+/=_\-.]{20,160})\1/g;
const PATH_LIKE_RE = /^(?:\.{0,2}\/|[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$)/;

export function findHighEntropyCandidates(text: string, options: EntropyOptions = {}): EntropyCandidate[] {
  const threshold = options.threshold ?? DEFAULT_ENTROPY_THRESHOLD;
  const minLength = options.minLength ?? DEFAULT_ENTROPY_MIN_LENGTH;
  const maxLength = options.maxLength ?? 160;
  const out: EntropyCandidate[] = [];
  const re = new RegExp(ASSIGNED_QUOTED_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const value = match[2];
    if (value.length < minLength || value.length > maxLength) continue;
    if (value.includes("://")) continue;
    if (PATH_LIKE_RE.test(value)) continue;
    if (UUID_PATTERN.test(value)) continue;
    if (isPlaceholderValue(value)) continue;
    const classes = charClasses(value);
    if (!classes.digit) continue;
    if (!classes.lower && !classes.upper) continue;
    if (classes.count < 2) continue;
    const entropy = shannonEntropy(value);
    if (entropy < threshold) continue;
    const start = match.index + match[0].length - 1 - value.length;
    out.push({ value, start, end: start + value.length, entropy });
  }
  return out;
}
