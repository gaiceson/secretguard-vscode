#!/usr/bin/env node
/*
SecretGuard pre-commit CLI — scans staged Git changes for secrets.
Built from src/cli.ts with esbuild. No telemetry. License: MIT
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

// src/cli.ts
var cli_exports = {};
__export(cli_exports, {
  parseCliArgs: () => parseCliArgs,
  runCli: () => runCli
});
module.exports = __toCommonJS(cli_exports);

// src/config.ts
var GUMROAD_PRODUCT_PERMALINK = "secretguard-pro";
var GUMROAD_PRODUCT_URL = `https://gaiceson.gumroad.com/l/${GUMROAD_PRODUCT_PERMALINK}`;
var OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1e3;
var REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1e3;
var IGNORE_FILE_NAME = ".secretguardignore";
var DEFAULT_MAX_FILE_BYTES = 512 * 1024;
var DEFAULT_ENTROPY_THRESHOLD = 3.6;
var DEFAULT_ENTROPY_MIN_LENGTH = 20;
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
function ancestorsOf(path3) {
  const parts = path3.split("/");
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
    const path3 = normalizeRelativePath(relativePath);
    if (!path3) return false;
    const ancestors = ancestorsOf(path3);
    let ignored = false;
    for (const rule of this.rules) {
      const direct = rule.regex.test(path3);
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
    const path3 = normalizeRelativePath(relativePath);
    if (!path3) return false;
    let ignored = false;
    for (const rule of this.rules) {
      if (rule.regex.test(path3)) ignored = !rule.negated;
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
async function readWorkspaceCustomRules(root) {
  try {
    const raw = await fsp2.readFile(path2.join(root, ".vscode", "settings.json"), "utf8");
    const parsed = parseJsonc(raw);
    if (!parsed || typeof parsed !== "object") return [];
    const rules = parsed["secretguard.customRules"];
    return Array.isArray(rules) ? rules : [];
  } catch {
    return [];
  }
}
function parseJsonc(text) {
  let out = "";
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i++;
      continue;
    }
    out += ch;
  }
  const cleaned = out.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(cleaned);
}

// src/cli.ts
var defaultIo = {
  out: (line) => console.log(line),
  err: (line) => console.error(line)
};
function parseCliArgs(argv, cwd = process.cwd()) {
  let root = cwd;
  let quiet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      root = argv[i + 1];
      i++;
    } else if (arg === "--quiet") {
      quiet = true;
    }
  }
  return { root, quiet };
}
async function runCli(argv, io = defaultIo, cwd = process.cwd()) {
  const options = parseCliArgs(argv, cwd);
  let customRules = [];
  try {
    customRules = parseCustomRules(await readWorkspaceCustomRules(options.root));
  } catch {
    customRules = [];
  }
  let result;
  try {
    result = await scanStagedChanges(options.root, { customRules });
  } catch (error) {
    io.err(`SecretGuard: pre-commit scan failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  if (!result.isGitRepo) {
    io.err("SecretGuard: not a Git repository \u2014 skipping the pre-commit secret scan.");
    return 0;
  }
  if (result.totalFindings === 0) {
    if (!options.quiet) {
      io.out(`SecretGuard: pre-commit scan passed (${result.filesScanned} staged file(s), no secrets detected).`);
    }
    return 0;
  }
  io.err(`SecretGuard: commit blocked \u2014 ${result.totalFindings} potential secret(s) found in staged changes.`);
  io.err("");
  for (const finding of result.findings) {
    const level = finding.severity === "error" ? "ERROR" : "WARN ";
    io.err(`  ${finding.path}:${finding.line}:${finding.column}  [${level}] ${finding.ruleName} (${finding.ruleId})  ${finding.preview}`);
  }
  io.err("");
  io.err("Fix: move the value to an environment variable or replace it with [REDACTED], then stage the change again.");
  io.err('Ignore a path or rule: add it to .secretguardignore (for example "rule:generic-password-assignment").');
  io.err("Emergency bypass: git commit --no-verify");
  return 1;
}
if (typeof require === "function" && typeof module !== "undefined" && require.main === module) {
  void runCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  parseCliArgs,
  runCli
});
