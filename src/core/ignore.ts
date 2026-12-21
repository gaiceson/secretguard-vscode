/**
 * `.secretguardignore` support.
 *
 * - gitignore-style path patterns: comments, blank lines, `!` negation,
 *   directory-only (`build/`), anchored (`/dist`, `src/*.ts`), `*`, `?`, `**`
 *   and simple `[...]` character classes.
 * - `rule:<rule-id>` lines disable specific detection rules for the workspace.
 */

export interface IgnoreRule {
  raw: string;
  negated: boolean;
  dirOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function escapeRegex(ch: string): string {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function globToRegexSource(glob: string, anchored: boolean): string {
  let out = "";
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 3;
          continue;
        }
        out += ".*";
        i += 2;
        continue;
      }
      out += "[^/]*";
      i++;
      continue;
    }
    if (ch === "?") {
      out += "[^/]";
      i++;
      continue;
    }
    if (ch === "[") {
      const end = glob.indexOf("]", i + 1);
      if (end > i + 1) {
        let body = glob.slice(i + 1, end);
        if (body.startsWith("!")) body = "^" + body.slice(1);
        out += "[" + body.replace(/\\/g, "\\\\") + "]";
        i = end + 1;
        continue;
      }
    }
    out += escapeRegex(ch);
    i++;
  }
  const prefix = anchored ? "^" : "(?:^|/)";
  return `${prefix}${out}$`;
}

export function normalizeRelativePath(relativePath: string): string {
  return String(relativePath ?? "")
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/^\/+/, "")
    .replace(/\/{2,}/g, "/")
    .replace(/\/+$/, "")
    .trim();
}

export function parseIgnoreLines(lines: string[] | string | undefined | null): IgnoreRule[] {
  if (!lines) return [];
  const list = Array.isArray(lines) ? lines : lines.split(/\r?\n/);
  const rules: IgnoreRule[] = [];
  for (const rawLine of list) {
    let line = rawLine;
    if (!line) continue;
    line = line.replace(/\r$/, "");
    while (line.endsWith(" ") && !line.endsWith("\\ ")) line = line.slice(0, -1);
    if (!line || line.trim() === "") continue;
    if (line.startsWith("#")) continue;

    let negated = false;
    if (line.startsWith("!")) {
      negated = true;
      line = line.slice(1);
    } else if (line.startsWith("\\#") || line.startsWith("\\!")) {
      line = line.slice(1);
    }
    if (!line) continue;

    line = line.replace(/\\/g, "/");

    let dirOnly = false;
    if (line.endsWith("/")) {
      dirOnly = true;
      line = line.replace(/\/+$/, "");
    }
    if (!line) continue;

    let anchored = false;
    if (line.startsWith("/")) {
      anchored = true;
      line = line.replace(/^\/+/, "");
    } else if (line.includes("/")) {
      anchored = true;
    }
    if (!line) continue;

    let regex: RegExp;
    try {
      regex = new RegExp(globToRegexSource(line, anchored));
    } catch {
      continue;
    }
    rules.push({ raw: rawLine.trim(), negated, dirOnly, anchored, regex });
  }
  return rules;
}

function ancestorsOf(path: string): string[] {
  const parts = path.split("/");
  const out: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    out.push(parts.slice(0, i).join("/"));
  }
  return out;
}

export class IgnoreMatcher {
  private readonly rules: IgnoreRule[];

  constructor(rules: IgnoreRule[]) {
    this.rules = rules;
  }

  static fromLines(lines: string[] | string | undefined | null): IgnoreMatcher {
    return new IgnoreMatcher(parseIgnoreLines(lines));
  }

  static fromSources(...sources: Array<string[] | string | undefined | null>): IgnoreMatcher {
    const all: IgnoreRule[] = [];
    for (const source of sources) all.push(...parseIgnoreLines(source));
    return new IgnoreMatcher(all);
  }

  get ruleCount(): number {
    return this.rules.length;
  }

  ignores(relativePath: string): boolean {
    const path = normalizeRelativePath(relativePath);
    if (!path) return false;
    const ancestors = ancestorsOf(path);
    let ignored = false;
    for (const rule of this.rules) {
      const direct = rule.regex.test(path);
      const parentMatch = !direct && ancestors.some((dir) => rule.regex.test(dir));
      if (direct) {
        ignored = !rule.negated;
      } else if (parentMatch && !rule.negated) {
        ignored = true;
      }
    }
    return ignored;
  }

  ignoresDirectory(relativePath: string): boolean {
    const path = normalizeRelativePath(relativePath);
    if (!path) return false;
    let ignored = false;
    for (const rule of this.rules) {
      if (rule.regex.test(path)) ignored = !rule.negated;
    }
    return ignored;
  }
}

export interface SecretIgnoreRules {
  matcher: IgnoreMatcher;
  disabledRuleIds: string[];
  patternCount: number;
}

export const EMPTY_IGNORE_RULES: SecretIgnoreRules = {
  matcher: new IgnoreMatcher([]),
  disabledRuleIds: [],
  patternCount: 0
};

/** Parses a `.secretguardignore` file into a path matcher and disabled rule ids. */
export function parseSecretGuardIgnore(content: string | undefined | null): SecretIgnoreRules {
  if (!content) return EMPTY_IGNORE_RULES;
  const pathLines: string[] = [];
  const disabledRuleIds: string[] = [];
  for (const raw of String(content).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^rule:/i.test(line)) {
      const ids = line
        .slice(5)
        .split(/[\s,]+/)
        .map((id) => id.trim())
        .filter(Boolean);
      disabledRuleIds.push(...ids);
      continue;
    }
    pathLines.push(raw);
  }
  const matcher = IgnoreMatcher.fromLines(pathLines);
  return { matcher, disabledRuleIds, patternCount: matcher.ruleCount };
}
