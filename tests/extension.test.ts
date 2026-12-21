import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { __mock, commands, createMockContext, DiagnosticSeverity, Position, Range, Uri } from "./mocks/vscode";
import { activate, deactivate, type SecretGuardApi } from "../src/extension";
import { DEFAULT_IGNORE_TEMPLATE, GUMROAD_PRODUCT_URL, SECRET_LICENSE_KEY, STATE_LICENSE } from "../src/config";
import type { LicenseState } from "../src/core/license";
import { TOKENS } from "./fixtures";

const PROJECT_ROOT = path.resolve(__dirname, "..");
const DAY = 24 * 60 * 60 * 1000;

let root = "";
let ctx: any;
let api: SecretGuardApi | undefined;

async function writeFiles(dir: string, files: Record<string, string | Buffer>): Promise<void> {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(assertion: () => void, timeout = 3000): Promise<void> {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeout) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await sleep(25);
    }
  }
  throw lastError;
}

function proState(now: number): LicenseState {
  return {
    key: "TEST-LICENSE-KEY",
    status: "active",
    lastVerifiedAt: now,
    lastAttemptAt: now,
    email: "buyer@example.com",
    purchaseId: "purchase-1",
    productName: "SecretGuard Pro",
    reason: "none",
    message: "Pro is active.",
    offline: false
  };
}

async function seedProLicense(now = Date.now(), override: Partial<LicenseState> = {}): Promise<void> {
  ctx = createMockContext(PROJECT_ROOT);
  await ctx.secrets.store(SECRET_LICENSE_KEY, "TEST-LICENSE-KEY");
  await ctx.globalState.update(STATE_LICENSE, { ...proState(now), ...override });
}

async function start(): Promise<SecretGuardApi> {
  if (!ctx) ctx = createMockContext(PROJECT_ROOT);
  api = await activate(ctx);
  return api;
}

async function shutdown(): Promise<void> {
  deactivate();
  if (ctx?.subscriptions) {
    for (const sub of ctx.subscriptions) {
      try {
        sub.dispose?.();
      } catch {
        /* ignore */
      }
    }
  }
}

function diagCollection() {
  return __mock.diagnosticCollections[0];
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
}

async function initGitRepo(dir: string): Promise<void> {
  execFileSync("git", ["init", "-q", "-b", "main", dir]);
  git(dir, "config", "user.email", "tester@example.com");
  git(dir, "config", "user.name", "Tester");
  git(dir, "config", "commit.gpgsign", "false");
}

beforeEach(async () => {
  __mock.reset();
  ctx = undefined;
  api = undefined;
  root = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-ext-"));
  await writeFiles(root, {
    "src/index.ts": "export const hello = (name: string) => `hi ${name}`;\n",
    "src/config.ts": `export const apiKey = "${TOKENS.openai}";\n`,
    "README.md": "# Demo Project\n"
  });
  __mock.setWorkspace(root);
});

afterEach(async () => {
  await shutdown();
  if (root) await fs.rm(root, { recursive: true, force: true });
});

describe("extension — activation & license state", () => {
  it("registers all 15 commands, a diagnostic collection, a Quick Fix provider and the status bar", async () => {
    const a = await start();
    expect(__mock.commands.size).toBe(15);
    expect(__mock.diagnosticCollections.length).toBeGreaterThanOrEqual(1);
    expect(__mock.codeActionProviders.length).toBe(1);
    expect(a.isPro()).toBe(false);
    const bar = __mock.statusBarItems[0];
    expect(bar.visible).toBe(true);
    expect(bar.text).toContain("SecretGuard");
    expect(bar.text).not.toContain("Pro");
    expect(bar.command).toBe("secretguard.showMenu");
    expect(bar.tooltip).toContain("Free");
  });

  it("restores a stored, recently verified Pro license on activation", async () => {
    await seedProLicense();
    const a = await start();
    expect(a.isPro()).toBe(true);
    expect(__mock.statusBarItems[0].text).toContain("SecretGuard Pro");
    expect(__mock.statusBarItems[0].tooltip).toContain("Pro active (buyer@example.com)");
  });

  it("treats a license verified more than 7 days ago as expired (Free) on activation", async () => {
    const now = Date.now();
    await seedProLicense(now - 8 * DAY, { lastAttemptAt: now });
    const a = await start();
    expect(a.isPro()).toBe(false);
  });

  it("ignores a stored license state when no secret key is present", async () => {
    ctx = createMockContext(PROJECT_ROOT);
    await ctx.globalState.update(STATE_LICENSE, proState(Date.now()));
    const a = await start();
    expect(a.isPro()).toBe(false);
  });

  it("opens the Gumroad upgrade page via openUpgrade", async () => {
    await start();
    await commands.executeCommand("secretguard.openUpgrade");
    expect(__mock.openedUrls).toEqual([GUMROAD_PRODUCT_URL]);
  });

  it("verifyLicense without a saved key opens the activation input box (cancel is a no-op)", async () => {
    await start();
    await commands.executeCommand("secretguard.verifyLicense");
    expect(__mock.messages.filter((m) => m.level === "info")).toEqual([]);
  });

  it("removeLicense requires confirmation and returns to Free", async () => {
    await seedProLicense();
    const a = await start();
    expect(a.isPro()).toBe(true);
    __mock.responses.warning.push("Remove License Key");
    await commands.executeCommand("secretguard.removeLicense");
    expect(a.isPro()).toBe(false);
    expect(await ctx.secrets.get(SECRET_LICENSE_KEY)).toBeUndefined();
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("removed"))).toBe(true);
  });
});

describe("extension — Free tier real-time diagnostics & Quick Fix", () => {
  it("scans a document on open and publishes diagnostics with a masked preview", async () => {
    await start();
    const docPath = path.join(root, "src/config.ts");
    const text = await fs.readFile(docPath, "utf8");
    const doc = __mock.openDocument(docPath, text, "typescript");
    __mock.fireDidOpen(doc);

    await waitFor(() => {
      const diags = diagCollection().get(doc.uri) ?? [];
      expect(diags).toHaveLength(1);
    });
    const diags = diagCollection().get(doc.uri)!;
    const diag = diags[0];
    expect(diag.source).toBe("SecretGuard");
    expect(diag.code).toBe("openai-api-key");
    expect(diag.severity).toBe(DiagnosticSeverity.Error);
    expect(diag.message).toContain(`${TOKENS.openai.slice(0, 4)}…${TOKENS.openai.slice(-4)}`);
    expect(diag.message).not.toContain(TOKENS.openai);
    expect(diag.range.start).toMatchObject({ line: 0, character: 23 });
    expect(__mock.statusBarItems[0].text).toContain(": 1");
  });

  it("re-scans after edits (debounced) and clears diagnostics when the secret is removed", async () => {
    await start();
    const docPath = path.join(root, "src/live.ts");
    const doc = __mock.openDocument(docPath, "export const ok = 1;\n", "typescript");
    __mock.fireDidOpen(doc);
    await sleep(60);
    expect(diagCollection().get(doc.uri) ?? []).toEqual([]);

    doc.setText(`const stripeKey = "${TOKENS.stripe}";\n`);
    __mock.fireDidChange(doc);
    // Debounced: not immediate.
    expect(diagCollection().get(doc.uri) ?? []).toEqual([]);
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toHaveLength(1));
    expect(diagCollection().get(doc.uri)![0].code).toBe("stripe-secret-key");

    doc.setText("const stripeKey = process.env.STRIPE_SECRET_KEY;\n");
    __mock.fireDidChange(doc);
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toEqual([]));
    expect(__mock.statusBarItems[0].text).not.toContain(": 1");
  });

  it("scans immediately on save and clears state on close", async () => {
    await start();
    const docPath = path.join(root, "src/saved.ts");
    const doc = __mock.openDocument(docPath, "const key = 1;\n", "typescript");
    __mock.fireDidOpen(doc);
    doc.setText(`const token = "${TOKENS.githubPat}";\n`);
    __mock.fireDidSave(doc);
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toHaveLength(1));

    __mock.fireDidClose(doc);
    expect(diagCollection().get(doc.uri)).toBeUndefined();
  });

  it("respects the secretguard.enabled setting", async () => {
    __mock.config.set("secretguard.enabled", false);
    await start();
    const doc = __mock.openDocument(path.join(root, "src/config.ts"), `const key = "${TOKENS.openai}";\n`);
    __mock.fireDidOpen(doc);
    await sleep(80);
    expect(diagCollection().get(doc.uri) ?? []).toEqual([]);
  });

  it("provides two Quick Fix code actions ([REDACTED] and process.env) for a diagnostic", async () => {
    await start();
    const docPath = path.join(root, "src/fix.ts");
    const line = `export const stripeSecretKey = "${TOKENS.stripe}";\n`;
    const doc = __mock.openDocument(docPath, line, "typescript");
    __mock.fireDidOpen(doc);
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toHaveLength(1));

    const provider = __mock.codeActionProviders[0].provider;
    const finding = __mock.diagnosticCollections[0].get(doc.uri)![0];
    const cursor = new Position(finding.range.start.line, finding.range.start.character);
    const actions = provider.provideCodeActions(doc, new Range(cursor, cursor), { diagnostics: [] });
    expect(actions).toHaveLength(2);
    expect(actions[0].title).toBe("Replace with [REDACTED]");
    expect(actions[0].isPreferred).toBe(true);
    expect(actions[1].title).toBe("Replace with process.env.STRIPE_SECRET_KEY");

    const redactedText = actions[0].edit.entries[0].newText;
    expect(redactedText).toBe("[REDACTED]");
    expect(actions[0].edit.entries[0].uri.toString()).toBe(doc.uri.toString());
    // The env Quick Fix also removes the surrounding quotes so the result is an expression.
    expect(actions[1].edit.entries[0].newText).toBe("process.env.STRIPE_SECRET_KEY");
    expect(actions[1].edit.entries[0].range.start.character).toBe(31);

    // No actions when the cursor is far away from the finding.
    const far = new Position(0, 0);
    expect(provider.provideCodeActions(doc, new Range(far, far), { diagnostics: [] })).toEqual([]);

    expect(__mock.applyEdit(actions[0].edit)).toBe(true);
    expect(doc.getText()).toBe('export const stripeSecretKey = "[REDACTED]";\n');
  });

  it("scanCurrentFile reports findings and scanOpenTabs summarises all open tabs", async () => {
    await start();
    const docA = __mock.openDocument(path.join(root, "src/config.ts"), await fs.readFile(path.join(root, "src/config.ts"), "utf8"), "typescript");
    const docB = __mock.openDocument(path.join(root, "src/index.ts"), await fs.readFile(path.join(root, "src/index.ts"), "utf8"), "typescript");
    __mock.activeTextEditor = { document: docA };
    const res = await commands.executeCommand<any>("secretguard.scanCurrentFile");
    expect(res.findings).toHaveLength(1);
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("1 potential secret"))).toBe(true);

    __mock.messages.length = 0;
    const summary = await commands.executeCommand<any>("secretguard.scanOpenTabs");
    expect(summary.tabs).toBe(2);
    expect(summary.findings).toBe(1);
    expect(summary.files.find((f: any) => f.name === "config.ts").findings).toBe(1);
    expect(summary.files.find((f: any) => f.name === "index.ts").findings).toBe(0);
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("open tab"))).toBe(true);
    void docB;
  });

  it("scanCurrentFile warns when no editor is open", async () => {
    await start();
    await commands.executeCommand("secretguard.scanCurrentFile");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("open a file"))).toBe(true);
  });

  it("fixAllInFile replaces every finding with [REDACTED] and clears diagnostics", async () => {
    await start();
    const docPath = path.join(root, "src/multi.ts");
    const doc = __mock.openDocument(docPath, `const a = "${TOKENS.openai}";\nconst b = "${TOKENS.stripe}";\n`, "typescript");
    __mock.activeTextEditor = { document: doc };
    __mock.quickPickResponses.push("redacted");
    const res = await commands.executeCommand<any>("secretguard.fixAllInFile");
    expect(res.fixed).toBe(2);
    expect(doc.getText()).toBe('const a = "[REDACTED]";\nconst b = "[REDACTED]";\n');
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toEqual([]));
  });

  it("fixAllInFile supports process.env references", async () => {
    await start();
    const docPath = path.join(root, "src/multi2.ts");
    const doc = __mock.openDocument(docPath, `export const stripeKey = "${TOKENS.stripe}";\n`, "typescript");
    __mock.activeTextEditor = { document: doc };
    __mock.quickPickResponses.push("env");
    const res = await commands.executeCommand<any>("secretguard.fixAllInFile");
    expect(res.fixed).toBe(1);
    expect(doc.getText()).toBe("export const stripeKey = process.env.STRIPE_KEY;\n");
  });

  it("fixAllInFile reports when there is nothing to fix", async () => {
    await start();
    const doc = __mock.openDocument(path.join(root, "src/index.ts"), "export const ok = 1;\n", "typescript");
    __mock.activeTextEditor = { document: doc };
    const res = await commands.executeCommand<any>("secretguard.fixAllInFile");
    expect(res).toEqual({ fixed: 0 });
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("no secrets to fix"))).toBe(true);
  });

  it("applies .secretguardignore paths and rule:<id> lines to live diagnostics", async () => {
    await start();
    await writeFiles(root, {
      ".secretguardignore": "ignored/\nrule:stripe-secret-key\n"
    });

    const ignoredDoc = __mock.openDocument(path.join(root, "ignored/secret.ts"), `const key = "${TOKENS.openai}";\n`);
    __mock.fireDidOpen(ignoredDoc);
    await sleep(120);
    expect(diagCollection().get(ignoredDoc.uri) ?? []).toEqual([]);

    const ruleDisabledDoc = __mock.openDocument(path.join(root, "src/stripe.ts"), `const key = "${TOKENS.stripe}";\n`);
    __mock.fireDidOpen(ruleDisabledDoc);
    await sleep(120);
    expect(diagCollection().get(ruleDisabledDoc.uri) ?? []).toEqual([]);

    const activeDoc = __mock.openDocument(path.join(root, "src/openai.ts"), `const key = "${TOKENS.openai}";\n`);
    __mock.fireDidOpen(activeDoc);
    await waitFor(() => expect(diagCollection().get(activeDoc.uri) ?? []).toHaveLength(1));
  });

  it("ignores custom rules configured while on the Free tier", async () => {
    __mock.config.set("secretguard.customRules", [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }]);
    await start();
    const doc = __mock.openDocument(path.join(root, "src/corp.ts"), `const t = "corp_AbCdEfGhIjKlMnOpQrStUvWx";\n`);
    __mock.fireDidOpen(doc);
    await sleep(120);
    expect(diagCollection().get(doc.uri) ?? []).toEqual([]);
  });
});

describe("extension — Free tier gating of Pro commands", () => {
  const proCommands = [
    "secretguard.scanWorkspace",
    "secretguard.scanStaged",
    "secretguard.installGitHook",
    "secretguard.removeGitHook",
    "secretguard.editIgnoreFile",
    "secretguard.manageCustomRules",
    "secretguard.exportReport"
  ];

  it.each(proCommands)("%s is gated on Free with an upgrade prompt", async (commandId) => {
    await start();
    const result = await commands.executeCommand(commandId);
    expect(result).toBeUndefined();
    const warning = __mock.messages.find((m) => m.level === "warning");
    expect(warning?.message).toContain("Pro feature");
    expect(warning?.items).toEqual(["Get Pro — $19", "Enter License Key"]);
  });

  it("opens the Gumroad page when the user picks 'Get Pro — $19'", async () => {
    await start();
    __mock.responses.warning.push("Get Pro — $19");
    await commands.executeCommand("secretguard.scanWorkspace");
    expect(__mock.openedUrls).toEqual([GUMROAD_PRODUCT_URL]);
  });
});

describe("extension — Pro features", () => {
  it("scans the workspace, paints diagnostics and reports the summary", async () => {
    await seedProLicense();
    await start();
    await writeFiles(root, {
      ".secretguardignore": "ignored/\n",
      "ignored/leak.ts": `const leaked = "${TOKENS.githubPat}";\n`
    });

    const result = await commands.executeCommand<any>("secretguard.scanWorkspace");
    expect(result.filesScanned).toBeGreaterThanOrEqual(3);
    expect(result.totalFindings).toBe(1);
    expect(result.findings[0]).toMatchObject({ path: "src/config.ts", ruleId: "openai-api-key" });
    expect(result.findings.some((f: any) => f.path === "ignored/leak.ts")).toBe(false);

    const diagnostics = diagCollection().get(Uri.file(path.join(root, "src/config.ts"))) ?? [];
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].source).toBe("SecretGuard");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("workspace scan found 1 potential secret"))).toBe(true);
    expect(__mock.outputLines.some((line) => line.includes("src/config.ts:1:"))).toBe(true);
  });

  it("reports a clean workspace scan when there are no findings", async () => {
    await seedProLicense();
    await start();
    await fs.rm(path.join(root, "src/config.ts"));
    const result = await commands.executeCommand<any>("secretguard.scanWorkspace");
    expect(result.totalFindings).toBe(0);
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("no secrets found"))).toBe(true);
  });

  it("scanStaged reports staged secrets and offers to install the pre-commit guard", async () => {
    await seedProLicense();
    await start();
    await initGitRepo(root);
    git(root, "add", "src/config.ts", "src/index.ts");

    __mock.responses.warning.push("Install Pre-commit Guard");
    const result = await commands.executeCommand<any>("secretguard.scanStaged");
    expect(result.isGitRepo).toBe(true);
    expect(result.filesScanned).toBe(2);
    expect(result.totalFindings).toBe(1);
    const warning = __mock.messages.find((m) => m.level === "warning");
    expect(warning?.message).toContain("staged changes");
    expect(warning?.items).toContain("Install Pre-commit Guard");

    const hookPath = path.join(root, ".git/hooks/pre-commit");
    const hook = await fs.readFile(hookPath, "utf8");
    expect(hook).toContain("SecretGuard pre-commit guard");
    expect(hook).toContain("dist/secretguard-cli.js");
    expect(hook).toContain(PROJECT_ROOT.split(path.sep).join("/"));
  });

  it("scanStaged reports a clean result and handles non-git folders", async () => {
    await seedProLicense();
    await start();
    await initGitRepo(root);
    git(root, "add", "src/index.ts");
    const clean = await commands.executeCommand<any>("secretguard.scanStaged");
    expect(clean.totalFindings).toBe(0);
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("no secrets detected"))).toBe(true);

    const emptyDir = await fs.mkdtemp(path.join(os.tmpdir(), "secretguard-nogit-"));
    try {
      __mock.setWorkspace(emptyDir);
      await commands.executeCommand("secretguard.scanStaged");
      expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("not a Git repository"))).toBe(true);
    } finally {
      await fs.rm(emptyDir, { recursive: true, force: true });
      __mock.setWorkspace(root);
    }
  });

  it("installGitHook installs, reports already-installed and handles foreign hooks", async () => {
    await seedProLicense();
    await start();
    await initGitRepo(root);

    const first = await commands.executeCommand<any>("secretguard.installGitHook");
    expect(first.status).toBe("installed");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("pre-commit guard installed"))).toBe(true);

    const second = await commands.executeCommand<any>("secretguard.installGitHook");
    expect(second.status).toBe("already-installed");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("already installed"))).toBe(true);

    // Foreign hook present: first attempt is blocked, then "Back Up & Replace" succeeds.
    await fs.rm(path.join(root, ".git/hooks/pre-commit"));
    await fs.writeFile(path.join(root, ".git/hooks/pre-commit"), "#!/bin/sh\necho custom\n", "utf8");
    const blocked = await commands.executeCommand<any>("secretguard.installGitHook");
    expect(blocked.status).toBe("existing-hook");
    const modal = __mock.messages.find((m) => m.level === "warning" && m.modal);
    expect(modal?.items).toEqual(["Back Up & Replace"]);

    __mock.responses.warning.push("Back Up & Replace");
    const replaced = await commands.executeCommand<any>("secretguard.installGitHook");
    expect(replaced.status).toBe("installed");
    expect(replaced.backupPath).toBeTruthy();
    expect(await fs.readFile(replaced.backupPath, "utf8")).toContain("echo custom");
  });

  it("removeGitHook removes only SecretGuard hooks and leaves foreign hooks untouched", async () => {
    await seedProLicense();
    await start();
    await initGitRepo(root);
    await commands.executeCommand("secretguard.installGitHook");
    const removed = await commands.executeCommand<any>("secretguard.removeGitHook");
    expect(removed.status).toBe("removed");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("pre-commit guard removed"))).toBe(true);

    const again = await commands.executeCommand<any>("secretguard.removeGitHook");
    expect(again.status).toBe("not-installed");

    await fs.writeFile(path.join(root, ".git/hooks/pre-commit"), "#!/bin/sh\necho custom\n", "utf8");
    const foreign = await commands.executeCommand<any>("secretguard.removeGitHook");
    expect(foreign.status).toBe("foreign-hook");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("left untouched"))).toBe(true);
  });

  it("editIgnoreFile creates the template on first run and opens it afterwards", async () => {
    await seedProLicense();
    await start();
    const created = await commands.executeCommand<string>("secretguard.editIgnoreFile");
    expect(created).toBe(path.join(root, ".secretguardignore"));
    expect(await fs.readFile(created!, "utf8")).toBe(DEFAULT_IGNORE_TEMPLATE);
    expect(__mock.shownDocuments).toContain(Uri.file(created!).toString());
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("created .secretguardignore"))).toBe(true);

    await commands.executeCommand("secretguard.editIgnoreFile");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("opened .secretguardignore"))).toBe(true);
  });

  it("manageCustomRules adds, lists and removes custom regex rules", async () => {
    await seedProLicense();
    await start();

    __mock.quickPickResponses.push("add");
    __mock.inputBoxResponses.push("Internal token");
    __mock.inputBoxResponses.push((options: any) => {
      expect(options.validateInput("([bad")).toContain("Invalid regular expression");
      expect(options.validateInput("corp_[A-Za-z0-9]{24}")).toBeUndefined();
      return "corp_[A-Za-z0-9]{24}";
    });
    __mock.quickPickResponses.push("error");
    const added = await commands.executeCommand<any>("secretguard.manageCustomRules");
    expect(added).toEqual([{ name: "Internal token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }]);
    const update = __mock.configUpdates.find((u) => u.key === "secretguard.customRules");
    expect(update?.value).toEqual(added);

    __mock.quickPickResponses.push("list");
    await commands.executeCommand("secretguard.manageCustomRules");
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("Internal token [error]"))).toBe(true);

    __mock.quickPickResponses.push("remove");
    __mock.quickPickResponses.push("Internal token");
    const remaining = await commands.executeCommand<any>("secretguard.manageCustomRules");
    expect(remaining).toEqual([]);
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("removed custom rule"))).toBe(true);
  });

  it("applies Pro custom rules to diagnostics", async () => {
    await seedProLicense();
    __mock.config.set("secretguard.customRules", [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }]);
    await start();
    const doc = __mock.openDocument(path.join(root, "src/corp.ts"), `const t = "corp_AbCdEfGhIjKlMnOpQrStUvWx";\n`);
    __mock.fireDidOpen(doc);
    await waitFor(() => expect(diagCollection().get(doc.uri) ?? []).toHaveLength(1));
    expect(diagCollection().get(doc.uri)![0].code).toBe("custom:corp-token");
    expect(diagCollection().get(doc.uri)![0].severity).toBe(DiagnosticSeverity.Error);
  });

  it("exportReport writes a Markdown report into the workspace", async () => {
    await seedProLicense();
    await start();
    __mock.quickPickResponses.push("markdown");
    const res = await commands.executeCommand<any>("secretguard.exportReport");
    expect(res.format).toBe("markdown");
    expect(res.path.startsWith(path.join(root, "SecretGuard-Report-"))).toBe(true);
    expect(res.path.endsWith(".md")).toBe(true);
    const content = await fs.readFile(res.path, "utf8");
    expect(content).toContain("# SecretGuard Security Audit Report");
    expect(content).toContain("OpenAI API key (`openai-api-key`)");
    expect(content).not.toContain(TOKENS.openai);
    expect(__mock.shownDocuments).toContain(Uri.file(res.path).toString());
    expect(__mock.messages.some((m) => m.level === "info" && m.message.includes("security audit report saved"))).toBe(true);
  });

  it("exportReport writes a JSON report when chosen", async () => {
    await seedProLicense();
    await start();
    __mock.quickPickResponses.push("json");
    const res = await commands.executeCommand<any>("secretguard.exportReport");
    expect(res.format).toBe("json");
    const parsed = JSON.parse(await fs.readFile(res.path, "utf8"));
    expect(parsed.generator).toBe("SecretGuard");
    expect(parsed.summary.totalFindings).toBe(1);
    expect(parsed.findings[0].path).toBe("src/config.ts");
    expect(parsed.findings[0].preview).toContain("…");
  });

  it("showMenu runs the picked command", async () => {
    await start();
    __mock.quickPickResponses.push("Scan Current File");
    const doc = __mock.openDocument(path.join(root, "src/config.ts"), await fs.readFile(path.join(root, "src/config.ts"), "utf8"));
    __mock.activeTextEditor = { document: doc };
    await commands.executeCommand("secretguard.showMenu");
    expect(__mock.messages.some((m) => m.level === "warning" && m.message.includes("1 potential secret"))).toBe(true);
  });
});
