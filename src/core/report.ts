/**
 * Security audit reports (Pro) — Markdown and JSON export.
 * Reports only contain masked previews, never raw secret values.
 */

import type { WorkspaceScanResult } from "./types";

export interface ReportMeta {
  productName: string;
  productVersion: string;
  generatedAt: Date;
  workspaceName: string;
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function escapeInlineCode(value: string): string {
  return value.replace(/`/g, "'");
}

function ruleLabel(ruleId: string, ruleName: string): string {
  return `${ruleName} (\`${ruleId}\`)`;
}

const RECOMMENDATIONS = [
  "Rotate every credential that was committed, pushed or shared — assume any exposed key is compromised.",
  "Replace hard-coded values with environment variables (`process.env.*`) or a secret manager, and add the file to `.gitignore`.",
  "Install the pre-commit guard (\"SecretGuard: Install Pre-commit Guard\") so secrets are blocked before they reach Git history.",
  "Add generated or third-party paths to `.secretguardignore`, or disable a noisy rule with a `rule:<rule-id>` line.",
  "Review warnings manually: high-entropy and generic-assignment findings can occasionally be false positives."
];

export function buildMarkdownReport(result: WorkspaceScanResult, meta: ReportMeta): string {
  const lines: string[] = [];
  lines.push("# SecretGuard Security Audit Report");
  lines.push("");
  lines.push(`- **Generated:** ${meta.generatedAt.toISOString()}`);
  lines.push(`- **Workspace:** ${meta.workspaceName}`);
  lines.push(`- **Generator:** ${meta.productName} ${meta.productVersion}`);
  lines.push(`- **Files scanned:** ${result.filesScanned}`);
  lines.push(`- **Files skipped:** ${result.filesSkipped}`);
  lines.push(`- **Findings:** ${result.totalFindings} (${result.errors} error${result.errors === 1 ? "" : "s"}, ${result.warnings} warning${result.warnings === 1 ? "" : "s"})`);
  lines.push("");

  if (result.totalFindings === 0) {
    lines.push("## Result");
    lines.push("");
    lines.push("No secrets or high-entropy credentials were detected in the scanned files.");
    lines.push("");
  } else {
    lines.push("## Summary by rule");
    lines.push("");
    lines.push("| Rule | Severity | Findings |");
    lines.push("| --- | --- | --- |");
    const rows = Object.entries(result.byRule).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const severityByRule = new Map<string, string>();
    for (const finding of result.findings) severityByRule.set(finding.ruleId, finding.severity);
    for (const [ruleId, count] of rows) {
      const finding = result.findings.find((f) => f.ruleId === ruleId);
      lines.push(`| ${escapeCell(ruleLabel(ruleId, finding?.ruleName ?? ruleId))} | ${severityByRule.get(ruleId) ?? "warning"} | ${count} |`);
    }
    lines.push("");

    lines.push("## Findings");
    lines.push("");
    const byFile = new Map<string, typeof result.findings>();
    for (const finding of result.findings) {
      const list = byFile.get(finding.path) ?? [];
      list.push(finding);
      byFile.set(finding.path, list);
    }
    for (const [filePath, findings] of [...byFile.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`### \`${filePath}\``);
      lines.push("");
      lines.push("| Line | Rule | Severity | Confidence | Masked preview |");
      lines.push("| --- | --- | --- | --- | --- |");
      for (const finding of findings) {
        lines.push(
          `| ${finding.line} | ${escapeCell(ruleLabel(finding.ruleId, finding.ruleName))} | ${finding.severity} | ${finding.confidence} | \`${escapeInlineCode(finding.preview)}\` |`
        );
      }
      lines.push("");
    }
  }

  lines.push("## Recommendations");
  lines.push("");
  for (const item of RECOMMENDATIONS) lines.push(`- ${item}`);
  lines.push("");
  return lines.join("\n");
}

export function buildJsonReport(result: WorkspaceScanResult, meta: ReportMeta): string {
  const payload = {
    generator: meta.productName,
    version: meta.productVersion,
    generatedAt: meta.generatedAt.toISOString(),
    workspace: meta.workspaceName,
    summary: {
      filesScanned: result.filesScanned,
      filesSkipped: result.filesSkipped,
      skippedReasons: result.skippedReasons,
      totalFindings: result.totalFindings,
      errors: result.errors,
      warnings: result.warnings,
      byRule: result.byRule
    },
    findings: result.findings.map((finding) => ({
      path: finding.path,
      line: finding.line,
      column: finding.column,
      endLine: finding.endLine,
      endColumn: finding.endColumn,
      ruleId: finding.ruleId,
      ruleName: finding.ruleName,
      category: finding.category,
      severity: finding.severity,
      confidence: finding.confidence,
      description: finding.description,
      preview: finding.preview,
      length: finding.length,
      entropy: finding.entropy
    })),
    recommendations: RECOMMENDATIONS
  };
  return JSON.stringify(payload, null, 2) + "\n";
}

export function timestampForFile(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}
