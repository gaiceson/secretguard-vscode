#!/usr/bin/env node
/**
 * Smoke test for the BUILT VSIX package (secretguard-1.0.0.vsix).
 *
 * Extracts the packaged VSIX, verifies the manifest, loads the bundled
 * extension/dist/extension.js into a stubbed VS Code host and exercises the
 * real commands against temporary workspaces and Git repositories:
 *
 *   Free: real-time diagnostics, Quick Fix code actions, scan current file,
 *         scan open tabs, fix all, Pro-command gating.
 *   Pro:  workspace scan, staged scan, pre-commit guard install + REAL
 *         `git commit` blocked by the bundled CLI, report export, custom rules,
 *         .secretguardignore creation, guard removal.
 *
 * Writes evidence/smoke-built-extension.json and exits non-zero on any failure.
 */
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const Module = require("node:module");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const EVIDENCE = path.join(ROOT, "evidence/smoke-built-extension.json");
const VSIX = path.join(ROOT, "secretguard-1.0.0.vsix");

// Synthetic tokens assembled at runtime so the source has no token-shaped literal.
const OPENAI_TOKEN = ["sk", "-proj-", "SmokeTestSmokeTest", "AbCdEfGhIjKlMnOpQrStUvWx0123456789"].join("");
const STRIPE_TOKEN = ["sk", "_live_", "SmokeTestAbCdEfGhIjKlMnOpQrSt"].join("");
const CORP_TOKEN = ["corp", "_AbCdEfGhIjKlMnOpQrStUvWx"].join("");

/* ---------------------------- vscode stub ---------------------------- */

const FileType = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 };
const StatusBarAlignment = { Left: 1, Right: 2 };
const ConfigurationTarget = { Global: 1, Workspace: 2, WorkspaceFolder: 3 };
const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };

class Uri {
  constructor(scheme, fsPath) {
    this.scheme = scheme;
    this.fsPath = fsPath;
  }
  get path() {
    return this.fsPath.replace(/\\/g, "/");
  }
  static file(p) {
    return new Uri("file", path.resolve(p));
  }
  static parse(value) {
    if (value.startsWith("file://")) return new Uri("file", value.slice("file://".length));
    return new Uri("https", value);
  }
  static joinPath(base, ...segments) {
    return new Uri(base.scheme, path.join(base.fsPath, ...segments));
  }
  toString() {
    return this.scheme === "file" ? `file://${this.fsPath}` : this.fsPath;
  }
}

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

class Diagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
    this.source = undefined;
    this.code = undefined;
  }
}

class WorkspaceEdit {
  constructor() {
    this.entries = [];
  }
  replace(uri, range, newText) {
    this.entries.push({ uri, range, newText });
  }
}

class CodeAction {
  constructor(title, kind) {
    this.title = title;
    this.kind = kind;
    this.edit = undefined;
    this.isPreferred = false;
  }
}

const CodeActionKind = { QuickFix: { value: "quickfix" } };

function createDoc(uri, text, languageId = "plaintext") {
  let content = text;
  const doc = {
    uri,
    fileName: uri.fsPath,
    languageId,
    version: 1,
    getText() {
      return content;
    },
    setText(next) {
      content = next;
      doc.version++;
    },
    positionAt(offset) {
      const clamped = Math.max(0, Math.min(content.length, offset));
      let line = 0;
      let lineStart = 0;
      for (let i = 0; i < clamped; i++) {
        if (content.charCodeAt(i) === 10) {
          line++;
          lineStart = i + 1;
        }
      }
      return new Position(line, clamped - lineStart);
    },
    offsetAt(position) {
      let line = 0;
      let index = 0;
      while (line < position.line && index < content.length) {
        if (content.charCodeAt(index) === 10) line++;
        index++;
      }
      if (line < position.line) return content.length;
      return Math.max(0, Math.min(content.length, index + position.character));
    }
  };
  return doc;
}

function createHost(extensionPath) {
  const state = {
    config: new Map(),
    messages: [],
    responses: { info: [], warning: [] },
    inputBoxResponses: [],
    quickPickResponses: [],
    openedUrls: [],
    commands: new Map(),
    workspaceFolders: [],
    statusBarItems: [],
    diagnostics: [],
    outputLines: [],
    textDocuments: [],
    shownDocuments: [],
    codeActionProviders: [],
    listeners: { didOpen: [], didChange: [], didSave: [], didClose: [] }
  };

  const handleMessage = (level, args) => {
    const message = String(args[0]);
    let rest = args.slice(1);
    let modal = false;
    if (rest[0] && typeof rest[0] === "object" && !(rest[0] instanceof String)) {
      modal = Boolean(rest[0].modal);
      rest = rest.slice(1);
    }
    const items = rest.map(String);
    state.messages.push({ level, message, items, modal });
    const queue = state.responses[level];
    return Promise.resolve(queue.length ? queue.shift() : undefined);
  };

  const makeCollection = (name) => {
    const entries = new Map();
    const keyOf = (uri) => (typeof uri === "string" ? uri : uri.toString());
    const collection = {
      name,
      entries,
      set(uri, diagnostics) {
        entries.set(keyOf(uri), diagnostics);
      },
      get(uri) {
        return entries.get(keyOf(uri));
      },
      delete(uri) {
        entries.delete(keyOf(uri));
      },
      clear() {
        entries.clear();
      },
      forEach(cb) {
        for (const [key, diags] of entries) cb(Uri.parse(key), diags);
      },
      dispose() {
        entries.clear();
      }
    };
    state.diagnostics.push(collection);
    return collection;
  };

  const vscode = {
    FileType,
    StatusBarAlignment,
    ConfigurationTarget,
    DiagnosticSeverity,
    Diagnostic,
    Range,
    Position,
    Uri,
    WorkspaceEdit,
    CodeAction,
    CodeActionKind,
    workspace: {
      get workspaceFolders() {
        return state.workspaceFolders.length ? state.workspaceFolders : undefined;
      },
      get textDocuments() {
        return state.textDocuments;
      },
      getWorkspaceFolder(uri) {
        return state.workspaceFolders.find((f) => {
          const rel = path.relative(f.uri.fsPath, uri.fsPath);
          return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
        });
      },
      getConfiguration(section) {
        const full = (key) => (section ? `${section}.${key}` : key);
        return {
          get(key, defaultValue) {
            return state.config.has(full(key)) ? state.config.get(full(key)) : defaultValue;
          },
          async update(key, value) {
            state.config.set(full(key), value);
          }
        };
      },
      async applyEdit(edit) {
        for (const entry of edit.entries) {
          const doc = state.textDocuments.find((d) => d.uri.toString() === entry.uri.toString());
          if (!doc) continue;
          const start = doc.offsetAt(entry.range.start);
          const end = doc.offsetAt(entry.range.end);
          const text = doc.getText();
          doc.setText(text.slice(0, start) + entry.newText + text.slice(end));
        }
        return true;
      },
      onDidOpenTextDocument(listener) {
        state.listeners.didOpen.push(listener);
        return { dispose() {} };
      },
      onDidChangeTextDocument(listener) {
        state.listeners.didChange.push(listener);
        return { dispose() {} };
      },
      onDidSaveTextDocument(listener) {
        state.listeners.didSave.push(listener);
        return { dispose() {} };
      },
      onDidCloseTextDocument(listener) {
        state.listeners.didClose.push(listener);
        return { dispose() {} };
      }
    },
    window: {
      get activeTextEditor() {
        return state.activeTextEditor;
      },
      createStatusBarItem() {
        const item = {
          text: "",
          tooltip: "",
          command: "",
          visible: false,
          show() {
            this.visible = true;
          },
          hide() {
            this.visible = false;
          },
          dispose() {
            this.visible = false;
          }
        };
        state.statusBarItems.push(item);
        return item;
      },
      createOutputChannel(name) {
        return {
          name,
          appendLine(line) {
            state.outputLines.push(line);
          },
          append(text) {
            state.outputLines.push(text);
          },
          show() {},
          dispose() {}
        };
      },
      showInformationMessage(...args) {
        return handleMessage("info", args);
      },
      showWarningMessage(...args) {
        return handleMessage("warning", args);
      },
      async showInputBox() {
        if (!state.inputBoxResponses.length) return undefined;
        const responder = state.inputBoxResponses.shift();
        return typeof responder === "function" ? responder({}) : responder;
      },
      async showQuickPick(items) {
        if (!state.quickPickResponses.length) return undefined;
        const responder = state.quickPickResponses.shift();
        if (typeof responder === "function") return responder(items);
        if (typeof responder === "string") {
          return items.find((item) => item.id === responder || String(item.label ?? "").includes(responder));
        }
        return responder;
      },
      async showTextDocument(uriOrDoc) {
        const uri = uriOrDoc && uriOrDoc.uri ? uriOrDoc.uri : uriOrDoc;
        if (uri && typeof uri.toString === "function") state.shownDocuments.push(uri.toString());
        return { document: uriOrDoc };
      }
    },
    commands: {
      registerCommand(id, handler) {
        state.commands.set(id, handler);
        return { dispose() {} };
      },
      async executeCommand(id, ...args) {
        const h = state.commands.get(id);
        if (!h) throw new Error(`command not registered: ${id}`);
        return h(...args);
      }
    },
    languages: {
      createDiagnosticCollection: makeCollection,
      registerCodeActionsProvider(selector, provider) {
        state.codeActionProviders.push({ selector, provider });
        return { dispose() {} };
      }
    },
    env: {
      clipboard: {
        async writeText() {},
        async readText() {
          return "";
        }
      },
      async openExternal(uri) {
        state.openedUrls.push(uri.toString());
        return true;
      }
    }
  };

  const secrets = new Map();
  const globalState = new Map();
  const context = {
    subscriptions: [],
    extensionPath,
    extensionUri: Uri.file(extensionPath),
    secrets: {
      async get(k) {
        return secrets.get(k);
      },
      async store(k, v) {
        secrets.set(k, v);
      },
      async delete(k) {
        secrets.delete(k);
      }
    },
    globalState: {
      get(k, d) {
        return globalState.has(k) ? globalState.get(k) : d;
      },
      async update(k, v) {
        globalState.set(k, v);
      }
    }
  };

  return { vscode, state, context };
}

/* ------------------------------ harness ------------------------------ */

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push({ name, pass: false, error: String(error && error.stack ? error.stack : error) });
    console.log(`  FAIL  ${name}: ${error.message ?? error}`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(assertion, timeout = 3000) {
  const start = Date.now();
  let lastError;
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

async function writeFiles(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, content);
  }
}

function loadExtension(bundlePath, host) {
  const originalLoad = Module._load;
  Module._load = function patched(request, parent, isMain) {
    if (request === "vscode") return host.vscode;
    return originalLoad.apply(this, arguments);
  };
  delete require.cache[require.resolve(bundlePath)];
  try {
    return require(bundlePath);
  } finally {
    Module._load = originalLoad;
  }
}

async function main() {
  assert.ok(fs.existsSync(VSIX), `${VSIX} must exist before the smoke test`);
  const vsixBytes = fs.statSync(VSIX).size;

  const work = await fsp.mkdtemp(path.join(os.tmpdir(), "secretguard-smoke-"));
  const extractDir = path.join(work, "vsix");
  await fsp.mkdir(extractDir, { recursive: true });
  execFileSync("python3", ["-m", "zipfile", "-e", VSIX, extractDir], { stdio: "pipe" });

  const extDir = path.join(extractDir, "extension");
  const bundlePath = path.join(extDir, "dist/extension.js");
  const cliPath = path.join(extDir, "dist/secretguard-cli.js");
  const manifestXml = await fsp.readFile(path.join(extractDir, "extension.vsixmanifest"), "utf8");
  const pkg = JSON.parse(await fsp.readFile(path.join(extDir, "package.json"), "utf8"));
  const bundleSource = await fsp.readFile(bundlePath, "utf8");
  const cliSource = await fsp.readFile(cliPath, "utf8");

  const report = {
    generatedAt: new Date().toISOString(),
    vsix: {
      file: path.basename(VSIX),
      bytes: vsixBytes,
      files: [],
      manifest: { id: pkg.publisher + "." + pkg.name, version: pkg.version, displayName: pkg.displayName }
    },
    bundle: {
      path: "extension/dist/extension.js",
      bytes: Buffer.byteLength(bundleSource),
      requires: [...new Set([...bundleSource.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]))].sort(),
      unminified: bundleSource.split("\n").length > 500,
      hasBanner: bundleSource.includes("No telemetry")
    },
    cli: {
      path: "extension/dist/secretguard-cli.js",
      bytes: Buffer.byteLength(cliSource),
      requires: [...new Set([...cliSource.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]))].sort(),
      hasShebang: cliSource.startsWith("#!/usr/bin/env node"),
      unminified: cliSource.split("\n").length > 200
    },
    results: []
  };
  report.vsix.files = JSON.parse(
    execFileSync("python3", ["-c", `import zipfile,json;print(json.dumps(zipfile.ZipFile(${JSON.stringify(VSIX)}).namelist()))`], {
      encoding: "utf8"
    })
  );

  console.log("SecretGuard built-VSIX smoke test");

  await check("VSIX manifest carries publisher ohtoson, extension secretguard-pro and version 1.0.0", () => {
    assert.ok(manifestXml.includes('Id="secretguard-pro"'));
    assert.ok(manifestXml.includes('Publisher="ohtoson"'));
    assert.ok(manifestXml.includes('Version="1.0.0"'));
    assert.equal(report.vsix.manifest.id, "ohtoson.secretguard-pro");
    assert.equal(pkg.publisher, "ohtoson");
    assert.equal(pkg.name, "secretguard-pro");
    assert.equal(pkg.version, "1.0.0");
    assert.ok(report.vsix.files.includes("extension/dist/extension.js"));
    assert.ok(report.vsix.files.includes("extension/dist/secretguard-cli.js"));
    assert.ok(report.vsix.files.includes("extension/assets/icon.png"));
    assert.ok(!report.vsix.files.some((f) => f.startsWith("extension/src/")));
  });

  await check("extension bundle only requires vscode + node builtins, is unminified and carries the policy banner", () => {
    const allowed = new Set(["vscode", "node:child_process", "node:fs", "node:fs/promises", "node:https", "node:path", "node:util", "node:os", "node:crypto"]);
    for (const req of report.bundle.requires) assert.ok(allowed.has(req), `unexpected require: ${req}`);
    assert.ok(report.bundle.unminified);
    assert.ok(report.bundle.hasBanner);
  });

  await check("CLI bundle only requires node builtins, starts with a shebang and is unminified", () => {
    const allowed = new Set(["node:child_process", "node:fs", "node:fs/promises", "node:path", "node:util"]);
    for (const req of report.cli.requires) assert.ok(allowed.has(req), `unexpected require: ${req}`);
    assert.ok(report.cli.hasShebang);
    assert.ok(report.cli.unminified);
  });

  /* ------------------------------ Free tier ------------------------------ */

  const workspace = path.join(work, "workspace");
  await writeFiles(workspace, {
    "src/app.ts": `export const greeting = "hello";\n`,
    "src/config.ts": `export const apiKey = "${OPENAI_TOKEN}";\n`,
    "src/stripe.ts": `export const stripeKey = "${STRIPE_TOKEN}";\n`,
    "README.md": "# Smoke fixture\n",
    ".secretguardignore": "ignored/\n"
  });

  const host = createHost(extDir);
  host.state.workspaceFolders = [{ uri: Uri.file(workspace), name: "workspace", index: 0 }];
  const ext = loadExtension(bundlePath, host);
  await ext.activate(host.context);
  const collection = host.state.diagnostics[0];

  await check("Free: activate registers 15 commands, a Quick Fix provider and shows the Free status bar", () => {
    assert.equal(host.state.commands.size, 15);
    assert.equal(host.state.codeActionProviders.length, 1);
    assert.ok(collection);
    const bar = host.state.statusBarItems[0];
    assert.ok(bar.visible);
    assert.ok(bar.text.includes("SecretGuard"));
    assert.ok(!bar.text.includes("Pro"));
  });

  const configDocPath = path.join(workspace, "src/config.ts");
  const configDoc = createDoc(Uri.file(configDocPath), `export const apiKey = "${OPENAI_TOKEN}";\n`, "typescript");
  host.state.textDocuments.push(configDoc);
  host.state.listeners.didOpen.forEach((listener) => listener(configDoc));

  await check("Free: opening a file with a secret publishes a diagnostic with a masked preview", async () => {
    await waitFor(() => assert.equal((collection.get(configDoc.uri) || []).length, 1));
    const diag = collection.get(configDoc.uri)[0];
    assert.equal(diag.source, "SecretGuard");
    assert.equal(diag.code, "openai-api-key");
    assert.equal(diag.severity, DiagnosticSeverity.Error);
    assert.ok(diag.message.includes(OPENAI_TOKEN.slice(0, 4) + "…" + OPENAI_TOKEN.slice(-4)));
    assert.ok(!diag.message.includes(OPENAI_TOKEN));
    assert.ok(host.state.statusBarItems[0].text.includes(": 1"));
  });

  await check("Free: Quick Fix code actions offer [REDACTED] and process.env.<NAME> replacements", async () => {
    const provider = host.state.codeActionProviders[0].provider;
    const diag = collection.get(configDoc.uri)[0];
    const cursor = new Position(diag.range.start.line, diag.range.start.character);
    const actions = provider.provideCodeActions(configDoc, new Range(cursor, cursor), { diagnostics: [] });
    assert.equal(actions.length, 2);
    assert.equal(actions[0].title, "Replace with [REDACTED]");
    assert.ok(actions[0].isPreferred);
    assert.match(actions[1].title, /^Replace with process\.env\./);
    assert.equal(actions[0].edit.entries[0].newText, "[REDACTED]");
    assert.ok(actions[1].edit.entries[0].newText.startsWith("process.env."));

    host.vscode.workspace.applyEdit(actions[0].edit);
    assert.ok(configDoc.getText().includes('"[REDACTED]"'));
    assert.ok(!configDoc.getText().includes(OPENAI_TOKEN));
  });

  await check("Free: Scan Current File and Scan Open Tabs report findings", async () => {
    const stripeDoc = createDoc(Uri.file(path.join(workspace, "src/stripe.ts")), `export const stripeKey = "${STRIPE_TOKEN}";\n`, "typescript");
    host.state.textDocuments.push(stripeDoc);
    host.state.activeTextEditor = { document: stripeDoc };
    const current = await host.vscode.commands.executeCommand("secretguard.scanCurrentFile");
    assert.equal(current.findings.length, 1);
    assert.equal(current.findings[0].ruleId, "stripe-secret-key");
    const summary = await host.vscode.commands.executeCommand("secretguard.scanOpenTabs");
    assert.equal(summary.tabs, 2);
    assert.equal(summary.findings, 1);
  });

  await check("Free: Fix All Issues in Current File redacts every finding in the active file", async () => {
    const docPath = path.join(workspace, "src/multi.ts");
    const doc = createDoc(Uri.file(docPath), `const a = "${OPENAI_TOKEN}";\nconst b = "${STRIPE_TOKEN}";\n`, "typescript");
    host.state.textDocuments.push(doc);
    host.state.activeTextEditor = { document: doc };
    host.state.quickPickResponses.push("redacted");
    const res = await host.vscode.commands.executeCommand("secretguard.fixAllInFile");
    assert.equal(res.fixed, 2);
    assert.equal(doc.getText(), 'const a = "[REDACTED]";\nconst b = "[REDACTED]";\n');
  });

  await check("Free: Pro commands are gated with an upgrade prompt", async () => {
    host.state.messages.length = 0;
    const res = await host.vscode.commands.executeCommand("secretguard.scanWorkspace");
    assert.equal(res, undefined);
    const warn = host.state.messages.find((m) => m.level === "warning");
    assert.ok(warn && warn.message.includes("Pro feature"));
    assert.deepEqual(warn.items, ["Get Pro — $19", "Enter License Key"]);
  });

  /* ------------------------------ CLI + hook ------------------------------ */

  const repo = path.join(work, "repo");
  await fsp.mkdir(repo, { recursive: true });
  const gitEnv = { ...process.env, PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}` };
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", env: gitEnv });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "smoke@example.com");
  git("config", "user.name", "Smoke Tester");
  git("config", "commit.gpgsign", "false");
  await writeFiles(repo, {
    "src/leak.ts": `export const token = "${OPENAI_TOKEN}";\n`,
    ".secretguardignore": "ignored/\n"
  });
  git("add", "src/leak.ts", ".secretguardignore");

  await check("CLI: bundled secretguard-cli.js blocks staged secrets with masked output only", () => {
    const run = spawnSync(process.execPath, [cliPath, "--staged", "--root", repo], { encoding: "utf8", env: gitEnv });
    assert.equal(run.status, 1, `expected exit 1, got ${run.status}: ${run.stderr}`);
    assert.ok(run.stderr.includes("commit blocked"));
    assert.ok(run.stderr.includes("src/leak.ts:1:"));
    assert.ok(run.stderr.includes("openai-api-key"));
    assert.ok(run.stderr.includes(OPENAI_TOKEN.slice(0, 4) + "…"));
    assert.ok(!run.stderr.includes(OPENAI_TOKEN));
    assert.ok(run.stderr.includes("git commit --no-verify"));
  });

  /* ------------------------------ Pro tier ------------------------------ */

  const proHost = createHost(extDir);
  proHost.state.workspaceFolders = [{ uri: Uri.file(repo), name: "repo", index: 0 }];
  const now = Date.now();
  await proHost.context.secrets.store("secretguard.licenseKey", "SMOKE-TEST-KEY");
  await proHost.context.globalState.update("secretguard.licenseState", {
    key: "SMOKE-TEST-KEY",
    status: "active",
    lastVerifiedAt: now,
    lastAttemptAt: now,
    email: "smoke@example.com",
    purchaseId: "smoke-1",
    productName: "SecretGuard Pro",
    reason: "none",
    message: "Pro is active.",
    offline: false
  });
  const extPro = loadExtension(bundlePath, proHost);
  await extPro.activate(proHost.context);

  await check("Pro: license state is restored and the status bar shows SecretGuard Pro", () => {
    assert.ok(proHost.state.statusBarItems[0].text.includes("SecretGuard Pro"));
    assert.ok(proHost.state.statusBarItems[0].tooltip.includes("Pro active (smoke@example.com)"));
  });

  await check("Pro: Scan Workspace finds the secret and paints problems diagnostics", async () => {
    const res = await proHost.vscode.commands.executeCommand("secretguard.scanWorkspace");
    assert.equal(res.totalFindings, 1);
    assert.equal(res.findings[0].path, "src/leak.ts");
    const diags = proHost.state.diagnostics[0].get(Uri.file(path.join(repo, "src/leak.ts"))) || [];
    assert.equal(diags.length, 1);
    assert.equal(diags[0].code, "openai-api-key");
  });

  await check("Pro: Scan Git Staged Changes reports the staged secret", async () => {
    proHost.state.responses.warning.push(undefined);
    const res = await proHost.vscode.commands.executeCommand("secretguard.scanStaged");
    assert.equal(res.isGitRepo, true);
    assert.equal(res.totalFindings, 1);
    assert.equal(res.findings[0].path, "src/leak.ts");
  });

  await check("Pro: Install Pre-commit Guard writes the hook and a real git commit is blocked by it", async () => {
    proHost.state.responses.warning.push(undefined);
    const res = await proHost.vscode.commands.executeCommand("secretguard.installGitHook");
    assert.equal(res.status, "installed");
    const hookPath = path.join(repo, ".git/hooks/pre-commit");
    const hook = await fsp.readFile(hookPath, "utf8");
    assert.ok(hook.includes("SecretGuard pre-commit guard"));
    assert.ok(hook.includes(cliPath.split(path.sep).join("/")));

    const commit = spawnSync("git", ["-C", repo, "commit", "-m", "add leak"], { encoding: "utf8", env: gitEnv });
    assert.notEqual(commit.status, 0, "git commit should be blocked by the pre-commit guard");
    const output = `${commit.stdout}\n${commit.stderr}`;
    assert.ok(output.includes("commit blocked"), `expected commit blocked output, got: ${output}`);
    assert.ok(!output.includes(OPENAI_TOKEN));
  });

  await check("Pro: after redacting and re-staging, the guarded commit succeeds", async () => {
    await fsp.writeFile(path.join(repo, "src/leak.ts"), 'export const token = process.env.OPENAI_API_KEY;\n');
    git("add", "src/leak.ts");
    const commit = spawnSync("git", ["-C", repo, "commit", "-m", "redact secret"], { encoding: "utf8", env: gitEnv });
    assert.equal(commit.status, 0, `expected commit to succeed, got: ${commit.stdout}\n${commit.stderr}`);
    const log = git("log", "--oneline");
    assert.ok(log.includes("redact secret"));
  });

  await check("Pro: Export Security Audit Report writes Markdown and JSON reports", async () => {
    await fsp.writeFile(path.join(repo, "src/leak.ts"), `export const token = "${OPENAI_TOKEN}";\n`);
    proHost.state.quickPickResponses.push("markdown");
    const md = await proHost.vscode.commands.executeCommand("secretguard.exportReport");
    const mdContent = await fsp.readFile(md.path, "utf8");
    assert.ok(mdContent.includes("# SecretGuard Security Audit Report"));
    assert.ok(mdContent.includes("openai-api-key"));
    assert.ok(!mdContent.includes(OPENAI_TOKEN));

    proHost.state.quickPickResponses.push("json");
    const json = await proHost.vscode.commands.executeCommand("secretguard.exportReport");
    const parsed = JSON.parse(await fsp.readFile(json.path, "utf8"));
    assert.equal(parsed.generator, "SecretGuard");
    assert.equal(parsed.findings[0].path, "src/leak.ts");
    assert.ok(!JSON.stringify(parsed).includes(OPENAI_TOKEN));
  });

  await check("Pro: Manage Custom Regex Rules adds a rule and the diagnostic engine uses it", async () => {
    proHost.state.quickPickResponses.push("add");
    proHost.state.inputBoxResponses.push("Corp token");
    proHost.state.inputBoxResponses.push("corp_[A-Za-z0-9]{24}");
    proHost.state.quickPickResponses.push("error");
    await proHost.vscode.commands.executeCommand("secretguard.manageCustomRules");
    const saved = proHost.state.config.get("secretguard.customRules");
    assert.deepEqual(saved, [{ name: "Corp token", pattern: "corp_[A-Za-z0-9]{24}", severity: "error" }]);

    const docPath = path.join(repo, "src/corp.ts");
    const doc = createDoc(Uri.file(docPath), `const t = "${CORP_TOKEN}";\n`, "typescript");
    proHost.state.textDocuments.push(doc);
    proHost.state.listeners.didOpen.forEach((listener) => listener(doc));
    await waitFor(() => assert.equal((proHost.state.diagnostics[0].get(doc.uri) || []).length, 1));
    assert.equal(proHost.state.diagnostics[0].get(doc.uri)[0].code, "custom:corp-token");
  });

  await check("Pro: Open/Create .secretguardignore creates the template file", async () => {
    await fsp.rm(path.join(repo, ".secretguardignore"), { force: true });
    const ignorePath = await proHost.vscode.commands.executeCommand("secretguard.editIgnoreFile");
    const content = await fsp.readFile(ignorePath, "utf8");
    assert.ok(ignorePath.endsWith(".secretguardignore"));
    assert.ok(content.includes("rule:<rule-id>"));
  });

  await check("Pro: Remove Pre-commit Guard removes the hook", async () => {
    const res = await proHost.vscode.commands.executeCommand("secretguard.removeGitHook");
    assert.equal(res.status, "removed");
    assert.ok(!fs.existsSync(path.join(repo, ".git/hooks/pre-commit")));
  });

  await fsp.rm(work, { recursive: true, force: true });

  report.results = results;
  report.result = results.every((r) => r.pass) ? "PASS" : "FAIL";
  report.passed = results.filter((r) => r.pass).length;
  report.total = results.length;
  await fsp.mkdir(path.dirname(EVIDENCE), { recursive: true });
  await fsp.writeFile(EVIDENCE, JSON.stringify(report, null, 2));
  console.log(`\n${report.result}: ${report.passed}/${report.total} checks passed → ${path.relative(ROOT, EVIDENCE)}`);
  process.exit(report.result === "PASS" ? 0 : 1);
}

main().catch((error) => {
  console.error("Smoke test crashed:", error);
  process.exit(1);
});
