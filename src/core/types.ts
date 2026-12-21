export type Severity = "error" | "warning";
export type Confidence = "high" | "medium";

export interface SecretRule {
  id: string;
  name: string;
  category: string;
  description: string;
  pattern: RegExp;
  severity: Severity;
  confidence: Confidence;
  /** Capturing group index that holds the exact secret value (default 0 = whole match). */
  secretGroup?: number;
  /** Optional extra test that can reject false positives for a matched value. */
  validate?: (secret: string, fullMatch: string) => boolean;
}

export interface CustomRule {
  name: string;
  pattern: string;
  severity?: Severity;
}

export interface SecretFinding {
  ruleId: string;
  ruleName: string;
  category: string;
  severity: Severity;
  confidence: Confidence;
  description: string;
  /** Offset of the secret value inside the scanned text. */
  start: number;
  end: number;
  /** 1-based line of the start of the secret value. */
  line: number;
  /** 1-based column of the start of the secret value. */
  column: number;
  /** 1-based line of the end of the secret value. */
  endLine: number;
  /** 1-based column (exclusive) of the end of the secret value. */
  endColumn: number;
  /** Masked preview such as "sk-p…4f9a" — never the raw secret. */
  preview: string;
  /** Length in characters of the secret value. */
  length: number;
  /** Shannon entropy of the secret value (bits per character). */
  entropy?: number;
}

export interface ScanOptions {
  customRules?: CustomRule[];
  /** Rule ids disabled through `rule:<id>` lines in `.secretguardignore`. */
  disabledRuleIds?: string[];
  enableEntropy?: boolean;
  entropyThreshold?: number;
  maxBytes?: number;
}

export interface ScanResult {
  findings: SecretFinding[];
  scannedBytes: number;
  truncated: boolean;
  byRule: Record<string, number>;
  errors: number;
  warnings: number;
}

export interface FileScanResult {
  /** Relative POSIX path from the workspace root. */
  path: string;
  bytes: number;
  findings: SecretFinding[];
  truncated?: boolean;
}

export interface WorkspaceFinding extends SecretFinding {
  path: string;
}

export interface WorkspaceScanResult {
  root: string;
  scannedAt: number;
  filesScanned: number;
  filesSkipped: number;
  skippedReasons: Record<string, number>;
  files: FileScanResult[];
  findings: WorkspaceFinding[];
  totalFindings: number;
  errors: number;
  warnings: number;
  byRule: Record<string, number>;
  truncatedFiles: number;
}

export interface StagedScanResult {
  root: string;
  isGitRepo: boolean;
  scannedAt: number;
  filesScanned: number;
  files: FileScanResult[];
  findings: WorkspaceFinding[];
  totalFindings: number;
  errors: number;
  warnings: number;
  byRule: Record<string, number>;
}
