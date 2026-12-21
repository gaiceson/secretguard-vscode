/**
 * Synthetic test tokens. Every token is assembled at runtime with `.join("")`
 * so no token-shaped literal exists in the repository (keeps GitHub push
 * protection and secret scanners quiet).
 */

const j = (...parts: string[]): string => parts.join("");

const HEX32 = j("0123456789abcdef", "0123456789abcdef");
const HEX40 = j(HEX32, "01234567");
const HEX64 = j(HEX32, HEX32);
const B36 = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

export const TOKENS = {
  anthropic: j("sk", "-", "ant-api03-", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-"),
  openrouter: j("sk", "-", "or-v1-", "0123456789abcdef", "0123456789abcdef", "0123456789abcdef"),
  openai: j("sk", "-", "proj-", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
  googleAi: j("AI", "za", "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q"),
  huggingface: j("hf", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz01234567"),
  replicate: j("r8", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz01234567"),
  groq: j("gsk", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefgh"),
  perplexity: j("pplx", "-", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefgh"),
  awsKeyId: j("AKIA", "Z7Q3LMN4P2R5T8W1"),
  awsSecret: j("aB3dE6fG9hJ2kL5mN8pQ1rS4tU7vW0xY3zA6bC9dE2fH5"),
  azureKey: j("AbCdEfGhIjKlMnOpQrStUvWxYz0123456789+/", "AbCdEf"),
  digitalocean: j("dop", "_v1_", HEX64),
  supabase: j("sbp", "_", HEX40),
  githubPat: j("gh", "p_", B36),
  githubOauth: j("gho", "_", B36),
  githubApp: j("ghs", "_", B36),
  githubFineGrained: j("github", "_pat_", "11AbCdEfGhIjKlMnOp_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOp"),
  gitlab: j("glpat", "-", "AbCdEfGhIjKlMnOpQrSt"),
  npm: j("npm", "_", B36),
  pypi: j("pypi", "-", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOpQrSt"),
  rubygems: j("rubygems", "_", HEX40 + "01234567"),
  docker: j("dckr", "_pat_", "AbCdEfGhIjKlMnOpQrStUvWxYz0"),
  stripe: j("sk", "_live_", "AbCdEfGhIjKlMnOpQrStUvWx"),
  square: j("sq0atp", "-", "AbCdEfGhIjKlMnOpQrSt"),
  shopify: j("shpat", "_", HEX32),
  slack: j("xoxb", "-", "1234567890", "-", "AbCdEfGhIjKlMnOpQrStUvWx"),
  slackWebhook: j("https://hooks.slack.com/", "services/T9K4Q2W8L/B7M3X5P1N/", "AbCdEfGhIjKlMnOpQrStUvWx"),
  discordBot: j("MTA", "xAbCdEfGhIjKlMnOpQrSt", ".", "AbCdEf", ".", "AbCdEfGhIjKlMnOpQrStUvWxYz012345"),
  discordWebhook: j("https://discord.com/api/", "webhooks/123456789012345678/", "AbCdEfGhIjKlMnOpQrStUvWxYz012345"),
  telegram: j("1234567890", ":", "AbCdEfGhIjKlMnOpQrStUvWxYz012345678"),
  twilio: j("SK", HEX32),
  sendgrid: j("SG", ".", "AbCdEfGhIjKlMnOpQrStUv", ".", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"),
  mailgun: j("key", "-", HEX32),
  mailchimp: j(HEX32, "-us12"),
  notion: j("secret", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"),
  airtable: j("pat", "AbCdEfGhIjKlMn", ".", HEX64),
  figma: j("figd", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg"),
  linear: j("lin_api", "_", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd"),
  jwt: j(
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
    ".",
    "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IlRlc3QgVXNlciIsImlhdCI6MTUxNjIzOTAyMn0",
    ".",
    "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"
  ),
  privateKey: j("-----BEGIN", " RSA PRIVATE KEY-----\n", "MIIEowIBAAKCAQEA7bq9h1x2y3z4\n", "-----END", " RSA PRIVATE KEY-----"),
  privateKeyHeader: j("-----BEGIN", " OPENSSH PRIVATE KEY-----"),
  bearer: j("AbCdEfGhIjKlMnOpQrStUvWxYz0123"),
  dbPassword: j("S3cr3t", "P4ssw0rd"),
  urlPassword: j("P4ssw0rd", "N0tSafe"),
  clientSecret: j("cs_", "AbCdEfGhIjKlMnOpQrStUvWxYz0123"),
  genericApiKey: j("a8f3k29d", "1m4x7p2q9z"),
  genericPassword: j("Tr0ub4dor", "&3xK9"),
  dotenvValue: j("k9Xp2Lm8", "Qw3Er7Ty5Uz1Vb6Nc4"),
  highEntropy: j("k9Xp2Lm8Qw3Er7Ty", "5Uz1Vb6Nc4Hf0Jd2")
};

export interface RuleSample {
  ruleId: string;
  text: string;
}

/** One positive sample per explicit (non-entropy) rule. */
export const RULE_SAMPLES: RuleSample[] = [
  { ruleId: "anthropic-api-key", text: `const key = "${TOKENS.anthropic}";` },
  { ruleId: "openrouter-api-key", text: `const key = "${TOKENS.openrouter}";` },
  { ruleId: "openai-api-key", text: `const key = "${TOKENS.openai}";` },
  { ruleId: "google-ai-api-key", text: `const key = "${TOKENS.googleAi}";` },
  { ruleId: "huggingface-token", text: `const key = "${TOKENS.huggingface}";` },
  { ruleId: "replicate-token", text: `const key = "${TOKENS.replicate}";` },
  { ruleId: "groq-api-key", text: `const key = "${TOKENS.groq}";` },
  { ruleId: "perplexity-api-key", text: `const key = "${TOKENS.perplexity}";` },
  { ruleId: "aws-access-key-id", text: `AWS_ACCESS_KEY_ID=${TOKENS.awsKeyId}` },
  { ruleId: "aws-secret-access-key", text: `aws_secret_access_key = "${TOKENS.awsSecret}"` },
  { ruleId: "azure-storage-account-key", text: `DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=${TOKENS.azureKey};EndpointSuffix=core.windows.net` },
  { ruleId: "digitalocean-token", text: `token: ${TOKENS.digitalocean}` },
  { ruleId: "supabase-token", text: `supabase token ${TOKENS.supabase}` },
  { ruleId: "github-classic-pat", text: `GITHUB_TOKEN=${TOKENS.githubPat}` },
  { ruleId: "github-oauth-token", text: `token = "${TOKENS.githubOauth}"` },
  { ruleId: "github-app-token", text: `token = "${TOKENS.githubApp}"` },
  { ruleId: "github-fine-grained-pat", text: `token = "${TOKENS.githubFineGrained}"` },
  { ruleId: "gitlab-pat", text: `token = "${TOKENS.gitlab}"` },
  { ruleId: "npm-access-token", text: `//registry.npmjs.org/:_authToken=${TOKENS.npm}` },
  { ruleId: "pypi-token", text: `password = "${TOKENS.pypi}"` },
  { ruleId: "rubygems-token", text: `key = "${TOKENS.rubygems}"` },
  { ruleId: "docker-hub-pat", text: `docker login -p ${TOKENS.docker}` },
  { ruleId: "stripe-secret-key", text: `const stripeKey = "${TOKENS.stripe}";` },
  { ruleId: "square-access-token", text: `const token = "${TOKENS.square}";` },
  { ruleId: "shopify-token", text: `const token = "${TOKENS.shopify}";` },
  { ruleId: "slack-token", text: `const token = "${TOKENS.slack}";` },
  { ruleId: "slack-webhook", text: `const url = "${TOKENS.slackWebhook}";` },
  { ruleId: "discord-bot-token", text: `const token = "${TOKENS.discordBot}";` },
  { ruleId: "discord-webhook", text: `const url = "${TOKENS.discordWebhook}";` },
  { ruleId: "telegram-bot-token", text: `const token = "${TOKENS.telegram}";` },
  { ruleId: "twilio-api-key", text: `const key = "${TOKENS.twilio}";` },
  { ruleId: "sendgrid-api-key", text: `const key = "${TOKENS.sendgrid}";` },
  { ruleId: "mailgun-api-key", text: `const key = "${TOKENS.mailgun}";` },
  { ruleId: "mailchimp-api-key", text: `const key = "${TOKENS.mailchimp}";` },
  { ruleId: "notion-token", text: `const token = "${TOKENS.notion}";` },
  { ruleId: "airtable-token", text: `const token = "${TOKENS.airtable}";` },
  { ruleId: "figma-token", text: `const token = "${TOKENS.figma}";` },
  { ruleId: "linear-api-key", text: `const key = "${TOKENS.linear}";` },
  { ruleId: "jwt", text: `const token = "${TOKENS.jwt}";` },
  { ruleId: "private-key-block", text: TOKENS.privateKey },
  { ruleId: "private-key-header", text: TOKENS.privateKeyHeader },
  { ruleId: "bearer-token", text: `headers = { Authorization: "Bearer ${TOKENS.bearer}" }` },
  { ruleId: "db-connection-string", text: `DATABASE_URL=postgres://appuser:${TOKENS.dbPassword}@db.example.com:5432/app` },
  { ruleId: "url-embedded-password", text: `const url = "https://admin:${TOKENS.urlPassword}@internal.example.com/panel";` },
  { ruleId: "oauth-client-secret", text: `client_secret = "${TOKENS.clientSecret}"` },
  { ruleId: "generic-api-key-assignment", text: `const apiKey = "${TOKENS.genericApiKey}";` },
  { ruleId: "generic-password-assignment", text: `const password = "${TOKENS.genericPassword}";` },
  { ruleId: "dotenv-secret-assignment", text: `INTERNAL_SERVICE_KEY=${TOKENS.dotenvValue}` },
  { ruleId: "high-entropy-string", text: `const signingValue = "${TOKENS.highEntropy}";` }
];

/** Benign snippets that must produce zero findings. */
export const BENIGN_SAMPLES: string[] = [
  "export const hello = (name: string) => `Hello, ${name}!`;",
  "const API_KEY = process.env.OPENAI_API_KEY;",
  'const apiKey = "your_api_key_here";',
  'const token = "{{ user.token }}";',
  'const endpoint = "https://api.example.com/v1/chat/completions";',
  'const message = "Please enter a password that is at least eight characters long.";',
  'const id = "123e4567-e89b-12d3-a456-426614174000";',
  "const placeholder = 'sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxx';",
  "export function add(a: number, b: number): number { return a + b; }"
];
