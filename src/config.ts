/**
 * SecretGuard — Real-time API Key & Secret Leak Blocker
 * Central product / licensing / network / scanning configuration.
 */

export const EXTENSION_ID = "ohtoson.secretguard-pro";
export const PRODUCT_NAME = "SecretGuard";
export const PRODUCT_VERSION = "1.0.0";
export const AUTHOR = "Ohtoson";
export const AUTHOR_URL = "https://github.com/gaiceson";

/** Gumroad product (Pro, $19 one-time lifetime license). */
export const GUMROAD_PRODUCT_PERMALINK = "secretguard-pro";
export const GUMROAD_PRODUCT_URL = `https://gaiceson.gumroad.com/l/${GUMROAD_PRODUCT_PERMALINK}`;
/**
 * Filled in after creating the Gumroad product.
 * Kept in one place so license verification, tests and docs use the same value.
 */
export const GUMROAD_PRODUCT_ID = "lBZzue4hhJ1LvcYE6du5rg==";
export const GUMROAD_VERIFY_URL = "https://api.gumroad.com/v2/licenses/verify";
export const PRO_PRICE_LABEL = "$19 one-time lifetime license";

/** 7-day offline grace cache for a previously verified Pro license. */
export const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
/** Re-check a stored license with Gumroad at most once every 24 hours. */
export const REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** License HTTP request timeout. */
export const LICENSE_REQUEST_TIMEOUT_MS = 15000;

/** Storage keys (VS Code SecretStorage / globalState). */
export const SECRET_LICENSE_KEY = "secretguard.licenseKey";
export const STATE_LICENSE = "secretguard.licenseState";

/** Diagnostics / scanning defaults. */
export const DIAGNOSTIC_SOURCE = "SecretGuard";
export const IGNORE_FILE_NAME = ".secretguardignore";
export const DEFAULT_MAX_FILE_BYTES = 512 * 1024;
export const DEFAULT_ENTROPY_THRESHOLD = 3.6;
export const DEFAULT_ENTROPY_MIN_LENGTH = 20;
export const SCAN_DEBOUNCE_MS = 200;

/** Git pre-commit guard. */
export const HOOK_MARKER = "SecretGuard pre-commit guard";
export const HOOK_FILE_NAME = "pre-commit";
export const CLI_BUNDLE_RELATIVE_PATH = "dist/secretguard-cli.js";

/** Workspace-walk defaults. */
export const ALWAYS_SKIPPED_DIRS = [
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

export const DEFAULT_SKIPPED_FILE_NAMES = [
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

export const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".psd",
  ".pdf", ".zip", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar", ".vsix",
  ".exe", ".dll", ".so", ".dylib", ".class", ".jar", ".war", ".o", ".a", ".wasm",
  ".mp3", ".mp4", ".m4a", ".wav", ".ogg", ".flac", ".mov", ".avi", ".mkv", ".webm",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".sqlite", ".db", ".bin", ".dat", ".pyc", ".pyo", ".node"
]);

/** Report export. */
export const REPORT_FILE_PREFIX = "SecretGuard-Report";

/** Default template written when the user creates `.secretguardignore`. */
export const DEFAULT_IGNORE_TEMPLATE = `# SecretGuard ignore file (gitignore-style patterns).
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
