/**
 * SecretGuard rule catalog — 45+ detection patterns across AI providers,
 * cloud, version control, payments, messaging/SaaS, auth tokens, private keys,
 * database URIs and generic assignments.
 *
 * Order matters: specific, high-confidence rules come first so that overlapping
 * generic / entropy findings are de-duplicated in favour of the specific rule.
 */

import { isPlaceholderValue, shannonEntropy, UUID_PATTERN } from "./entropy";
import type { SecretRule } from "./types";

/** Heuristic used by the generic (medium-confidence) rules to reject placeholders. */
export function looksLikeRealSecret(secret: string): boolean {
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

const validateAwsSecret = (secret: string): boolean => !isPlaceholderValue(secret) && shannonEntropy(secret) >= 2.8;

const validateJwt = (secret: string): boolean => {
  try {
    const header = Buffer.from(secret.split(".")[0], "base64url").toString("utf8");
    return header.trimStart().startsWith("{");
  } catch {
    return false;
  }
};

const validateUrlPassword = (secret: string): boolean => {
  const value = secret.trim();
  if (!value) return false;
  if (isPlaceholderValue(value)) return false;
  if (/^[<{%$]/.test(value)) return false;
  return true;
};

export const SECRET_RULES: SecretRule[] = [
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
    pattern:
      /(?:aws_secret_access_key|awsSecretAccessKey|AWS_SECRET_ACCESS_KEY|aws_secret_key|secretAccessKey|SecretAccessKey)["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})["']?/,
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

/**
 * Placeholder guard for the high-confidence prefix rules: literal filler values
 * such as `sk-xxxx…` or `…example…` should not be reported as leaked secrets.
 * (Notion tokens literally start with `secret_`, so that rule is exempt.)
 */
for (const rule of SECRET_RULES) {
  if (rule.validate) continue;
  if (rule.id === "notion-token") continue;
  rule.validate = (secret) => !isPlaceholderValue(secret);
}

export const RULE_COUNT = SECRET_RULES.length;

export function ruleById(id: string): SecretRule | undefined {
  return SECRET_RULES.find((rule) => rule.id === id);
}

/**
 * Environment variable name hints used by the "process.env" Quick Fix when the
 * surrounding assignment does not carry a meaningful identifier.
 */
export const RULE_ENV_HINTS: Record<string, string> = {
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
