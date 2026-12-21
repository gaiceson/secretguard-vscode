import * as vscode from "vscode";
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import * as https from "node:https";
import {
  CLI_BUNDLE_RELATIVE_PATH,
  DEFAULT_IGNORE_TEMPLATE,
  DIAGNOSTIC_SOURCE,
  GUMROAD_PRODUCT_URL,
  IGNORE_FILE_NAME,
  LICENSE_REQUEST_TIMEOUT_MS,
  PRODUCT_NAME,
  PRODUCT_VERSION,
  REPORT_FILE_PREFIX,
  SCAN_DEBOUNCE_MS,
  SECRET_LICENSE_KEY,
  STATE_LICENSE
} from "./config";
import { parseCustomRules, validateCustomPattern } from "./core/customRules";
import {
  installPreCommitHook,
  isGitRepository,
  isPreCommitHookInstalled,
  removePreCommitHook,
  scanStagedChanges
} from "./core/git";
import { EMPTY_IGNORE_RULES, parseSecretGuardIgnore, type SecretIgnoreRules } from "./core/ignore";
import {
  applyLicenseVerification,
  createEmptyLicenseState,
  describeLicenseState,
  isLicenseActive,
  normalizeLicenseKey,
  shouldReverify,
  verifyGumroadLicense,
  type LicenseFetcher,
  type LicenseHttpResponse,
  type LicenseRequest,
  type LicenseState
} from "./core/license";
import { envReplacementSpan, REDACTED_TOKEN, suggestEnvName, type FixStyle } from "./core/redactor";
import { buildJsonReport, buildMarkdownReport, timestampForFile } from "./core/report";
import { scanText } from "./core/scanner";
import { scanWorkspace } from "./core/workspace";
import type {
  CustomRule,
  ScanResult,
  SecretFinding,
  StagedScanResult,
  WorkspaceScanResult
} from "./core/types";

interface SecretGuardSettings {
  enabled: boolean;
  entropyDetection: boolean;
  entropyThreshold: number;
  maxFileSizeKB: number;
}

interface Runtime {
  context: vscode.ExtensionContext;
  statusBar: vscode.StatusBarItem;
  diagnostics: vscode.DiagnosticCollection;
  output: vscode.OutputChannel;
  licenseState: LicenseState;
  findingsByUri: Map<string, SecretFinding[]>;
  scanTimers: Map<string, ReturnType<typeof setTimeout>>;
  activeCount: number;
}

let runtime: Runtime | null = null;

export interface SecretGuardApi {
  getLicenseState(): LicenseState;
  isPro(): boolean;
  refreshStatusBar(): void;
}

/* ------------------------------------------------------------------ */
/* Licensing transport                                                 */
/* ------------------------------------------------------------------ */

export const httpsFetcher: LicenseFetcher = (request: LicenseRequest) =>
  new Promise<LicenseHttpResponse>((resolve, reject) => {
    let settled = false;
    try {
      const url = new URL(request.url);
      const req = https.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || 443,
          path: `${url.pathname}${url.search}`,
          method: request.method,
          headers: {
            ...request.headers,
            "Content-Length": Buffer.byteLength(request.body),
            Accept: "application/json",
            "User-Agent": `SecretGuard/${PRODUCT_VERSION} (VS Code extension)`
          }
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => {
            body += chunk;
          });
          res.on("end", () => {
            if (settled) return;
            settled = true;
            let json: unknown;
            try {
              json = JSON.parse(body);
            } catch {
              json = undefined;
            }
            resolve({ status: res.statusCode ?? 0, text: body, json });
          });
        }
      );
      req.setTimeout(LICENSE_REQUEST_TIMEOUT_MS, () => {
        req.destroy(new Error("SecretGuard license request timed out"));
      });
      req.on("error", (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      });
      req.write(request.body);
      req.end();
    } catch (error) {
      if (!settled) {
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
  });

/* ------------------------------------------------------------------ */
/* Settings helpers                                                    */
/* ------------------------------------------------------------------ */

function getConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("secretguard");
}

function readSettings(): SecretGuardSettings {
  const cfg = getConfig();
  const enabled = cfg.get<boolean>("enabled", true) !== false;
  const entropyDetection = cfg.get<boolean>("entropyDetection", true) !== false;
  const rawThreshold = Number(cfg.get<number>("entropyThreshold", 3.6));
  const entropyThreshold = Number.isFinite(rawThreshold) ? Math.min(6, Math.max(2, rawThreshold)) : 3.6;
  const rawMax = Number(cfg.get<number>("maxFileSizeKB", 512));
  const maxFileSizeKB = Number.isFinite(rawMax) ? Math.min(5120, Math.max(16, rawMax)) : 512;
  return { enabled, entropyDetection, entropyThreshold, maxFileSizeKB };
}

function readCustomRules(): CustomRule[] {
  return parseCustomRules(getConfig().get<unknown>("customRules", []));
}

async function writeCustomRules(rules: CustomRule[]): Promise<void> {
  const target =
    vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;
  await getConfig().update("customRules", rules, target);
}

/* ------------------------------------------------------------------ */
/* .secretguardignore cache                                            */
/* ------------------------------------------------------------------ */

const ignoreCache = new Map<string, { mtimeMs: number; parsed: SecretIgnoreRules }>();

async function loadIgnoreForRoot(root: string): Promise<SecretIgnoreRules> {
  const ignorePath = path.join(root, IGNORE_FILE_NAME);
  try {
    const stat = await fsp.stat(ignorePath);
    const cached = ignoreCache.get(root);
    if (cached && cached.mtimeMs === stat.mtimeMs) return cached.parsed;
    const content = await fsp.readFile(ignorePath, "utf8");
    const parsed = parseSecretGuardIgnore(content);
    ignoreCache.set(root, { mtimeMs: stat.mtimeMs, parsed });
    return parsed;
  } catch {
    ignoreCache.delete(root);
    return EMPTY_IGNORE_RULES;
  }
}

/* ------------------------------------------------------------------ */
/* Status bar & logging                                                */
/* ------------------------------------------------------------------ */

function isProNow(): boolean {
  return runtime ? isLicenseActive(runtime.licenseState, Date.now()) : false;
}

function refreshStatusBar(): void {
  if (!runtime) return;
  const pro = isProNow();
  const count = runtime.activeCount;
  runtime.statusBar.text = `$(shield) SecretGuard${pro ? " Pro" : ""}${count > 0 ? `: ${count}` : ""}`;
  runtime.statusBar.tooltip = `${PRODUCT_NAME} ${PRODUCT_VERSION} — ${describeLicenseState(runtime.licenseState, Date.now())}\n${
    count > 0 ? `${count} potential secret${count === 1 ? "" : "s"} in the active file. ` : ""
  }Click for the SecretGuard menu.`;
  runtime.statusBar.command = "secretguard.showMenu";
  runtime.statusBar.show();
}

function logLine(line: string): void {
  runtime?.output.appendLine(line);
}

/* ------------------------------------------------------------------ */
/* License commands                                                    */
/* ------------------------------------------------------------------ */

async function runVerification(key: string, now: number = Date.now()): Promise<LicenseState> {
  if (!runtime) throw new Error("SecretGuard is not activated");
  const result = await verifyGumroadLicense(key, httpsFetcher, now);
  const next = applyLicenseVerification(runtime.licenseState, key, result, now);
  runtime.licenseState = next;
  await runtime.context.globalState.update(STATE_LICENSE, next);
  refreshStatusBar();
  return next;
}

async function maybeReverifyInBackground(now: number): Promise<void> {
  if (!runtime) return;
  const state = runtime.licenseState;
  if (!shouldReverify(state, now)) return;
  try {
    await runVerification(state.key, now);
  } catch {
    // Network errors are already covered by the 7-day offline grace cache.
  }
}

async function activateLicenseCommand(): Promise<void> {
  if (!runtime) return;
  const input = await vscode.window.showInputBox({
    title: "SecretGuard Pro — Activate License",
    prompt: `Paste the Gumroad license key from your ${PRODUCT_NAME} Pro receipt (${GUMROAD_PRODUCT_URL}).`,
    placeHolder: "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
    ignoreFocusOut: true,
    password: true,
    validateInput: (value) => (value && value.trim().length < 8 ? "That looks too short for a Gumroad license key." : undefined)
  });
  if (!input || !input.trim()) return;
  const key = normalizeLicenseKey(input);
  await runtime.context.secrets.store(SECRET_LICENSE_KEY, key);
  const next = await runVerification(key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    const who = next.email ? ` for ${next.email}` : "";
    refreshStatusBar();
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAME} Pro activated${who}. Workspace scan, staged scan, pre-commit guard, .secretguardignore, custom rules and audit reports are unlocked.`
    );
  } else {
    const choice = await vscode.window.showWarningMessage(
      `${PRODUCT_NAME} Pro could not be activated: ${next.message}`,
      "Get Pro — $19",
      "Try Another Key"
    );
    if (choice === "Get Pro — $19") {
      await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
    } else if (choice === "Try Another Key") {
      await vscode.commands.executeCommand("secretguard.activateLicense");
    }
  }
}

async function verifyLicenseCommand(): Promise<void> {
  if (!runtime) return;
  if (!runtime.licenseState.key) {
    await vscode.commands.executeCommand("secretguard.activateLicense");
    return;
  }
  const next = await runVerification(runtime.licenseState.key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    void vscode.window.showInformationMessage(
      next.offline
        ? "Gumroad is unreachable right now — Pro stays active during the 7-day offline grace period."
        : `License verified. ${describeLicenseState(next, now)}`
    );
  } else {
    void vscode.window.showWarningMessage(`${PRODUCT_NAME} Pro is not active: ${next.message}`);
  }
}

async function removeLicenseCommand(): Promise<void> {
  if (!runtime) return;
  const answer = await vscode.window.showWarningMessage(
    "Remove the saved SecretGuard Pro license key from this editor? You can re-activate it anytime with the same key.",
    { modal: true },
    "Remove License Key"
  );
  if (answer !== "Remove License Key") return;
  await runtime.context.secrets.delete(SECRET_LICENSE_KEY);
  runtime.licenseState = createEmptyLicenseState();
  await runtime.context.globalState.update(STATE_LICENSE, runtime.licenseState);
  refreshStatusBar();
  void vscode.window.showInformationMessage("SecretGuard license key removed. You are back on the Free tier.");
}

async function promptUpgrade(reasonText?: string): Promise<void> {
  const choice = await vscode.window.showWarningMessage(
    reasonText ??
      `${PRODUCT_NAME} Pro ($19 one-time lifetime license) unlocks workspace-wide scan, Git staged scan, the pre-commit guard, .secretguardignore, custom regex rules and security audit reports.`,
    "Get Pro — $19",
    "Enter License Key"
  );
  if (choice === "Get Pro — $19") {
    await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
  } else if (choice === "Enter License Key") {
    await vscode.commands.executeCommand("secretguard.activateLicense");
  }
}

async function openUpgradeCommand(): Promise<void> {
  await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
}

function ensurePro(featureLabel: string): boolean {
  if (isProNow()) return true;
  void promptUpgrade(`${featureLabel} is a ${PRODUCT_NAME} Pro feature ($19 one-time lifetime license).`);
  return false;
}

/* ------------------------------------------------------------------ */
/* Real-time scanning (Free)                                           */
/* ------------------------------------------------------------------ */

function isScannableUri(uri: vscode.Uri): boolean {
  return uri.scheme === "file" || uri.scheme === "untitled";
}

function documentDisplayName(document: vscode.TextDocument): string {
  return path.basename(document.uri.fsPath || document.uri.path || "untitled");
}

function clearDocumentState(uri: vscode.Uri): void {
  if (!runtime) return;
  const key = uri.toString();
  runtime.findingsByUri.delete(key);
  runtime.diagnostics.delete(uri);
  const timer = runtime.scanTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    runtime.scanTimers.delete(key);
  }
}

function toDiagnostics(document: vscode.TextDocument, findings: SecretFinding[]): vscode.Diagnostic[] {
  return findings.map((finding) => {
    const range = new vscode.Range(document.positionAt(finding.start), document.positionAt(finding.end));
    const severity = finding.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning;
    const diagnostic = new vscode.Diagnostic(
      range,
      `${finding.description} Masked: ${finding.preview}. Use a Quick Fix to redact it.`,
      severity
    );
    diagnostic.source = DIAGNOSTIC_SOURCE;
    diagnostic.code = finding.ruleId;
    return diagnostic;
  });
}

async function scanDocument(document: vscode.TextDocument): Promise<ScanResult | undefined> {
  if (!runtime) return undefined;
  if (!isScannableUri(document.uri)) return undefined;
  const key = document.uri.toString();
  const settings = readSettings();
  if (!settings.enabled) {
    runtime.diagnostics.delete(document.uri);
    runtime.findingsByUri.set(key, []);
    return undefined;
  }

  const text = document.getText();
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  const root = folder ? folder.uri.fsPath : undefined;
  let ignore: SecretIgnoreRules = EMPTY_IGNORE_RULES;
  if (root && document.uri.scheme === "file") {
    ignore = await loadIgnoreForRoot(root);
    const rel = path.relative(root, document.uri.fsPath).split(path.sep).join("/");
    if (rel && (ignore.matcher.ignores(rel) || ignore.matcher.ignoresDirectory(rel))) {
      runtime.diagnostics.delete(document.uri);
      runtime.findingsByUri.set(key, []);
      runtime.activeCount = 0;
      refreshStatusBar();
      return { findings: [], scannedBytes: 0, truncated: false, byRule: {}, errors: 0, warnings: 0 };
    }
  }

  const result = scanText(text, {
    customRules: isProNow() ? readCustomRules() : [],
    disabledRuleIds: ignore.disabledRuleIds,
    enableEntropy: settings.entropyDetection,
    entropyThreshold: settings.entropyThreshold,
    maxBytes: settings.maxFileSizeKB * 1024
  });

  runtime.diagnostics.set(document.uri, toDiagnostics(document, result.findings));
  runtime.findingsByUri.set(key, result.findings);
  runtime.activeCount = result.findings.length;
  refreshStatusBar();
  return result;
}

function scheduleScan(document: vscode.TextDocument): void {
  if (!runtime) return;
  const key = document.uri.toString();
  const existing = runtime.scanTimers.get(key);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    if (!runtime) return;
    runtime.scanTimers.delete(key);
    void scanDocument(document);
  }, SCAN_DEBOUNCE_MS);
  const maybeUnref = timer as unknown as { unref?: () => void };
  if (typeof maybeUnref.unref === "function") maybeUnref.unref();
  runtime.scanTimers.set(key, timer);
}

async function scanCurrentFileCommand(): Promise<ScanResult | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("SecretGuard: open a file in the editor first.");
    return undefined;
  }
  const document = editor.document;
  const result = await scanDocument(document);
  if (!result) return undefined;
  const name = documentDisplayName(document);
  if (result.findings.length === 0) {
    void vscode.window.showInformationMessage(`SecretGuard: no secrets found in ${name}.`);
  } else {
    void vscode.window.showWarningMessage(
      `SecretGuard: ${result.findings.length} potential secret${result.findings.length === 1 ? "" : "s"} found in ${name}. Use the lightbulb Quick Fix to redact ${result.findings.length === 1 ? "it" : "them"}.`
    );
  }
  return result;
}

export interface OpenTabsSummary {
  tabs: number;
  findings: number;
  files: Array<{ uri: vscode.Uri; name: string; findings: number }>;
}

async function scanOpenTabsCommand(): Promise<OpenTabsSummary> {
  const docs = (vscode.workspace.textDocuments ?? []).filter((doc) => isScannableUri(doc.uri));
  const files: OpenTabsSummary["files"] = [];
  let total = 0;
  for (const doc of docs) {
    const result = await scanDocument(doc);
    const count = result?.findings.length ?? 0;
    total += count;
    files.push({ uri: doc.uri, name: documentDisplayName(doc), findings: count });
  }
  if (docs.length === 0) {
    void vscode.window.showInformationMessage("SecretGuard: no open file tabs to scan.");
  } else if (total === 0) {
    void vscode.window.showInformationMessage(
      `SecretGuard: scanned ${docs.length} open tab${docs.length === 1 ? "" : "s"} — no secrets found.`
    );
  } else {
    const affected = files.filter((file) => file.findings > 0);
    void vscode.window.showWarningMessage(
      `SecretGuard: ${total} potential secret${total === 1 ? "" : "s"} found in ${affected.length} of ${docs.length} open tab${docs.length === 1 ? "" : "s"} (${affected
        .map((file) => `${file.name} (${file.findings})`)
        .join(", ")}).`
    );
  }
  return { tabs: docs.length, findings: total, files };
}

async function fixAllInFileCommand(): Promise<{ fixed: number } | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("SecretGuard: open a file in the editor first.");
    return undefined;
  }
  const document = editor.document;
  const result = await scanDocument(document);
  if (!result) return undefined;
  if (result.findings.length === 0) {
    void vscode.window.showInformationMessage("SecretGuard: no secrets to fix in the active file.");
    return { fixed: 0 };
  }
  const pick = await vscode.window.showQuickPick(
    [
      { label: "Replace all with [REDACTED]", description: "Permanently remove the secret values from this file", id: "redacted" as FixStyle },
      { label: "Replace all with process.env references", description: "Use process.env.SECRET_NAME placeholders", id: "env" as FixStyle }
    ],
    { title: "SecretGuard — Fix All Issues", placeHolder: `${result.findings.length} secret${result.findings.length === 1 ? "" : "s"} in this file` }
  );
  if (!pick) return undefined;
  const text = document.getText();
  const edit = new vscode.WorkspaceEdit();
  for (const finding of [...result.findings].sort((a, b) => b.start - a.start)) {
    let range = new vscode.Range(document.positionAt(finding.start), document.positionAt(finding.end));
    let replacement: string;
    if (pick.id === "redacted") {
      replacement = REDACTED_TOKEN;
    } else {
      const span = envReplacementSpan(text, finding);
      range = new vscode.Range(document.positionAt(span.start), document.positionAt(span.end));
      replacement = `process.env.${suggestEnvName(text, finding)}`;
    }
    edit.replace(document.uri, range, replacement);
  }
  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    void vscode.window.showWarningMessage("SecretGuard: the editor rejected the fix edit.");
    return undefined;
  }
  void vscode.window.showInformationMessage(
    `SecretGuard: replaced ${result.findings.length} secret${result.findings.length === 1 ? "" : "s"} in ${documentDisplayName(document)}.`
  );
  await scanDocument(document);
  return { fixed: result.findings.length };
}

function quickFixActionsFor(document: vscode.TextDocument, finding: SecretFinding): vscode.CodeAction[] {
  const text = document.getText();
  const range = new vscode.Range(document.positionAt(finding.start), document.positionAt(finding.end));
  const envName = suggestEnvName(text, finding);

  const redacted = new vscode.CodeAction(`Replace with ${REDACTED_TOKEN}`, vscode.CodeActionKind.QuickFix);
  redacted.isPreferred = true;
  const redactedEdit = new vscode.WorkspaceEdit();
  redactedEdit.replace(document.uri, range, REDACTED_TOKEN);
  redacted.edit = redactedEdit;

  const envAction = new vscode.CodeAction(`Replace with process.env.${envName}`, vscode.CodeActionKind.QuickFix);
  const envSpan = envReplacementSpan(text, finding);
  const envRange = new vscode.Range(document.positionAt(envSpan.start), document.positionAt(envSpan.end));
  const envEdit = new vscode.WorkspaceEdit();
  envEdit.replace(document.uri, envRange, `process.env.${envName}`);
  envAction.edit = envEdit;

  return [redacted, envAction];
}

/* ------------------------------------------------------------------ */
/* Pro: workspace / staged scans, guard, ignore, rules, reports        */
/* ------------------------------------------------------------------ */

function requireWorkspaceRoot(): string | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showWarningMessage("SecretGuard: open a workspace folder first.");
    return undefined;
  }
  return folders[0].uri.fsPath;
}

function scanOptionsFromSettings(): {
  customRules: CustomRule[];
  enableEntropy: boolean;
  entropyThreshold: number;
  maxBytes: number;
} {
  const settings = readSettings();
  return {
    customRules: readCustomRules(),
    enableEntropy: settings.entropyDetection,
    entropyThreshold: settings.entropyThreshold,
    maxBytes: settings.maxFileSizeKB * 1024
  };
}

function paintWorkspaceDiagnostics(result: WorkspaceScanResult): void {
  if (!runtime) return;
  runtime.diagnostics.clear();
  for (const file of result.files) {
    if (file.findings.length === 0) continue;
    const uri = vscode.Uri.file(path.join(result.root, ...file.path.split("/")));
    const diagnostics = file.findings.map((finding) => {
      const range = new vscode.Range(
        new vscode.Position(finding.line - 1, finding.column - 1),
        new vscode.Position(finding.endLine - 1, finding.endColumn - 1)
      );
      const severity = finding.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning;
      const diagnostic = new vscode.Diagnostic(
        range,
        `${finding.description} Masked: ${finding.preview}. Use a Quick Fix to redact it.`,
        severity
      );
      diagnostic.source = DIAGNOSTIC_SOURCE;
      diagnostic.code = finding.ruleId;
      return diagnostic;
    });
    runtime.diagnostics.set(uri, diagnostics);
  }
}

async function scanWorkspaceCommand(): Promise<WorkspaceScanResult | undefined> {
  if (!ensurePro("Workspace-wide scan")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  const result = await scanWorkspace(root, scanOptionsFromSettings());
  paintWorkspaceDiagnostics(result);
  for (const finding of result.findings) {
    logLine(`${finding.path}:${finding.line}:${finding.column} [${finding.severity}] ${finding.ruleName} (${finding.ruleId}) ${finding.preview}`);
  }
  if (result.totalFindings === 0) {
    void vscode.window.showInformationMessage(
      `SecretGuard: workspace scan complete — no secrets found in ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"}.`
    );
  } else {
    const filesWithFindings = result.files.filter((file) => file.findings.length > 0).length;
    void vscode.window.showWarningMessage(
      `SecretGuard: workspace scan found ${result.totalFindings} potential secret${result.totalFindings === 1 ? "" : "s"} in ${filesWithFindings} of ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"} scanned. See the Problems panel or export an audit report.`
    );
  }
  return result;
}

async function scanStagedCommand(): Promise<StagedScanResult | undefined> {
  if (!ensurePro("Git staged-changes scan")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  const result = await scanStagedChanges(root, scanOptionsFromSettings());
  if (!result.isGitRepo) {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
    return result;
  }
  for (const finding of result.findings) {
    logLine(`${finding.path}:${finding.line}:${finding.column} [${finding.severity}] ${finding.ruleName} (${finding.ruleId}) ${finding.preview}`);
  }
  if (result.filesScanned === 0) {
    void vscode.window.showInformationMessage("SecretGuard: no staged changes to scan.");
  } else if (result.totalFindings === 0) {
    void vscode.window.showInformationMessage(
      `SecretGuard: staged scan passed — ${result.filesScanned} staged file${result.filesScanned === 1 ? "" : "s"}, no secrets detected.`
    );
  } else {
    const hookInstalled = await isPreCommitHookInstalled(root);
    const items = hookInstalled ? [] : ["Install Pre-commit Guard"];
    const choice = await vscode.window.showWarningMessage(
      `SecretGuard: ${result.totalFindings} potential secret${result.totalFindings === 1 ? "" : "s"} found in staged changes (${result.findings
        .slice(0, 3)
        .map((finding) => `${finding.path}:${finding.line}`)
        .join(", ")}${result.findings.length > 3 ? ", …" : ""}). Fix before committing.`,
      ...items
    );
    if (choice === "Install Pre-commit Guard") {
      await vscode.commands.executeCommand("secretguard.installGitHook");
    }
  }
  return result;
}

async function installGitHookCommand(): Promise<Awaited<ReturnType<typeof installPreCommitHook>> | undefined> {
  if (!ensurePro("Pre-commit secret guard")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  if (!(await isGitRepository(root))) {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
    return { status: "no-git", hookPath: "" };
  }
  const cliPath = path.join(runtime?.context.extensionPath ?? "", ...CLI_BUNDLE_RELATIVE_PATH.split("/"));
  let result = await installPreCommitHook(root, cliPath);
  if (result.status === "existing-hook") {
    const choice = await vscode.window.showWarningMessage(
      `SecretGuard: a different pre-commit hook already exists at ${result.hookPath}. SecretGuard will not overwrite it without your permission.`,
      { modal: true },
      "Back Up & Replace"
    );
    if (choice !== "Back Up & Replace") return result;
    result = await installPreCommitHook(root, cliPath, { force: true });
  }
  if (result.status === "installed") {
    void vscode.window.showInformationMessage(
      `SecretGuard: pre-commit guard installed (${result.hookPath}). Commits containing secrets will be blocked.${
        result.backupPath ? ` The previous hook was backed up to ${result.backupPath}.` : ""
      }`
    );
  } else if (result.status === "already-installed") {
    void vscode.window.showInformationMessage("SecretGuard: the pre-commit guard is already installed.");
  } else if (result.status === "no-git") {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
  }
  return result;
}

async function removeGitHookCommand(): Promise<Awaited<ReturnType<typeof removePreCommitHook>> | undefined> {
  if (!ensurePro("Pre-commit secret guard")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  const result = await removePreCommitHook(root);
  if (result.status === "removed") {
    void vscode.window.showInformationMessage(`SecretGuard: pre-commit guard removed (${result.hookPath}).`);
  } else if (result.status === "not-installed") {
    void vscode.window.showInformationMessage("SecretGuard: no SecretGuard pre-commit guard is installed.");
  } else if (result.status === "foreign-hook") {
    void vscode.window.showWarningMessage(
      "SecretGuard: the existing pre-commit hook was not installed by SecretGuard, so it was left untouched."
    );
  } else {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
  }
  return result;
}

async function editIgnoreFileCommand(): Promise<string | undefined> {
  if (!ensurePro(".secretguardignore management")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  const ignorePath = path.join(root, IGNORE_FILE_NAME);
  let created = false;
  if (!fs.existsSync(ignorePath)) {
    await fsp.writeFile(ignorePath, DEFAULT_IGNORE_TEMPLATE, "utf8");
    created = true;
  }
  await vscode.window.showTextDocument(vscode.Uri.file(ignorePath));
  void vscode.window.showInformationMessage(
    created
      ? `SecretGuard: created ${IGNORE_FILE_NAME}. Add gitignore-style paths or "rule:<rule-id>" lines to tune scanning.`
      : `SecretGuard: opened ${IGNORE_FILE_NAME}.`
  );
  return ignorePath;
}

async function addCustomRuleFlow(existing: CustomRule[]): Promise<void> {
  const name = await vscode.window.showInputBox({
    title: "SecretGuard — Add Custom Rule (1/3)",
    prompt: "Rule name shown in diagnostics and reports (for example: Internal service token)",
    placeHolder: "Internal service token",
    ignoreFocusOut: true,
    validateInput: (value) => (value && value.trim() ? undefined : "Enter a rule name.")
  });
  if (!name || !name.trim()) return;

  const pattern = await vscode.window.showInputBox({
    title: "SecretGuard — Add Custom Rule (2/3)",
    prompt: "Regular expression without slashes (for example: corp_[A-Za-z0-9]{32}). Prefix with (?i) for case-insensitive matching.",
    placeHolder: "corp_[A-Za-z0-9]{32}",
    ignoreFocusOut: true,
    validateInput: (value) => validateCustomPattern(value) ?? undefined
  });
  if (!pattern || !pattern.trim()) return;

  const severityPick = await vscode.window.showQuickPick(
    [
      { label: "Error (red squiggle, blocks the pre-commit guard)", id: "error" as const },
      { label: "Warning (yellow squiggle)", id: "warning" as const }
    ],
    { title: "SecretGuard — Add Custom Rule (3/3)", placeHolder: "Choose the severity" }
  );
  const severity = severityPick?.id === "error" ? "error" : "warning";
  const next: CustomRule[] = [
    ...existing.filter((rule) => rule.name.toLowerCase() !== name.trim().toLowerCase()),
    { name: name.trim(), pattern: pattern.trim(), severity }
  ];
  await writeCustomRules(next);
  void vscode.window.showInformationMessage(
    `SecretGuard: saved custom rule "${name.trim()}". ${next.length} custom rule${next.length === 1 ? "" : "s"} active.`
  );
}

async function manageCustomRulesCommand(): Promise<unknown> {
  if (!ensurePro("Custom regex rules")) return undefined;
  const current = readCustomRules();
  const pick = await vscode.window.showQuickPick(
    [
      { label: "$(add) Add Custom Rule…", id: "add" },
      { label: "$(list-unordered) List Custom Rules", description: `${current.length} rule${current.length === 1 ? "" : "s"}`, id: "list" },
      { label: "$(trash) Remove Custom Rule…", id: "remove", description: current.length === 0 ? "no rules yet" : undefined }
    ],
    { title: "SecretGuard — Custom Regex Rules (Pro)", placeHolder: "Add, list or remove custom secret patterns" }
  );
  if (!pick) return undefined;
  if (pick.id === "add") {
    await addCustomRuleFlow(current);
    return readCustomRules();
  }
  if (pick.id === "list") {
    const summary =
      current.length === 0
        ? "SecretGuard: no custom rules defined yet."
        : `SecretGuard custom rules (${current.length}): ${current.map((rule) => `${rule.name} [${rule.severity ?? "warning"}]`).join(", ")}`;
    void vscode.window.showInformationMessage(summary);
    return current;
  }
  if (pick.id === "remove") {
    if (current.length === 0) {
      void vscode.window.showInformationMessage("SecretGuard: no custom rules to remove.");
      return current;
    }
    const target = await vscode.window.showQuickPick(
      current.map((rule) => ({ label: rule.name, description: rule.pattern, rule })),
      { title: "SecretGuard — Remove Custom Rule", placeHolder: "Choose the custom rule to remove" }
    );
    if (!target) return current;
    const next = current.filter((rule) => rule.name !== target.rule.name);
    await writeCustomRules(next);
    void vscode.window.showInformationMessage(`SecretGuard: removed custom rule "${target.rule.name}".`);
    return next;
  }
  return current;
}

export interface ExportReportResult {
  path: string;
  content: string;
  format: "markdown" | "json";
  result: WorkspaceScanResult;
}

async function exportReportCommand(): Promise<ExportReportResult | undefined> {
  if (!ensurePro("Security audit report export")) return undefined;
  const root = requireWorkspaceRoot();
  if (!root) return undefined;
  const formatPick = await vscode.window.showQuickPick(
    [
      { label: "Markdown report (.md)", description: "Human-readable security audit report", id: "markdown" as const },
      { label: "JSON report (.json)", description: "Machine-readable findings for scripts and CI", id: "json" as const }
    ],
    { title: "SecretGuard — Export Security Audit Report", placeHolder: "Choose the report format" }
  );
  if (!formatPick) return undefined;
  const result = await scanWorkspace(root, scanOptionsFromSettings());
  const generatedAt = new Date();
  const meta = {
    productName: PRODUCT_NAME,
    productVersion: PRODUCT_VERSION,
    generatedAt,
    workspaceName: path.basename(root)
  };
  const content = formatPick.id === "json" ? buildJsonReport(result, meta) : buildMarkdownReport(result, meta);
  const extension = formatPick.id === "json" ? "json" : "md";
  const outPath = path.join(root, `${REPORT_FILE_PREFIX}-${timestampForFile(generatedAt)}.${extension}`);
  await fsp.writeFile(outPath, content, "utf8");
  await vscode.window.showTextDocument(vscode.Uri.file(outPath));
  void vscode.window.showInformationMessage(
    `SecretGuard: security audit report saved to ${path.basename(outPath)} (${result.totalFindings} finding${result.totalFindings === 1 ? "" : "s"}, ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"} scanned).`
  );
  return { path: outPath, content, format: formatPick.id, result };
}

/* ------------------------------------------------------------------ */
/* Quick menu                                                          */
/* ------------------------------------------------------------------ */

async function showMenuCommand(): Promise<void> {
  const pro = isProNow();
  const items: Array<{ label: string; description?: string; command: string }> = [
    { label: "$(shield) Scan Current File", command: "secretguard.scanCurrentFile" },
    { label: "$(files) Scan Open Tabs", command: "secretguard.scanOpenTabs" },
    { label: "$(wrench) Fix All Issues in Current File", command: "secretguard.fixAllInFile" },
    { label: `${pro ? "$(check)" : "$(lock)"} Scan Workspace (Pro)`, command: "secretguard.scanWorkspace" },
    { label: `${pro ? "$(check)" : "$(lock)"} Scan Git Staged Changes (Pro)`, command: "secretguard.scanStaged" },
    { label: `${pro ? "$(check)" : "$(lock)"} Install Pre-commit Guard (Pro)`, command: "secretguard.installGitHook" },
    { label: `${pro ? "$(check)" : "$(lock)"} Remove Pre-commit Guard (Pro)`, command: "secretguard.removeGitHook" },
    { label: `${pro ? "$(check)" : "$(lock)"} Open/Create .secretguardignore (Pro)`, command: "secretguard.editIgnoreFile" },
    { label: `${pro ? "$(check)" : "$(lock)"} Manage Custom Regex Rules (Pro)`, command: "secretguard.manageCustomRules" },
    { label: `${pro ? "$(check)" : "$(lock)"} Export Security Audit Report (Pro)`, command: "secretguard.exportReport" },
    { label: "$(key) Activate Pro License…", description: pro ? "Pro is active" : "Free tier", command: "secretguard.activateLicense" },
    { label: "$(sync) Verify License Now", command: "secretguard.verifyLicense" },
    { label: "$(rocket) Get Pro — $19 Lifetime…", command: "secretguard.openUpgrade" }
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: `SecretGuard ${PRODUCT_VERSION} — ${pro ? "Pro" : "Free"}`,
    placeHolder: describeLicenseState(runtime?.licenseState, Date.now())
  });
  if (!pick) return;
  await vscode.commands.executeCommand(pick.command);
}

/* ------------------------------------------------------------------ */
/* Activate / deactivate                                               */
/* ------------------------------------------------------------------ */

export async function activate(context: vscode.ExtensionContext): Promise<SecretGuardApi> {
  // Load saved license state (secret key + cached verification state).
  const savedKey = await context.secrets.get(SECRET_LICENSE_KEY);
  const storedState = context.globalState.get<LicenseState>(STATE_LICENSE);
  let licenseState: LicenseState = createEmptyLicenseState();
  if (savedKey) {
    if (storedState && normalizeLicenseKey(storedState.key) === normalizeLicenseKey(savedKey)) {
      licenseState = storedState;
    } else {
      licenseState = { ...createEmptyLicenseState(), key: normalizeLicenseKey(savedKey) };
    }
  }

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  const diagnostics = vscode.languages.createDiagnosticCollection(DIAGNOSTIC_SOURCE);
  const output = vscode.window.createOutputChannel(PRODUCT_NAME);
  runtime = {
    context,
    statusBar,
    diagnostics,
    output,
    licenseState,
    findingsByUri: new Map(),
    scanTimers: new Map(),
    activeCount: 0
  };

  const register = (id: string, handler: (...args: any[]) => any): void => {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  };
  register("secretguard.scanCurrentFile", scanCurrentFileCommand);
  register("secretguard.scanOpenTabs", scanOpenTabsCommand);
  register("secretguard.fixAllInFile", fixAllInFileCommand);
  register("secretguard.showMenu", showMenuCommand);
  register("secretguard.activateLicense", activateLicenseCommand);
  register("secretguard.verifyLicense", verifyLicenseCommand);
  register("secretguard.removeLicense", removeLicenseCommand);
  register("secretguard.openUpgrade", openUpgradeCommand);
  register("secretguard.scanWorkspace", scanWorkspaceCommand);
  register("secretguard.scanStaged", scanStagedCommand);
  register("secretguard.installGitHook", installGitHookCommand);
  register("secretguard.removeGitHook", removeGitHookCommand);
  register("secretguard.editIgnoreFile", editIgnoreFileCommand);
  register("secretguard.manageCustomRules", manageCustomRulesCommand);
  register("secretguard.exportReport", exportReportCommand);

  context.subscriptions.push(statusBar, diagnostics, output);

  // Quick Fix provider (lightbulb) for SecretGuard diagnostics.
  const codeActionProvider = vscode.languages.registerCodeActionsProvider(
    [{ scheme: "file" }, { scheme: "untitled" }],
    {
      provideCodeActions(document: vscode.TextDocument, range: vscode.Range) {
        if (!runtime) return [];
        const findings = runtime.findingsByUri.get(document.uri.toString()) ?? [];
        if (findings.length === 0) return [];
        const rangeStart = document.offsetAt(range.start);
        const rangeEnd = document.offsetAt(range.end);
        const relevant = findings.filter((finding) => {
          if (rangeStart === rangeEnd) return finding.start <= rangeStart && rangeStart <= finding.end;
          return finding.start < rangeEnd && rangeStart < finding.end;
        });
        return relevant.flatMap((finding) => quickFixActionsFor(document, finding));
      }
    },
    { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
  );
  context.subscriptions.push(codeActionProvider);

  // Real-time diagnostics: open / change (debounced) / save / close.
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((document) => {
      void scanDocument(document);
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (!event.contentChanges || event.contentChanges.length === 0) return;
      scheduleScan(event.document);
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      void scanDocument(document);
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      clearDocumentState(document.uri);
    })
  );

  refreshStatusBar();

  // Re-check a stored license on startup and hourly when due (24h cadence + 7-day offline grace).
  void maybeReverifyInBackground(Date.now());
  const timer = setInterval(() => {
    void maybeReverifyInBackground(Date.now());
  }, 60 * 60 * 1000);
  if (typeof timer === "object" && typeof (timer as { unref?: () => void }).unref === "function") {
    (timer as { unref: () => void }).unref();
  }
  context.subscriptions.push({ dispose: () => clearInterval(timer) });

  return {
    getLicenseState: () => runtime!.licenseState,
    isPro: () => isProNow(),
    refreshStatusBar
  };
}

export function deactivate(): void {
  if (runtime) {
    for (const timer of runtime.scanTimers.values()) clearTimeout(timer);
    runtime.scanTimers.clear();
    try {
      runtime.diagnostics.dispose();
    } catch {
      /* ignore */
    }
    try {
      runtime.statusBar.dispose();
    } catch {
      /* ignore */
    }
    try {
      runtime.output.dispose();
    } catch {
      /* ignore */
    }
  }
  ignoreCache.clear();
  runtime = null;
}
