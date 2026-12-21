/*
SecretGuard — Real-time API Key & Secret Leak Blocker
Built from the TypeScript source in src/ with esbuild. No minification or obfuscation.
No telemetry. Network access: api.gumroad.com (license verification only).
License: MIT (see LICENSE)
*/
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate,
  httpsFetcher: () => httpsFetcher
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"));
var fs = __toESM(require("node:fs"));
var fsp3 = __toESM(require("node:fs/promises"));
var path3 = __toESM(require("node:path"));
var https = __toESM(require("node:https"));

// src/config.ts
var PRODUCT_NAME = "SecretGuard";
var PRODUCT_VERSION = "1.0.0";
var GUMROAD_PRODUCT_PERMALINK = "secretguard-pro";
var GUMROAD_PRODUCT_URL = `https://gaiceson.gumroad.com/l/${GUMROAD_PRODUCT_PERMALINK}`;
var GUMROAD_PRODUCT_ID = "lBZzue4hhJ1LvcYE6du5rg==";
var GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
var OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1e3;
var REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1e3;
var LICENSE_REQUEST_TIMEOUT_MS = 15e3;
var SECRET_LICENSE_KEY = "secretguard.licenseKey";
var STATE_LICENSE = "secretguard.licenseState";
var DIAGNOSTIC_SOURCE = "SecretGuard";
var IGNORE_FILE_NAME = ".secretguardignore";
var DEFAULT_MAX_FILE_BYTES = 512 * 1024;
var DEFAULT_ENTROPY_THRESHOLD = 3.6;
var DEFAULT_ENTROPY_MIN_LENGTH = 20;
var SCAN_DEBOUNCE_MS = 200;
var HOOK_MARKER = "SecretGuard pre-commit guard";
var HOOK_FILE_NAME = "pre-commit";
var CLI_BUNDLE_RELATIVE_PATH = "dist/secretguard-cli.js";
var ALWAYS_SKIPPED_DIRS = [
  ".git",
  ".hg",
  ".svn",
  ".cache",
  ".next",
  ".nuxt",
  ".turbo",
  ".vscode-test",
  "node_modules"
];
var DEFAULT_SKIPPED_FILE_NAMES = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "composer.lock",
  "Cargo.lock",
  "poetry.lock",
  "Gemfile.lock",
  "flake.lock"
];
var BINARY_EXTENSIONS = /* @__PURE__ */ new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
  ".psd",
  ".pdf",
  ".zip",
  ".gz",
  ".tgz",
  ".bz2",
  ".xz",
  ".7z",
  ".rar",
  ".vsix",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".class",
  ".jar",
  ".war",
  ".o",
  ".a",
  ".wasm",
  ".mp3",
  ".mp4",
  ".m4a",
  ".wav",
  ".ogg",
  ".flac",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".sqlite",
  ".db",
  ".bin",
  ".dat",
  ".pyc",
  ".pyo",
  ".node"
]);
var REPORT_FILE_PREFIX = "SecretGuard-Report";
var DEFAULT_IGNORE_TEMPLATE = `# SecretGuard ignore file (gitignore-style patterns).
# Matching paths are skipped by workspace scans, live diagnostics and the pre-commit guard.
# Use "rule:<rule-id>" on its own line to disable a rule for this workspace
# (for example: rule:generic-password-assignment).
node_modules/
dist/
build/
coverage/
*.lock
package-lock.json
yarn.lock
pnpm-lock.yaml
`;

// src/core/entropy.ts
function shannonEntropy(value) {
  if (!value) return 0;
  const chars = Array.from(value);
  const freq = /* @__PURE__ */ new Map();
  for (const ch of chars) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / chars.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}
function charClasses(value) {
  const classes = { lower: false, upper: false, digit: false, symbol: false, count: 0 };
  for (const ch of value) {
    if (ch >= "a" && ch <= "z") classes.lower = true;
    else if (ch >= "A" && ch <= "Z") classes.upper = true;
    else if (ch >= "0" && ch <= "9") classes.digit = true;
    else classes.symbol = true;
  }
  classes.count = [classes.lower, classes.upper, classes.digit, classes.symbol].filter(Boolean).length;
  return classes;
}
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var PLACEHOLDER_TOKENS = /* @__PURE__ */ new Set([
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
function isPlaceholderValue(raw) {
  const value = raw.trim();
  if (!value) return true;
  const lower = value.toLowerCase();
  if (value.includes("process.env") || value.includes("${") || value.includes("{{") || value.includes("<%") || lower.includes("[redacted]")) {
    return true;
  }
  if (/^[<\[{(].*[>\]})]$/.test(value)) return true;
  if (/^[•*#xX._\-]+$/.test(value)) return true;
  if (/x{4,}/.test(lower) || /0{4,}/.test(lower)) return true;
  if (lower.startsWith("changeme") || lower.startsWith("change_me") || lower.startsWith("change-me")) return true;
  if (lower.startsWith("your") || lower.endsWith("here")) return true;
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((token) => PLACEHOLDER_TOKENS.has(token))) return true;
  return false;
}
var ASSIGNED_QUOTED_RE = /(?:[:=]\s*)(["'`])([A-Za-z0-9+/=_\-.]{20,160})\1/g;
var PATH_LIKE_RE = /^(?:\.{0,2}\/|[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$)/;
function findHighEntropyCandidates(text, options = {}) {
  const threshold = options.threshold ?? DEFAULT_ENTROPY_THRESHOLD;
  const minLength = options.minLength ?? DEFAULT_ENTROPY_MIN_LENGTH;
  const maxLength = options.maxLength ?? 160;
  const out = [];
  const re = new RegExp(ASSIGNED_QUOTED_RE.source, "g");
  let match;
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

// src/core/rules.ts
function looksLikeRealSecret(secret) {
  const value = secret.trim();
  if (isPlaceholderValue(value)) return false;
  if (UUID_PATTERN.test(value)) return false;
  if (!/[A-Za-z]/.test(value)) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !value.includes("@")) return false;
  const entropy = shannonEntropy(value);
  if (entropy < 2.4) return false;
  if (!/[0-9]/.test(value) && entropy < 3.2) return false;
  return true;
}
var validateAwsSecret = (secret) => !isPlaceholderValue(secret) && shannonEntropy(secret) >= 2.8;
var validateJwt = (secret) => {
  try {
    const header = Buffer.from(secret.split(".")[0], "base64url").toString("utf8");
    return header.trimStart().startsWith("{");
  } catch {
    return false;
  }
};
var validateUrlPassword = (secret) => {
  const value = secret.trim();
  if (!value) return false;
  if (isPlaceholderValue(value)) return false;
  if (/^[<{%$]/.test(value)) return false;
  return true;
};
var SECRET_RULES = [
  /* ------------------------------ AI providers ------------------------------ */
  {
    id: "anthropic-api-key",
    name: "Anthropic API key",
    category: "ai",
    description: "Possible Anthropic API key detected.",
    pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "openrouter-api-key",
    name: "OpenRouter API key",
    category: "ai",
    description: "Possible OpenRouter API key detected.",
    pattern: /\bsk-or-v1-[a-fA-F0-9]{48,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "openai-api-key",
    name: "OpenAI API key",
    category: "ai",
    description: "Possible OpenAI API key detected.",
    pattern: /\bsk-(?!ant-)(?!or-v1-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "google-ai-api-key",
    name: "Google AI API key",
    category: "ai",
    description: "Possible Google AI / Gemini API key detected.",
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "huggingface-token",
    name: "Hugging Face access token",
    category: "ai",
    description: "Possible Hugging Face access token detected.",
    pattern: /\bhf_[A-Za-z0-9]{30,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "replicate-token",
    name: "Replicate API token",
    category: "ai",
    description: "Possible Replicate API token detected.",
    pattern: /\br8_[A-Za-z0-9]{30,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "groq-api-key",
    name: "Groq API key",
    category: "ai",
    description: "Possible Groq API key detected.",
    pattern: /\bgsk_[A-Za-z0-9]{40,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "perplexity-api-key",
    name: "Perplexity API key",
    category: "ai",
    description: "Possible Perplexity API key detected.",
    pattern: /\bpplx-[A-Za-z0-9]{40,}\b/,
    severity: "error",
    confidence: "high"
  },
  /* --------------------------------- Cloud --------------------------------- */
  {
    id: "aws-access-key-id",
    name: "AWS access key ID",
    category: "cloud",
    description: "Possible AWS access key ID detected.",
    pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "aws-secret-access-key",
    name: "AWS secret access key",
    category: "cloud",
    description: "Possible AWS secret access key detected.",
    pattern: /(?:aws_secret_access_key|awsSecretAccessKey|AWS_SECRET_ACCESS_KEY|aws_secret_key|secretAccessKey|SecretAccessKey)["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})["']?/,
    severity: "error",
    confidence: "high",
    secretGroup: 1,
    validate: validateAwsSecret
  },
  {
    id: "azure-storage-account-key",
    name: "Azure Storage account key",
    category: "cloud",
    description: "Possible Azure Storage account key detected.",
    pattern: /\bAccountKey=([A-Za-z0-9+/]{40,}={0,2})/i,
    severity: "error",
    confidence: "high",
    secretGroup: 1
  },
  {
    id: "digitalocean-token",
    name: "DigitalOcean API token",
    category: "cloud",
    description: "Possible DigitalOcean API token detected.",
    pattern: /\bdop_v1_[a-f0-9]{64}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "supabase-token",
    name: "Supabase access token",
    category: "cloud",
    description: "Possible Supabase personal access token detected.",
    pattern: /\bsbp_[a-f0-9]{40}\b/,
    severity: "error",
    confidence: "high"
  },
  /* --------------------------- Version control / dev ----------------------- */
  {
    id: "github-classic-pat",
    name: "GitHub personal access token",
    category: "vcs",
    description: "Possible GitHub personal access token detected.",
    pattern: /\bghp_[A-Za-z0-9]{36}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "github-oauth-token",
    name: "GitHub OAuth access token",
    category: "vcs",
    description: "Possible GitHub OAuth access token detected.",
    pattern: /\bgho_[A-Za-z0-9]{36}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "github-app-token",
    name: "GitHub App token",
    category: "vcs",
    description: "Possible GitHub App token detected.",
    pattern: /\b(?:ghu|ghs)_[A-Za-z0-9]{36}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "github-fine-grained-pat",
    name: "GitHub fine-grained personal access token",
    category: "vcs",
    description: "Possible GitHub fine-grained personal access token detected.",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "gitlab-pat",
    name: "GitLab personal access token",
    category: "vcs",
    description: "Possible GitLab personal access token detected.",
    pattern: /\bglpat-[A-Za-z0-9_-]{20,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "npm-access-token",
    name: "npm access token",
    category: "vcs",
    description: "Possible npm access token detected.",
    pattern: /\bnpm_[A-Za-z0-9]{36}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "pypi-token",
    name: "PyPI API token",
    category: "vcs",
    description: "Possible PyPI API token detected.",
    pattern: /\bpypi-[A-Za-z0-9_-]{50,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "rubygems-token",
    name: "RubyGems API token",
    category: "vcs",
    description: "Possible RubyGems API token detected.",
    pattern: /\brubygems_[a-f0-9]{48}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "docker-hub-pat",
    name: "Docker Hub access token",
    category: "vcs",
    description: "Possible Docker Hub personal access token detected.",
    pattern: /\bdckr_pat_[A-Za-z0-9_-]{27,}\b/,
    severity: "error",
    confidence: "high"
  },
  /* ------------------------------ Payments --------------------------------- */
  {
    id: "stripe-secret-key",
    name: "Stripe secret key",
    category: "payment",
    description: "Possible Stripe secret key detected.",
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "square-access-token",
    name: "Square access token",
    category: "payment",
    description: "Possible Square access token detected.",
    pattern: /\b(?:sq0atp-|sq0csp-)[A-Za-z0-9_-]{20,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "shopify-token",
    name: "Shopify access token",
    category: "payment",
    description: "Possible Shopify access token detected.",
    pattern: /\bshp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}\b/,
    severity: "error",
    confidence: "high"
  },
  /* ------------------------- Messaging / SaaS tokens ----------------------- */
  {
    id: "slack-token",
    name: "Slack token",
    category: "saas",
    description: "Possible Slack token detected.",
    pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "slack-webhook",
    name: "Slack incoming webhook URL",
    category: "saas",
    description: "Possible Slack webhook URL detected.",
    pattern: /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_\/-]{20,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "discord-bot-token",
    name: "Discord bot token",
    category: "saas",
    description: "Possible Discord bot token detected.",
    pattern: /\b(?:mfa\.[A-Za-z0-9_-]{80,}|(?:MTA|MTE|MTI|MTM|MTQ|MTU|MTY|ND|NT|OD|OT|Mj|Mz)[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,7}\.[A-Za-z0-9_-]{27,40})\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "discord-webhook",
    name: "Discord webhook URL",
    category: "saas",
    description: "Possible Discord webhook URL detected.",
    pattern: /https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{20,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "telegram-bot-token",
    name: "Telegram bot token",
    category: "saas",
    description: "Possible Telegram bot token detected.",
    pattern: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "twilio-api-key",
    name: "Twilio API key",
    category: "saas",
    description: "Possible Twilio API key detected.",
    pattern: /\bSK[0-9a-f]{32}\b/,
    severity: "warning",
    confidence: "medium"
  },
  {
    id: "sendgrid-api-key",
    name: "SendGrid API key",
    category: "saas",
    description: "Possible SendGrid API key detected.",
    pattern: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "mailgun-api-key",
    name: "Mailgun API key",
    category: "saas",
    description: "Possible Mailgun API key detected.",
    pattern: /\bkey-[0-9a-f]{32}\b/,
    severity: "warning",
    confidence: "medium"
  },
  {
    id: "mailchimp-api-key",
    name: "Mailchimp API key",
    category: "saas",
    description: "Possible Mailchimp API key detected.",
    pattern: /\b[0-9a-f]{32}-us\d{1,2}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "notion-token",
    name: "Notion integration token",
    category: "saas",
    description: "Possible Notion integration token detected.",
    pattern: /\b(?:secret_[A-Za-z0-9]{43}|ntn_[A-Za-z0-9]{40,})\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "airtable-token",
    name: "Airtable personal access token",
    category: "saas",
    description: "Possible Airtable personal access token detected.",
    pattern: /\bpat[A-Za-z0-9]{14}\.[a-f0-9]{64}\b/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "figma-token",
    name: "Figma personal access token",
    category: "saas",
    description: "Possible Figma personal access token detected.",
    pattern: /\bfigd_[A-Za-z0-9_-]{40,}/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "linear-api-key",
    name: "Linear API key",
    category: "saas",
    description: "Possible Linear API key detected.",
    pattern: /\blin_api_[A-Za-z0-9]{40}\b/,
    severity: "error",
    confidence: "high"
  },
  /* ----------------------- Auth / keys / database URIs --------------------- */
  {
    id: "jwt",
    name: "JSON Web Token (JWT)",
    category: "auth",
    description: "Possible JSON Web Token detected.",
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/,
    severity: "warning",
    confidence: "medium",
    validate: validateJwt
  },
  {
    id: "private-key-block",
    name: "Private key block",
    category: "private-key",
    description: "Private key material detected. Never commit private keys.",
    pattern: /(-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----)[\s\S]{0,16384}?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "private-key-header",
    name: "Private key header",
    category: "private-key",
    description: "Private key header detected without a matching END marker.",
    pattern: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----/,
    severity: "error",
    confidence: "high"
  },
  {
    id: "bearer-token",
    name: "Bearer token",
    category: "auth",
    description: "Possible hard-coded Bearer token detected.",
    pattern: /(?:^|[^A-Za-z])authorization["']?\s*[:=]\s*["']?bearer\s+([A-Za-z0-9._~+\/=-]{20,})["']?/i,
    severity: "warning",
    confidence: "medium",
    secretGroup: 1,
    validate: looksLikeRealSecret
  },
  {
    id: "db-connection-string",
    name: "Database URI with password",
    category: "database",
    description: "Database connection string contains an embedded password.",
    pattern: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqp|amqps|mssql|sqlserver):\/\/[^:\s\/@'"`]+:([^@\s\/'"`]{3,})@[^\s\/'"`]+/i,
    severity: "error",
    confidence: "high",
    secretGroup: 1,
    validate: validateUrlPassword
  },
  {
    id: "url-embedded-password",
    name: "Password in URL",
    category: "auth",
    description: "URL contains an embedded password.",
    pattern: /\b([a-z][a-z0-9+.-]*):\/\/[^:\s\/@'"`]+:([^@\s\/'"`]{3,})@[^\s\/'"`]+/i,
    severity: "warning",
    confidence: "medium",
    secretGroup: 2,
    validate: validateUrlPassword
  },
  {
    id: "oauth-client-secret",
    name: "OAuth client secret",
    category: "auth",
    description: "Possible OAuth client secret detected.",
    pattern: /(?:client[_-]?secret|clientSecret)["']?\s*[:=]\s*["']([A-Za-z0-9_\-]{16,})["']/i,
    severity: "error",
    confidence: "medium",
    secretGroup: 1,
    validate: looksLikeRealSecret
  },
  /* ------------------------- Generic assignments --------------------------- */
  {
    id: "generic-api-key-assignment",
    name: "Hard-coded API key / token",
    category: "generic",
    description: "Possible hard-coded API key or token in an assignment.",
    pattern: /(?:api[_-]?key|apikey|secret[_-]?key|secretkey|access[_-]?token|authtoken|auth[_-]?token|bearer[_-]?token|private[_-]?key|token)["']?\s*[:=]\s*["']([A-Za-z0-9_\-./+=]{12,})["']/i,
    severity: "warning",
    confidence: "medium",
    secretGroup: 1,
    validate: looksLikeRealSecret
  },
  {
    id: "generic-password-assignment",
    name: "Hard-coded password",
    category: "generic",
    description: "Possible hard-coded password in an assignment.",
    pattern: /(?:password|passwd|pwd)["']?\s*[:=]\s*["']([^"'\s]{8,})["']/i,
    severity: "warning",
    confidence: "medium",
    secretGroup: 1,
    validate: looksLikeRealSecret
  },
  {
    id: "dotenv-secret-assignment",
    name: "Secret value in .env-style assignment",
    category: "generic",
    description: "Possible secret value in an environment-style assignment.",
    pattern: /^[ \t]*(?:export[ \t]+)?([A-Z][A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD|CREDENTIAL|AUTH)[A-Z0-9_]*)[ \t]*=[ \t]*["']?([^\s"'#`]{8,})["']?/m,
    severity: "warning",
    confidence: "medium",
    secretGroup: 2,
    validate: looksLikeRealSecret
  }
];
for (const rule of SECRET_RULES) {
  if (rule.validate) continue;
  if (rule.id === "notion-token") continue;
  rule.validate = (secret) => !isPlaceholderValue(secret);
}
var RULE_COUNT = SECRET_RULES.length;
var RULE_ENV_HINTS = {
  "anthropic-api-key": "ANTHROPIC_API_KEY",
  "openrouter-api-key": "OPENROUTER_API_KEY",
  "openai-api-key": "OPENAI_API_KEY",
  "google-ai-api-key": "GOOGLE_API_KEY",
  "huggingface-token": "HUGGINGFACE_TOKEN",
  "replicate-token": "REPLICATE_API_TOKEN",
  "groq-api-key": "GROQ_API_KEY",
  "perplexity-api-key": "PERPLEXITY_API_KEY",
  "aws-access-key-id": "AWS_ACCESS_KEY_ID",
  "aws-secret-access-key": "AWS_SECRET_ACCESS_KEY",
  "azure-storage-account-key": "AZURE_STORAGE_KEY",
  "digitalocean-token": "DIGITALOCEAN_TOKEN",
  "supabase-token": "SUPABASE_ACCESS_TOKEN",
  "github-classic-pat": "GITHUB_TOKEN",
  "github-oauth-token": "GITHUB_TOKEN",
  "github-app-token": "GITHUB_TOKEN",
  "github-fine-grained-pat": "GITHUB_TOKEN",
  "gitlab-pat": "GITLAB_TOKEN",
  "npm-access-token": "NPM_TOKEN",
  "pypi-token": "PYPI_API_TOKEN",
  "rubygems-token": "RUBYGEMS_API_KEY",
  "docker-hub-pat": "DOCKER_HUB_TOKEN",
  "stripe-secret-key": "STRIPE_SECRET_KEY",
  "square-access-token": "SQUARE_ACCESS_TOKEN",
  "shopify-token": "SHOPIFY_ACCESS_TOKEN",
  "slack-token": "SLACK_TOKEN",
  "slack-webhook": "SLACK_WEBHOOK_URL",
  "discord-bot-token": "DISCORD_BOT_TOKEN",
  "discord-webhook": "DISCORD_WEBHOOK_URL",
  "telegram-bot-token": "TELEGRAM_BOT_TOKEN",
  "twilio-api-key": "TWILIO_API_KEY",
  "sendgrid-api-key": "SENDGRID_API_KEY",
  "mailgun-api-key": "MAILGUN_API_KEY",
  "mailchimp-api-key": "MAILCHIMP_API_KEY",
  "notion-token": "NOTION_TOKEN",
  "airtable-token": "AIRTABLE_TOKEN",
  "figma-token": "FIGMA_TOKEN",
  "linear-api-key": "LINEAR_API_KEY",
  jwt: "JWT_SECRET",
  "private-key-block": "PRIVATE_KEY",
  "private-key-header": "PRIVATE_KEY",
  "bearer-token": "BEARER_TOKEN",
  "db-connection-string": "DB_PASSWORD",
  "url-embedded-password": "URL_PASSWORD",
  "oauth-client-secret": "CLIENT_SECRET",
  "generic-api-key-assignment": "SECRET_KEY",
  "generic-password-assignment": "PASSWORD",
  "dotenv-secret-assignment": "SECRET_KEY",
  "high-entropy-string": "SECRET_KEY"
};

// src/core/scanner.ts
var ENTROPY_RULE_ID = "high-entropy-string";
var ENTROPY_RULE_NAME = "High-entropy secret-like string";
function maskSecret(secret) {
  if (!secret) return "";
  if (secret.length >= 16) return `${secret.slice(0, 4)}\u2026${secret.slice(-4)}`;
  if (secret.length >= 8) return `${secret.slice(0, 2)}\u2026${secret.slice(-2)}`;
  return "\u2022".repeat(Math.min(secret.length, 8));
}
function slugifyRuleName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "rule";
}
function compileCustomRules(custom) {
  const out = [];
  if (!Array.isArray(custom)) return out;
  const seen = /* @__PURE__ */ new Set();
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
function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}
function positionAt(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - lineStarts[lo] + 1 };
}
function scanText(text, options = {}) {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;
  let body = typeof text === "string" ? text : "";
  let truncated = false;
  if (body.length > maxBytes) {
    body = body.slice(0, maxBytes);
    truncated = true;
  }
  const disabled = new Set(options.disabledRuleIds ?? []);
  const rules = [...SECRET_RULES, ...compileCustomRules(options.customRules)];
  const lineStarts = computeLineStarts(body);
  const collected = [];
  let order = 0;
  for (const rule of rules) {
    if (disabled.has(rule.id)) continue;
    const baseFlags = rule.pattern.flags.replace(/[gy]/g, "");
    const flags = Array.from(new Set((baseFlags + "gd").split(""))).join("");
    let re;
    try {
      re = new RegExp(rule.pattern.source, flags);
    } catch {
      continue;
    }
    const group = rule.secretGroup ?? 0;
    let match;
    while ((match = re.exec(body)) !== null) {
      if (match[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      const indices = match.indices;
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
          description: `High-entropy string detected (entropy ${entropy.toFixed(2)} bits/char) \u2014 may be an unknown secret.`,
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
  collected.sort((a, b) => a.finding.start - b.finding.start || a.order - b.order);
  const findings = [];
  for (const { finding } of collected) {
    if (findings.some((kept) => finding.start < kept.end && kept.start < finding.end)) continue;
    findings.push(finding);
  }
  const byRule = {};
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

// src/core/customRules.ts
function parseCustomRules(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const pattern = typeof record.pattern === "string" ? record.pattern.trim() : "";
    if (!name || !pattern) continue;
    const severity = record.severity === "error" ? "error" : "warning";
    out.push({ name, pattern, severity });
  }
  return out;
}
function validateCustomPattern(pattern) {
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

// src/core/git.ts
var import_node_child_process = require("node:child_process");
var fsp2 = __toESM(require("node:fs/promises"));
var path2 = __toESM(require("node:path"));
var import_node_util = require("node:util");

// src/core/workspace.ts
var fsp = __toESM(require("node:fs/promises"));
var path = __toESM(require("node:path"));

// src/core/ignore.ts
function escapeRegex(ch) {
  return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function globToRegexSource(glob, anchored) {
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
function normalizeRelativePath(relativePath) {
  return String(relativePath ?? "").replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/^\/+/, "").replace(/\/{2,}/g, "/").replace(/\/+$/, "").trim();
}
function parseIgnoreLines(lines) {
  if (!lines) return [];
  const list = Array.isArray(lines) ? lines : lines.split(/\r?\n/);
  const rules = [];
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
    let regex;
    try {
      regex = new RegExp(globToRegexSource(line, anchored));
    } catch {
      continue;
    }
    rules.push({ raw: rawLine.trim(), negated, dirOnly, anchored, regex });
  }
  return rules;
}
function ancestorsOf(path4) {
  const parts = path4.split("/");
  const out = [];
  for (let i = 1; i < parts.length; i++) {
    out.push(parts.slice(0, i).join("/"));
  }
  return out;
}
var IgnoreMatcher = class _IgnoreMatcher {
  constructor(rules) {
    this.rules = rules;
  }
  static fromLines(lines) {
    return new _IgnoreMatcher(parseIgnoreLines(lines));
  }
  static fromSources(...sources) {
    const all = [];
    for (const source of sources) all.push(...parseIgnoreLines(source));
    return new _IgnoreMatcher(all);
  }
  get ruleCount() {
    return this.rules.length;
  }
  ignores(relativePath) {
    const path4 = normalizeRelativePath(relativePath);
    if (!path4) return false;
    const ancestors = ancestorsOf(path4);
    let ignored = false;
    for (const rule of this.rules) {
      const direct = rule.regex.test(path4);
      const parentMatch = !direct && ancestors.some((dir) => rule.regex.test(dir));
      if (direct) {
        ignored = !rule.negated;
      } else if (parentMatch && !rule.negated) {
        ignored = true;
      }
    }
    return ignored;
  }
  ignoresDirectory(relativePath) {
    const path4 = normalizeRelativePath(relativePath);
    if (!path4) return false;
    let ignored = false;
    for (const rule of this.rules) {
      if (rule.regex.test(path4)) ignored = !rule.negated;
    }
    return ignored;
  }
};
var EMPTY_IGNORE_RULES = {
  matcher: new IgnoreMatcher([]),
  disabledRuleIds: [],
  patternCount: 0
};
function parseSecretGuardIgnore(content) {
  if (!content) return EMPTY_IGNORE_RULES;
  const pathLines = [];
  const disabledRuleIds = [];
  for (const raw of String(content).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^rule:/i.test(line)) {
      const ids = line.slice(5).split(/[\s,]+/).map((id) => id.trim()).filter(Boolean);
      disabledRuleIds.push(...ids);
      continue;
    }
    pathLines.push(raw);
  }
  const matcher = IgnoreMatcher.fromLines(pathLines);
  return { matcher, disabledRuleIds, patternCount: matcher.ruleCount };
}

// src/core/workspace.ts
function looksBinary(buffer) {
  const len = Math.min(buffer.length, 8e3);
  for (let i = 0; i < len; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}
function isBinaryPath(relPath) {
  const ext = path.extname(relPath.toLowerCase());
  return BINARY_EXTENSIONS.has(ext);
}
async function readSecretGuardIgnore(root) {
  try {
    const content = await fsp.readFile(path.join(root, IGNORE_FILE_NAME), "utf8");
    return parseSecretGuardIgnore(content);
  } catch {
    return EMPTY_IGNORE_RULES;
  }
}
async function scanWorkspace(root, options = {}) {
  const rootAbs = path.resolve(root);
  const ignore = await readSecretGuardIgnore(rootAbs);
  const disabledRuleIds = [.../* @__PURE__ */ new Set([...options.disabledRuleIds ?? [], ...ignore.disabledRuleIds])];
  const scanOptions = { ...options, disabledRuleIds };
  const maxBytes = options.maxFileBytes ?? options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;
  const skippedReasons = {};
  const files = [];
  const findings = [];
  const byRule = {};
  let filesSkipped = 0;
  let errors = 0;
  let warnings = 0;
  let truncatedFiles = 0;
  const skip = (reason) => {
    filesSkipped++;
    skippedReasons[reason] = (skippedReasons[reason] ?? 0) + 1;
  };
  const walk = async (dirAbs, relDir) => {
    let entries;
    try {
      entries = await fsp.readdir(dirAbs, { withFileTypes: true });
    } catch {
      skip("unreadable");
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = path.join(dirAbs, entry.name);
      if (entry.isSymbolicLink()) {
        skip("symlink");
        continue;
      }
      if (entry.isDirectory()) {
        if (ALWAYS_SKIPPED_DIRS.includes(entry.name)) {
          skip("default_dir");
          continue;
        }
        if (ignore.matcher.ignoresDirectory(rel) || ignore.matcher.ignores(rel)) {
          skip("ignored");
          continue;
        }
        await walk(abs, rel);
        continue;
      }
      if (!entry.isFile()) {
        skip("other");
        continue;
      }
      if (DEFAULT_SKIPPED_FILE_NAMES.includes(entry.name)) {
        skip("lockfile");
        continue;
      }
      if (ignore.matcher.ignores(rel)) {
        skip("ignored");
        continue;
      }
      if (isBinaryPath(rel)) {
        skip("binary");
        continue;
      }
      let stat3;
      try {
        stat3 = await fsp.stat(abs);
      } catch {
        skip("unreadable");
        continue;
      }
      if (stat3.size > maxBytes) {
        skip("too_large");
        continue;
      }
      let buffer;
      try {
        buffer = await fsp.readFile(abs);
      } catch {
        skip("unreadable");
        continue;
      }
      if (looksBinary(buffer)) {
        skip("binary");
        continue;
      }
      let text = buffer.toString("utf8");
      if (text.charCodeAt(0) === 65279) text = text.slice(1);
      const result = scanText(text, { ...scanOptions, maxBytes });
      files.push({
        path: rel,
        bytes: buffer.length,
        findings: result.findings,
        truncated: result.truncated || void 0
      });
      if (result.truncated) truncatedFiles++;
      for (const finding of result.findings) {
        findings.push({ ...finding, path: rel });
        byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
        if (finding.severity === "error") errors++;
        else warnings++;
      }
    }
  };
  try {
    const stat3 = await fsp.stat(rootAbs);
    if (!stat3.isDirectory()) {
      return {
        root: rootAbs,
        scannedAt: Date.now(),
        filesScanned: 0,
        filesSkipped: 0,
        skippedReasons: { not_a_directory: 1 },
        files: [],
        findings: [],
        totalFindings: 0,
        errors: 0,
        warnings: 0,
        byRule: {},
        truncatedFiles: 0
      };
    }
  } catch {
  }
  await walk(rootAbs, "");
  return {
    root: rootAbs,
    scannedAt: Date.now(),
    filesScanned: files.length,
    filesSkipped,
    skippedReasons,
    files,
    findings,
    totalFindings: findings.length,
    errors,
    warnings,
    byRule,
    truncatedFiles
  };
}

// src/core/git.ts
var execFileAsync = (0, import_node_util.promisify)(import_node_child_process.execFile);
var defaultGitRunner = {
  async run(args) {
    const { stdout, stderr } = await execFileAsync("git", args, {
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true
    });
    return { stdout: String(stdout), stderr: String(stderr) };
  }
};
async function isGitRepository(root, git = defaultGitRunner) {
  try {
    const result = await git.run(["-C", root, "rev-parse", "--is-inside-work-tree"]);
    return result.stdout.trim() === "true";
  } catch {
    return false;
  }
}
async function resolveGitDir(root, git = defaultGitRunner) {
  try {
    const result = await git.run(["-C", root, "rev-parse", "--git-dir"]);
    const dir = result.stdout.trim();
    if (!dir) return null;
    return path2.isAbsolute(dir) ? dir : path2.resolve(root, dir);
  } catch {
    return null;
  }
}
async function collectStagedFiles(root, git = defaultGitRunner) {
  if (!await isGitRepository(root, git)) return [];
  let listed = "";
  try {
    const result = await git.run(["-C", root, "diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"]);
    listed = result.stdout;
  } catch {
    return [];
  }
  const paths = listed.split("\0").filter(Boolean);
  const files = [];
  for (const relPath of paths) {
    try {
      const shown = await git.run(["-C", root, "show", `:${relPath}`]);
      files.push({ path: relPath, content: shown.stdout });
    } catch {
    }
  }
  return files;
}
async function scanStagedChanges(root, options = {}) {
  const rootAbs = path2.resolve(root);
  const git = options.git ?? defaultGitRunner;
  const base = {
    root: rootAbs,
    isGitRepo: false,
    scannedAt: Date.now(),
    filesScanned: 0,
    files: [],
    findings: [],
    totalFindings: 0,
    errors: 0,
    warnings: 0,
    byRule: {}
  };
  if (!await isGitRepository(rootAbs, git)) return base;
  const ignore = await readSecretGuardIgnore(rootAbs);
  const disabledRuleIds = [.../* @__PURE__ */ new Set([...options.disabledRuleIds ?? [], ...ignore.disabledRuleIds])];
  const maxBytes = options.maxFileBytes ?? options.maxBytes ?? DEFAULT_MAX_FILE_BYTES;
  const staged = await collectStagedFiles(rootAbs, git);
  const files = [];
  const findings = [];
  const byRule = {};
  let errors = 0;
  let warnings = 0;
  for (const file of staged.sort((a, b) => a.path.localeCompare(b.path))) {
    if (ignore.matcher.ignores(file.path) || ignore.matcher.ignoresDirectory(file.path)) continue;
    if (isBinaryPath(file.path)) continue;
    if (file.content.slice(0, 8e3).includes("\0")) continue;
    let text = file.content;
    if (text.charCodeAt(0) === 65279) text = text.slice(1);
    const result = scanText(text, { ...options, disabledRuleIds, maxBytes });
    files.push({
      path: file.path,
      bytes: Buffer.byteLength(text, "utf8"),
      findings: result.findings,
      truncated: result.truncated || void 0
    });
    for (const finding of result.findings) {
      findings.push({ ...finding, path: file.path });
      byRule[finding.ruleId] = (byRule[finding.ruleId] ?? 0) + 1;
      if (finding.severity === "error") errors++;
      else warnings++;
    }
  }
  return {
    root: rootAbs,
    isGitRepo: true,
    scannedAt: Date.now(),
    filesScanned: files.length,
    files,
    findings,
    totalFindings: findings.length,
    errors,
    warnings,
    byRule
  };
}
function buildPreCommitHookScript(cliPath) {
  const posixCliPath = cliPath.split(path2.sep).join("/");
  return [
    "#!/usr/bin/env node",
    `// ${HOOK_MARKER} \u2014 installed by the SecretGuard VS Code extension.`,
    "// Scans staged Git changes for API keys, tokens and secrets and blocks the commit if any are found.",
    "// Remove it with the command: SecretGuard: Remove Pre-commit Guard (Pro)",
    'const { spawnSync } = require("node:child_process");',
    `const cli = ${JSON.stringify(posixCliPath)};`,
    'const result = spawnSync(process.execPath, [cli, "--staged", "--root", process.cwd()], { stdio: "inherit" });',
    "if (result.error) {",
    '  console.error("SecretGuard pre-commit guard could not run:", result.error.message);',
    "  process.exit(1);",
    "}",
    'process.exit(typeof result.status === "number" ? result.status : 1);',
    ""
  ].join("\n");
}
async function installPreCommitHook(root, cliPath, options = {}) {
  const rootAbs = path2.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return { status: "no-git", hookPath: "" };
  const hooksDir = path2.join(gitDir, "hooks");
  const hookPath = path2.join(hooksDir, HOOK_FILE_NAME);
  await fsp2.mkdir(hooksDir, { recursive: true });
  let existing = null;
  try {
    existing = await fsp2.readFile(hookPath, "utf8");
  } catch {
    existing = null;
  }
  if (existing !== null) {
    if (existing.includes(HOOK_MARKER)) return { status: "already-installed", hookPath };
    if (!options.force) return { status: "existing-hook", hookPath };
  }
  let backupPath;
  if (existing !== null) {
    const stamp = new Date(options.now ?? Date.now()).toISOString().replace(/[:.]/g, "-");
    backupPath = `${hookPath}.secretguard-backup-${stamp}`;
    await fsp2.writeFile(backupPath, existing, "utf8");
    await fsp2.chmod(backupPath, 493);
  }
  await fsp2.writeFile(hookPath, buildPreCommitHookScript(cliPath), "utf8");
  await fsp2.chmod(hookPath, 493);
  return backupPath ? { status: "installed", hookPath, backupPath } : { status: "installed", hookPath };
}
async function removePreCommitHook(root, options = {}) {
  const rootAbs = path2.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return { status: "no-git", hookPath: "" };
  const hookPath = path2.join(gitDir, "hooks", HOOK_FILE_NAME);
  let existing;
  try {
    existing = await fsp2.readFile(hookPath, "utf8");
  } catch {
    return { status: "not-installed", hookPath };
  }
  if (!existing.includes(HOOK_MARKER)) return { status: "foreign-hook", hookPath };
  await fsp2.unlink(hookPath);
  return { status: "removed", hookPath };
}
async function isPreCommitHookInstalled(root, options = {}) {
  const rootAbs = path2.resolve(root);
  const gitDir = await resolveGitDir(rootAbs, options.git);
  if (!gitDir) return false;
  try {
    const content = await fsp2.readFile(path2.join(gitDir, "hooks", HOOK_FILE_NAME), "utf8");
    return content.includes(HOOK_MARKER);
  } catch {
    return false;
  }
}

// src/core/license.ts
var LICENSE_MESSAGES = {
  none: "Pro is active.",
  missing_key: "Enter your Gumroad license key to activate SecretGuard Pro.",
  invalid_key: "That license key was not recognized for SecretGuard Pro. Check the key on your Gumroad receipt and try again.",
  product_mismatch: "That license key belongs to a different product.",
  refunded: "This purchase was refunded, so Pro is no longer active.",
  disputed: "This purchase is under dispute, so Pro is locked.",
  chargebacked: "This purchase was charged back, so Pro is locked.",
  subscription_ended: "This membership has ended, so Pro is locked.",
  subscription_failed: "This membership could not be renewed, so Pro is locked.",
  subscription_cancelled: "This membership has been cancelled, so Pro is locked.",
  network_error: "Could not reach Gumroad to verify the license. Check your connection and try again.",
  server_error: "Gumroad could not verify the license right now. Try again in a moment.",
  invalid_response: "Gumroad returned an unexpected response. Try again in a moment.",
  offline_grace_expired: "Gumroad could not be reached for more than 7 days. Connect to the internet and verify again."
};
function createEmptyLicenseState() {
  return {
    key: "",
    status: "free",
    lastVerifiedAt: 0,
    lastAttemptAt: 0,
    email: "",
    purchaseId: "",
    productName: "",
    reason: "missing_key",
    message: LICENSE_MESSAGES.missing_key,
    offline: false
  };
}
function normalizeLicenseKey(key) {
  return String(key ?? "").trim().toUpperCase();
}
function buildLicenseVerifyBody(key, productId) {
  return [
    `product_id=${encodeURIComponent(productId)}`,
    `license_key=${encodeURIComponent(normalizeLicenseKey(key))}`,
    "increment_uses_count=false"
  ].join("&");
}
function parseTime(value) {
  if (value === null || value === void 0 || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return value < 1e12 ? value * 1e3 : value;
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}
function toResult(outcome, reason, now, httpStatus, extra = {}) {
  return {
    outcome,
    reason,
    checkedAt: now,
    email: "",
    purchaseId: "",
    productName: "",
    message: LICENSE_MESSAGES[reason],
    endsAt: null,
    httpStatus,
    ...extra
  };
}
function evaluateGumroadResponse(data, httpStatus, now, expectedProductId = GUMROAD_PRODUCT_ID) {
  if (httpStatus === 0) {
    return toResult("network_error", "network_error", now, 0);
  }
  if (httpStatus >= 500 || httpStatus === 429) {
    const extra = {};
    if (data && typeof data === "object") {
      const message = data.message;
      if (typeof message === "string" && message.trim()) extra.message = message.trim();
    }
    return toResult("server_error", "server_error", now, httpStatus, extra);
  }
  if (httpStatus === 404) {
    const message = data && typeof data === "object" && typeof data.message === "string" ? String(data.message) : "";
    return toResult("invalid_key", "invalid_key", now, httpStatus, message ? { message } : {});
  }
  if (httpStatus >= 400) {
    return toResult("invalid_key", "invalid_key", now, httpStatus);
  }
  if (!data || typeof data !== "object") {
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const payload = data;
  if (payload.success !== true) {
    if (typeof payload.message === "string" && payload.message.trim().toLowerCase().includes("does not exist")) {
      return toResult("invalid_key", "invalid_key", now, httpStatus);
    }
    if (payload.message !== void 0) {
      return toResult("invalid_key", "invalid_key", now, httpStatus, {
        message: String(payload.message)
      });
    }
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const purchase = payload.purchase;
  if (!purchase || typeof purchase !== "object") {
    return toResult("invalid_response", "invalid_response", now, httpStatus);
  }
  const purchaseProductId = typeof purchase.product_id === "string" ? purchase.product_id.trim() : "";
  if (expectedProductId && purchaseProductId && purchaseProductId !== expectedProductId) {
    return toResult("invalid_key", "product_mismatch", now, httpStatus);
  }
  const baseExtra = {
    email: typeof purchase.email === "string" ? purchase.email.trim() : "",
    purchaseId: purchase.id !== void 0 && purchase.id !== null ? String(purchase.id) : "",
    productName: typeof purchase.product_name === "string" ? purchase.product_name.trim() : ""
  };
  if (purchase.refunded === true || purchase.refunded && typeof purchase.refunded === "string" && purchase.refunded !== "false") {
    return toResult("revoked", "refunded", now, httpStatus, baseExtra);
  }
  if (purchase.disputed === true) {
    return toResult("revoked", "disputed", now, httpStatus, baseExtra);
  }
  if (purchase.chargebacked === true) {
    return toResult("revoked", "chargebacked", now, httpStatus, baseExtra);
  }
  const endedAt = parseTime(purchase.subscription_ended_at);
  if (endedAt !== null && endedAt <= now) {
    return toResult("revoked", "subscription_ended", now, httpStatus, baseExtra);
  }
  const failedAt = parseTime(purchase.subscription_failed_at);
  if (failedAt !== null && failedAt <= now) {
    return toResult("revoked", "subscription_failed", now, httpStatus, baseExtra);
  }
  const cancelledAt = parseTime(purchase.subscription_cancelled_at);
  if (cancelledAt !== null && cancelledAt <= now) {
    return toResult("revoked", "subscription_cancelled", now, httpStatus, baseExtra);
  }
  const futureEnd = [endedAt, cancelledAt].filter((value) => value !== null && value > now).sort((a, b) => a - b)[0] ?? null;
  return toResult("active", "none", now, httpStatus, {
    ...baseExtra,
    endsAt: futureEnd
  });
}
async function verifyGumroadLicense(key, fetcher, now, options = {}) {
  const normalizedKey = normalizeLicenseKey(key);
  if (!normalizedKey) {
    return toResult("missing_key", "missing_key", now, 0);
  }
  const productId = options.productId ?? GUMROAD_PRODUCT_ID;
  const verifyUrl = options.verifyUrl ?? GUMROAD_VERIFY_URL;
  const request2 = {
    url: verifyUrl,
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: buildLicenseVerifyBody(normalizedKey, productId)
  };
  let response;
  try {
    response = await fetcher(request2);
  } catch {
    return toResult("network_error", "network_error", now, 0);
  }
  if (!response || typeof response.status !== "number" || response.status === 0) {
    return toResult("network_error", "network_error", now, 0);
  }
  let data = response.json;
  if (data === void 0 && typeof response.text === "string" && response.text.trim()) {
    try {
      data = JSON.parse(response.text);
    } catch {
      data = void 0;
    }
  }
  if (response.status >= 500 || response.status === 429) {
    return evaluateGumroadResponse(data, response.status, now, productId);
  }
  if (response.status === 200 && data === void 0) {
    return toResult("invalid_response", "invalid_response", now, response.status);
  }
  return evaluateGumroadResponse(data, response.status, now, productId);
}
function applyLicenseVerification(previous, key, result, now) {
  const prev = previous ?? createEmptyLicenseState();
  const normalizedKey = normalizeLicenseKey(key);
  if (!normalizedKey) {
    return {
      ...createEmptyLicenseState(),
      lastAttemptAt: now
    };
  }
  if (result.outcome === "active") {
    return {
      key: normalizedKey,
      status: "active",
      lastVerifiedAt: result.checkedAt || now,
      lastAttemptAt: now,
      email: result.email || prev.email || "",
      purchaseId: result.purchaseId || prev.purchaseId || "",
      productName: result.productName || prev.productName || "",
      reason: "none",
      message: LICENSE_MESSAGES.none,
      offline: false
    };
  }
  const sameKey = prev.key === normalizedKey;
  if (result.outcome === "network_error" || result.outcome === "server_error") {
    const withinGrace = sameKey && prev.status === "active" && prev.lastVerifiedAt > 0 && now - prev.lastVerifiedAt <= OFFLINE_GRACE_MS;
    if (withinGrace) {
      return {
        ...prev,
        key: normalizedKey,
        status: "active",
        lastAttemptAt: now,
        offline: true,
        reason: result.reason,
        message: result.outcome === "network_error" ? "Could not reach Gumroad. Pro stays active during the 7-day offline grace period." : "Gumroad could not verify the license right now. Pro stays active during the 7-day offline grace period."
      };
    }
    const expiredGrace = sameKey && prev.status === "active" && prev.lastVerifiedAt > 0 && now - prev.lastVerifiedAt > OFFLINE_GRACE_MS;
    return {
      key: normalizedKey,
      status: "free",
      lastVerifiedAt: sameKey ? prev.lastVerifiedAt : 0,
      lastAttemptAt: now,
      email: "",
      purchaseId: "",
      productName: "",
      offline: false,
      reason: expiredGrace ? "offline_grace_expired" : result.reason,
      message: expiredGrace ? LICENSE_MESSAGES.offline_grace_expired : result.message
    };
  }
  return {
    key: normalizedKey,
    status: "free",
    lastVerifiedAt: sameKey ? prev.lastVerifiedAt : 0,
    lastAttemptAt: now,
    email: "",
    purchaseId: "",
    productName: "",
    offline: false,
    reason: result.reason,
    message: result.message
  };
}
function isLicenseActive(state, now) {
  if (!state || state.status !== "active") return false;
  if (!state.lastVerifiedAt || state.lastVerifiedAt <= 0) return false;
  return now - state.lastVerifiedAt <= OFFLINE_GRACE_MS;
}
function licenseGraceUntil(state) {
  if (!state.lastVerifiedAt) return 0;
  return state.lastVerifiedAt + OFFLINE_GRACE_MS;
}
function shouldReverify(state, now, intervalMs = REVERIFY_INTERVAL_MS) {
  if (!state) return false;
  if (!normalizeLicenseKey(state.key)) return false;
  if (!state.lastAttemptAt) return true;
  return now - state.lastAttemptAt >= intervalMs;
}
function describeLicenseState(state, now) {
  if (!state || !normalizeLicenseKey(state.key)) {
    return "Free \u2014 no license key saved.";
  }
  if (isLicenseActive(state, now)) {
    const who = state.email ? ` (${state.email})` : "";
    if (state.offline) {
      const until = new Date(licenseGraceUntil(state)).toISOString().slice(0, 10);
      return `Pro active \u2014 offline grace until ${until}. Reconnect to verify.`;
    }
    return `Pro active${who}. Lifetime license.`;
  }
  if (state.status === "active") {
    return `Free \u2014 offline grace expired. ${LICENSE_MESSAGES.offline_grace_expired}`;
  }
  return `Free \u2014 ${state.message || LICENSE_MESSAGES[state.reason] || LICENSE_MESSAGES.invalid_key}`;
}

// src/core/redactor.ts
var REDACTED_TOKEN = "[REDACTED]";
var GENERIC_IDENTIFIERS = /* @__PURE__ */ new Set([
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
function toEnvName(identifier) {
  let name = identifier.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  if (!name) return "SECRET_KEY";
  if (/^[0-9]/.test(name)) name = `SECRET_${name}`;
  return name;
}
function suggestEnvName(text, finding) {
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
function envReplacementSpan(text, finding) {
  const before = text[finding.start - 1];
  const after = text[finding.end];
  if ((before === '"' || before === "'" || before === "`") && before === after) {
    return { start: finding.start - 1, end: finding.end + 1 };
  }
  return { start: finding.start, end: finding.end };
}

// src/core/report.ts
function escapeCell(value) {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}
function escapeInlineCode(value) {
  return value.replace(/`/g, "'");
}
function ruleLabel(ruleId, ruleName) {
  return `${ruleName} (\`${ruleId}\`)`;
}
var RECOMMENDATIONS = [
  "Rotate every credential that was committed, pushed or shared \u2014 assume any exposed key is compromised.",
  "Replace hard-coded values with environment variables (`process.env.*`) or a secret manager, and add the file to `.gitignore`.",
  'Install the pre-commit guard ("SecretGuard: Install Pre-commit Guard") so secrets are blocked before they reach Git history.',
  "Add generated or third-party paths to `.secretguardignore`, or disable a noisy rule with a `rule:<rule-id>` line.",
  "Review warnings manually: high-entropy and generic-assignment findings can occasionally be false positives."
];
function buildMarkdownReport(result, meta) {
  const lines = [];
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
    const severityByRule = /* @__PURE__ */ new Map();
    for (const finding of result.findings) severityByRule.set(finding.ruleId, finding.severity);
    for (const [ruleId, count] of rows) {
      const finding = result.findings.find((f) => f.ruleId === ruleId);
      lines.push(`| ${escapeCell(ruleLabel(ruleId, finding?.ruleName ?? ruleId))} | ${severityByRule.get(ruleId) ?? "warning"} | ${count} |`);
    }
    lines.push("");
    lines.push("## Findings");
    lines.push("");
    const byFile = /* @__PURE__ */ new Map();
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
function buildJsonReport(result, meta) {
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
function timestampForFile(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

// src/extension.ts
var runtime = null;
var httpsFetcher = (request2) => new Promise((resolve3, reject) => {
  let settled = false;
  try {
    const url = new URL(request2.url);
    const req = https.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || 443,
        path: `${url.pathname}${url.search}`,
        method: request2.method,
        headers: {
          ...request2.headers,
          "Content-Length": Buffer.byteLength(request2.body),
          Accept: "application/json",
          "User-Agent": `SecretGuard/${PRODUCT_VERSION} (VS Code extension)`
        }
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          if (settled) return;
          settled = true;
          let json;
          try {
            json = JSON.parse(body);
          } catch {
            json = void 0;
          }
          resolve3({ status: res.statusCode ?? 0, text: body, json });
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
    req.write(request2.body);
    req.end();
  } catch (error) {
    if (!settled) {
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
});
function getConfig() {
  return vscode.workspace.getConfiguration("secretguard");
}
function readSettings() {
  const cfg = getConfig();
  const enabled = cfg.get("enabled", true) !== false;
  const entropyDetection = cfg.get("entropyDetection", true) !== false;
  const rawThreshold = Number(cfg.get("entropyThreshold", 3.6));
  const entropyThreshold = Number.isFinite(rawThreshold) ? Math.min(6, Math.max(2, rawThreshold)) : 3.6;
  const rawMax = Number(cfg.get("maxFileSizeKB", 512));
  const maxFileSizeKB = Number.isFinite(rawMax) ? Math.min(5120, Math.max(16, rawMax)) : 512;
  return { enabled, entropyDetection, entropyThreshold, maxFileSizeKB };
}
function readCustomRules() {
  return parseCustomRules(getConfig().get("customRules", []));
}
async function writeCustomRules(rules) {
  const target = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0 ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
  await getConfig().update("customRules", rules, target);
}
var ignoreCache = /* @__PURE__ */ new Map();
async function loadIgnoreForRoot(root) {
  const ignorePath = path3.join(root, IGNORE_FILE_NAME);
  try {
    const stat3 = await fsp3.stat(ignorePath);
    const cached = ignoreCache.get(root);
    if (cached && cached.mtimeMs === stat3.mtimeMs) return cached.parsed;
    const content = await fsp3.readFile(ignorePath, "utf8");
    const parsed = parseSecretGuardIgnore(content);
    ignoreCache.set(root, { mtimeMs: stat3.mtimeMs, parsed });
    return parsed;
  } catch {
    ignoreCache.delete(root);
    return EMPTY_IGNORE_RULES;
  }
}
function isProNow() {
  return runtime ? isLicenseActive(runtime.licenseState, Date.now()) : false;
}
function refreshStatusBar() {
  if (!runtime) return;
  const pro = isProNow();
  const count = runtime.activeCount;
  runtime.statusBar.text = `$(shield) SecretGuard${pro ? " Pro" : ""}${count > 0 ? `: ${count}` : ""}`;
  runtime.statusBar.tooltip = `${PRODUCT_NAME} ${PRODUCT_VERSION} \u2014 ${describeLicenseState(runtime.licenseState, Date.now())}
${count > 0 ? `${count} potential secret${count === 1 ? "" : "s"} in the active file. ` : ""}Click for the SecretGuard menu.`;
  runtime.statusBar.command = "secretguard.showMenu";
  runtime.statusBar.show();
}
function logLine(line) {
  runtime?.output.appendLine(line);
}
async function runVerification(key, now = Date.now()) {
  if (!runtime) throw new Error("SecretGuard is not activated");
  const result = await verifyGumroadLicense(key, httpsFetcher, now);
  const next = applyLicenseVerification(runtime.licenseState, key, result, now);
  runtime.licenseState = next;
  await runtime.context.globalState.update(STATE_LICENSE, next);
  refreshStatusBar();
  return next;
}
async function maybeReverifyInBackground(now) {
  if (!runtime) return;
  const state = runtime.licenseState;
  if (!shouldReverify(state, now)) return;
  try {
    await runVerification(state.key, now);
  } catch {
  }
}
async function activateLicenseCommand() {
  if (!runtime) return;
  const input = await vscode.window.showInputBox({
    title: "SecretGuard Pro \u2014 Activate License",
    prompt: `Paste the Gumroad license key from your ${PRODUCT_NAME} Pro receipt (${GUMROAD_PRODUCT_URL}).`,
    placeHolder: "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
    ignoreFocusOut: true,
    password: true,
    validateInput: (value) => value && value.trim().length < 8 ? "That looks too short for a Gumroad license key." : void 0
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
      "Get Pro \u2014 $19",
      "Try Another Key"
    );
    if (choice === "Get Pro \u2014 $19") {
      await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
    } else if (choice === "Try Another Key") {
      await vscode.commands.executeCommand("secretguard.activateLicense");
    }
  }
}
async function verifyLicenseCommand() {
  if (!runtime) return;
  if (!runtime.licenseState.key) {
    await vscode.commands.executeCommand("secretguard.activateLicense");
    return;
  }
  const next = await runVerification(runtime.licenseState.key);
  const now = Date.now();
  if (isLicenseActive(next, now)) {
    void vscode.window.showInformationMessage(
      next.offline ? "Gumroad is unreachable right now \u2014 Pro stays active during the 7-day offline grace period." : `License verified. ${describeLicenseState(next, now)}`
    );
  } else {
    void vscode.window.showWarningMessage(`${PRODUCT_NAME} Pro is not active: ${next.message}`);
  }
}
async function removeLicenseCommand() {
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
async function promptUpgrade(reasonText) {
  const choice = await vscode.window.showWarningMessage(
    reasonText ?? `${PRODUCT_NAME} Pro ($19 one-time lifetime license) unlocks workspace-wide scan, Git staged scan, the pre-commit guard, .secretguardignore, custom regex rules and security audit reports.`,
    "Get Pro \u2014 $19",
    "Enter License Key"
  );
  if (choice === "Get Pro \u2014 $19") {
    await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
  } else if (choice === "Enter License Key") {
    await vscode.commands.executeCommand("secretguard.activateLicense");
  }
}
async function openUpgradeCommand() {
  await vscode.env.openExternal(vscode.Uri.parse(GUMROAD_PRODUCT_URL));
}
function ensurePro(featureLabel) {
  if (isProNow()) return true;
  void promptUpgrade(`${featureLabel} is a ${PRODUCT_NAME} Pro feature ($19 one-time lifetime license).`);
  return false;
}
function isScannableUri(uri) {
  return uri.scheme === "file" || uri.scheme === "untitled";
}
function documentDisplayName(document) {
  return path3.basename(document.uri.fsPath || document.uri.path || "untitled");
}
function clearDocumentState(uri) {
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
function toDiagnostics(document, findings) {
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
async function scanDocument(document) {
  if (!runtime) return void 0;
  if (!isScannableUri(document.uri)) return void 0;
  const key = document.uri.toString();
  const settings = readSettings();
  if (!settings.enabled) {
    runtime.diagnostics.delete(document.uri);
    runtime.findingsByUri.set(key, []);
    return void 0;
  }
  const text = document.getText();
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  const root = folder ? folder.uri.fsPath : void 0;
  let ignore = EMPTY_IGNORE_RULES;
  if (root && document.uri.scheme === "file") {
    ignore = await loadIgnoreForRoot(root);
    const rel = path3.relative(root, document.uri.fsPath).split(path3.sep).join("/");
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
function scheduleScan(document) {
  if (!runtime) return;
  const key = document.uri.toString();
  const existing = runtime.scanTimers.get(key);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    if (!runtime) return;
    runtime.scanTimers.delete(key);
    void scanDocument(document);
  }, SCAN_DEBOUNCE_MS);
  const maybeUnref = timer;
  if (typeof maybeUnref.unref === "function") maybeUnref.unref();
  runtime.scanTimers.set(key, timer);
}
async function scanCurrentFileCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("SecretGuard: open a file in the editor first.");
    return void 0;
  }
  const document = editor.document;
  const result = await scanDocument(document);
  if (!result) return void 0;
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
async function scanOpenTabsCommand() {
  const docs = (vscode.workspace.textDocuments ?? []).filter((doc) => isScannableUri(doc.uri));
  const files = [];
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
      `SecretGuard: scanned ${docs.length} open tab${docs.length === 1 ? "" : "s"} \u2014 no secrets found.`
    );
  } else {
    const affected = files.filter((file) => file.findings > 0);
    void vscode.window.showWarningMessage(
      `SecretGuard: ${total} potential secret${total === 1 ? "" : "s"} found in ${affected.length} of ${docs.length} open tab${docs.length === 1 ? "" : "s"} (${affected.map((file) => `${file.name} (${file.findings})`).join(", ")}).`
    );
  }
  return { tabs: docs.length, findings: total, files };
}
async function fixAllInFileCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage("SecretGuard: open a file in the editor first.");
    return void 0;
  }
  const document = editor.document;
  const result = await scanDocument(document);
  if (!result) return void 0;
  if (result.findings.length === 0) {
    void vscode.window.showInformationMessage("SecretGuard: no secrets to fix in the active file.");
    return { fixed: 0 };
  }
  const pick = await vscode.window.showQuickPick(
    [
      { label: "Replace all with [REDACTED]", description: "Permanently remove the secret values from this file", id: "redacted" },
      { label: "Replace all with process.env references", description: "Use process.env.SECRET_NAME placeholders", id: "env" }
    ],
    { title: "SecretGuard \u2014 Fix All Issues", placeHolder: `${result.findings.length} secret${result.findings.length === 1 ? "" : "s"} in this file` }
  );
  if (!pick) return void 0;
  const text = document.getText();
  const edit = new vscode.WorkspaceEdit();
  for (const finding of [...result.findings].sort((a, b) => b.start - a.start)) {
    let range = new vscode.Range(document.positionAt(finding.start), document.positionAt(finding.end));
    let replacement;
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
    return void 0;
  }
  void vscode.window.showInformationMessage(
    `SecretGuard: replaced ${result.findings.length} secret${result.findings.length === 1 ? "" : "s"} in ${documentDisplayName(document)}.`
  );
  await scanDocument(document);
  return { fixed: result.findings.length };
}
function quickFixActionsFor(document, finding) {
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
function requireWorkspaceRoot() {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showWarningMessage("SecretGuard: open a workspace folder first.");
    return void 0;
  }
  return folders[0].uri.fsPath;
}
function scanOptionsFromSettings() {
  const settings = readSettings();
  return {
    customRules: readCustomRules(),
    enableEntropy: settings.entropyDetection,
    entropyThreshold: settings.entropyThreshold,
    maxBytes: settings.maxFileSizeKB * 1024
  };
}
function paintWorkspaceDiagnostics(result) {
  if (!runtime) return;
  runtime.diagnostics.clear();
  for (const file of result.files) {
    if (file.findings.length === 0) continue;
    const uri = vscode.Uri.file(path3.join(result.root, ...file.path.split("/")));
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
async function scanWorkspaceCommand() {
  if (!ensurePro("Workspace-wide scan")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
  const result = await scanWorkspace(root, scanOptionsFromSettings());
  paintWorkspaceDiagnostics(result);
  for (const finding of result.findings) {
    logLine(`${finding.path}:${finding.line}:${finding.column} [${finding.severity}] ${finding.ruleName} (${finding.ruleId}) ${finding.preview}`);
  }
  if (result.totalFindings === 0) {
    void vscode.window.showInformationMessage(
      `SecretGuard: workspace scan complete \u2014 no secrets found in ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"}.`
    );
  } else {
    const filesWithFindings = result.files.filter((file) => file.findings.length > 0).length;
    void vscode.window.showWarningMessage(
      `SecretGuard: workspace scan found ${result.totalFindings} potential secret${result.totalFindings === 1 ? "" : "s"} in ${filesWithFindings} of ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"} scanned. See the Problems panel or export an audit report.`
    );
  }
  return result;
}
async function scanStagedCommand() {
  if (!ensurePro("Git staged-changes scan")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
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
      `SecretGuard: staged scan passed \u2014 ${result.filesScanned} staged file${result.filesScanned === 1 ? "" : "s"}, no secrets detected.`
    );
  } else {
    const hookInstalled = await isPreCommitHookInstalled(root);
    const items = hookInstalled ? [] : ["Install Pre-commit Guard"];
    const choice = await vscode.window.showWarningMessage(
      `SecretGuard: ${result.totalFindings} potential secret${result.totalFindings === 1 ? "" : "s"} found in staged changes (${result.findings.slice(0, 3).map((finding) => `${finding.path}:${finding.line}`).join(", ")}${result.findings.length > 3 ? ", \u2026" : ""}). Fix before committing.`,
      ...items
    );
    if (choice === "Install Pre-commit Guard") {
      await vscode.commands.executeCommand("secretguard.installGitHook");
    }
  }
  return result;
}
async function installGitHookCommand() {
  if (!ensurePro("Pre-commit secret guard")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
  if (!await isGitRepository(root)) {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
    return { status: "no-git", hookPath: "" };
  }
  const cliPath = path3.join(runtime?.context.extensionPath ?? "", ...CLI_BUNDLE_RELATIVE_PATH.split("/"));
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
      `SecretGuard: pre-commit guard installed (${result.hookPath}). Commits containing secrets will be blocked.${result.backupPath ? ` The previous hook was backed up to ${result.backupPath}.` : ""}`
    );
  } else if (result.status === "already-installed") {
    void vscode.window.showInformationMessage("SecretGuard: the pre-commit guard is already installed.");
  } else if (result.status === "no-git") {
    void vscode.window.showWarningMessage("SecretGuard: this workspace is not a Git repository.");
  }
  return result;
}
async function removeGitHookCommand() {
  if (!ensurePro("Pre-commit secret guard")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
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
async function editIgnoreFileCommand() {
  if (!ensurePro(".secretguardignore management")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
  const ignorePath = path3.join(root, IGNORE_FILE_NAME);
  let created = false;
  if (!fs.existsSync(ignorePath)) {
    await fsp3.writeFile(ignorePath, DEFAULT_IGNORE_TEMPLATE, "utf8");
    created = true;
  }
  await vscode.window.showTextDocument(vscode.Uri.file(ignorePath));
  void vscode.window.showInformationMessage(
    created ? `SecretGuard: created ${IGNORE_FILE_NAME}. Add gitignore-style paths or "rule:<rule-id>" lines to tune scanning.` : `SecretGuard: opened ${IGNORE_FILE_NAME}.`
  );
  return ignorePath;
}
async function addCustomRuleFlow(existing) {
  const name = await vscode.window.showInputBox({
    title: "SecretGuard \u2014 Add Custom Rule (1/3)",
    prompt: "Rule name shown in diagnostics and reports (for example: Internal service token)",
    placeHolder: "Internal service token",
    ignoreFocusOut: true,
    validateInput: (value) => value && value.trim() ? void 0 : "Enter a rule name."
  });
  if (!name || !name.trim()) return;
  const pattern = await vscode.window.showInputBox({
    title: "SecretGuard \u2014 Add Custom Rule (2/3)",
    prompt: "Regular expression without slashes (for example: corp_[A-Za-z0-9]{32}). Prefix with (?i) for case-insensitive matching.",
    placeHolder: "corp_[A-Za-z0-9]{32}",
    ignoreFocusOut: true,
    validateInput: (value) => validateCustomPattern(value) ?? void 0
  });
  if (!pattern || !pattern.trim()) return;
  const severityPick = await vscode.window.showQuickPick(
    [
      { label: "Error (red squiggle, blocks the pre-commit guard)", id: "error" },
      { label: "Warning (yellow squiggle)", id: "warning" }
    ],
    { title: "SecretGuard \u2014 Add Custom Rule (3/3)", placeHolder: "Choose the severity" }
  );
  const severity = severityPick?.id === "error" ? "error" : "warning";
  const next = [
    ...existing.filter((rule) => rule.name.toLowerCase() !== name.trim().toLowerCase()),
    { name: name.trim(), pattern: pattern.trim(), severity }
  ];
  await writeCustomRules(next);
  void vscode.window.showInformationMessage(
    `SecretGuard: saved custom rule "${name.trim()}". ${next.length} custom rule${next.length === 1 ? "" : "s"} active.`
  );
}
async function manageCustomRulesCommand() {
  if (!ensurePro("Custom regex rules")) return void 0;
  const current = readCustomRules();
  const pick = await vscode.window.showQuickPick(
    [
      { label: "$(add) Add Custom Rule\u2026", id: "add" },
      { label: "$(list-unordered) List Custom Rules", description: `${current.length} rule${current.length === 1 ? "" : "s"}`, id: "list" },
      { label: "$(trash) Remove Custom Rule\u2026", id: "remove", description: current.length === 0 ? "no rules yet" : void 0 }
    ],
    { title: "SecretGuard \u2014 Custom Regex Rules (Pro)", placeHolder: "Add, list or remove custom secret patterns" }
  );
  if (!pick) return void 0;
  if (pick.id === "add") {
    await addCustomRuleFlow(current);
    return readCustomRules();
  }
  if (pick.id === "list") {
    const summary = current.length === 0 ? "SecretGuard: no custom rules defined yet." : `SecretGuard custom rules (${current.length}): ${current.map((rule) => `${rule.name} [${rule.severity ?? "warning"}]`).join(", ")}`;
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
      { title: "SecretGuard \u2014 Remove Custom Rule", placeHolder: "Choose the custom rule to remove" }
    );
    if (!target) return current;
    const next = current.filter((rule) => rule.name !== target.rule.name);
    await writeCustomRules(next);
    void vscode.window.showInformationMessage(`SecretGuard: removed custom rule "${target.rule.name}".`);
    return next;
  }
  return current;
}
async function exportReportCommand() {
  if (!ensurePro("Security audit report export")) return void 0;
  const root = requireWorkspaceRoot();
  if (!root) return void 0;
  const formatPick = await vscode.window.showQuickPick(
    [
      { label: "Markdown report (.md)", description: "Human-readable security audit report", id: "markdown" },
      { label: "JSON report (.json)", description: "Machine-readable findings for scripts and CI", id: "json" }
    ],
    { title: "SecretGuard \u2014 Export Security Audit Report", placeHolder: "Choose the report format" }
  );
  if (!formatPick) return void 0;
  const result = await scanWorkspace(root, scanOptionsFromSettings());
  const generatedAt = /* @__PURE__ */ new Date();
  const meta = {
    productName: PRODUCT_NAME,
    productVersion: PRODUCT_VERSION,
    generatedAt,
    workspaceName: path3.basename(root)
  };
  const content = formatPick.id === "json" ? buildJsonReport(result, meta) : buildMarkdownReport(result, meta);
  const extension = formatPick.id === "json" ? "json" : "md";
  const outPath = path3.join(root, `${REPORT_FILE_PREFIX}-${timestampForFile(generatedAt)}.${extension}`);
  await fsp3.writeFile(outPath, content, "utf8");
  await vscode.window.showTextDocument(vscode.Uri.file(outPath));
  void vscode.window.showInformationMessage(
    `SecretGuard: security audit report saved to ${path3.basename(outPath)} (${result.totalFindings} finding${result.totalFindings === 1 ? "" : "s"}, ${result.filesScanned} file${result.filesScanned === 1 ? "" : "s"} scanned).`
  );
  return { path: outPath, content, format: formatPick.id, result };
}
async function showMenuCommand() {
  const pro = isProNow();
  const items = [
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
    { label: "$(key) Activate Pro License\u2026", description: pro ? "Pro is active" : "Free tier", command: "secretguard.activateLicense" },
    { label: "$(sync) Verify License Now", command: "secretguard.verifyLicense" },
    { label: "$(rocket) Get Pro \u2014 $19 Lifetime\u2026", command: "secretguard.openUpgrade" }
  ];
  const pick = await vscode.window.showQuickPick(items, {
    title: `SecretGuard ${PRODUCT_VERSION} \u2014 ${pro ? "Pro" : "Free"}`,
    placeHolder: describeLicenseState(runtime?.licenseState, Date.now())
  });
  if (!pick) return;
  await vscode.commands.executeCommand(pick.command);
}
async function activate(context) {
  const savedKey = await context.secrets.get(SECRET_LICENSE_KEY);
  const storedState = context.globalState.get(STATE_LICENSE);
  let licenseState = createEmptyLicenseState();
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
    findingsByUri: /* @__PURE__ */ new Map(),
    scanTimers: /* @__PURE__ */ new Map(),
    activeCount: 0
  };
  const register = (id, handler) => {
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
  const codeActionProvider = vscode.languages.registerCodeActionsProvider(
    [{ scheme: "file" }, { scheme: "untitled" }],
    {
      provideCodeActions(document, range) {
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
  void maybeReverifyInBackground(Date.now());
  const timer = setInterval(() => {
    void maybeReverifyInBackground(Date.now());
  }, 60 * 60 * 1e3);
  if (typeof timer === "object" && typeof timer.unref === "function") {
    timer.unref();
  }
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  return {
    getLicenseState: () => runtime.licenseState,
    isPro: () => isProNow(),
    refreshStatusBar
  };
}
function deactivate() {
  if (runtime) {
    for (const timer of runtime.scanTimers.values()) clearTimeout(timer);
    runtime.scanTimers.clear();
    try {
      runtime.diagnostics.dispose();
    } catch {
    }
    try {
      runtime.statusBar.dispose();
    } catch {
    }
    try {
      runtime.output.dispose();
    } catch {
    }
  }
  ignoreCache.clear();
  runtime = null;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate,
  httpsFetcher
});
