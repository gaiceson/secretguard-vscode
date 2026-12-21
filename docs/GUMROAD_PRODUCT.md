# SecretGuard Pro — Gumroad product (created 2026-12-21 KST)

Created in the Gumroad account `gaiceson@gmail.com`. Existing products (e.g. `contextpack-pro`) were not changed.

| Field | Value |
| --- | --- |
| Product name | SecretGuard Pro — Real-time API Key & Secret Leak Blocker |
| Product type | Digital product (one-time purchase) |
| Price | **$19 one-time lifetime license** |
| Gumroad product id (`product_id`) | `lBZzue4hhJ1LvcYE6du5rg==` |
| Gumroad short id (editor URL) | `ljeonz` — https://gumroad.com/products/ljeonz/edit |
| Permalink | `secretguard-pro` |
| Public page / checkout URL | https://gaiceson.gumroad.com/l/secretguard-pro |
| License keys | **Enabled** — Content → Insert → License key block (unique key per sale) |
| Status | **Published** (2026-12-21 19:44 KST) |
| Cover | `store-assets/secretguard-pro-cover-1280x720.png` uploaded as the product cover |
| Thumbnail | `store-assets/secretguard-pro-thumbnail-600x600.png` uploaded |
| Included files | `store-assets/SecretGuard-Pro-Quickstart.pdf` (7.3 KB, PDF) and `secretguard-1.0.0.vsix` (55.6 KB, VSIX — rebuilt package `secretguard-pro` 1.0.0, replaces the first upload) |
| Evidence screenshot | `evidence/gumroad-product-page-2026-12-21.png` (public page: $19, 2 files PDF + VSIX) |

## Verification wiring in the extension (`src/config.ts`, `src/core/license.ts`)

- Endpoint: `POST https://api.gumroad.com/v2/licenses/verify`
- Body: `product_id=lBZzue4hhJ1LvcYE6du5rg==`, `license_key=<user key>`, `increment_uses_count=false`
- Active: `success=true` and purchase not refunded / disputed / chargebacked and no ended/failed/cancelled subscription in the past.
- Re-checked at most once every 24 h (on startup, hourly timer, and before a verification when due); state is cached in VS Code globalState and the key is stored in SecretStorage.
- **Offline grace:** if Gumroad cannot be reached (network / server error), a previously valid Pro license stays active for up to **7 days** from the last successful verification (`OFFLINE_GRACE_MS`), then locks until the next successful verification. Refund / dispute / chargeback lock immediately.
- Checkout / upgrade buttons open `https://gaiceson.gumroad.com/l/secretguard-pro`.

## Live API check (2026-12-21 19:47 KST)

```
curl -X POST https://api.gumroad.com/v2/licenses/verify \
  -d 'product_id=lBZzue4hhJ1LvcYE6du5rg==' -d 'license_key=00000000-00000000-00000000-00000000' \
  -d 'increment_uses_count=false'
→ HTTP 404 {"success":false,"message":"That license does not exist for the provided product."}
```

Saved: `evidence/gumroad-license-api-check.json`. The public page `https://gaiceson.gumroad.com/l/secretguard-pro` returned HTTP 200 and shows `$19`, the cover, the description, and the included Quick Start PDF + `.vsix`.

## Product description (published)

SecretGuard Pro unlocks the full power of SecretGuard — the VS Code extension that catches API keys, tokens and secrets in real time and stops them before they reach Git.

FREE TIER (included in the extension)
- Real-time diagnostics as you type, paste or save: 45+ secret patterns covering AI providers, cloud access keys, GitHub/GitLab/npm/PyPI tokens, Stripe and Shopify keys, Slack/Discord/Telegram webhooks and bot tokens, JWTs, private key blocks, database URIs with passwords and more — plus Shannon-entropy detection for unknown high-entropy strings.
- One-click Quick Fix: replace a detected secret with [REDACTED] or a process.env.SECRET_KEY reference.
- Scan the current file and all open tabs.

YOUR $19 ONE-TIME LIFETIME LICENSE UNLOCKS
- Workspace-wide scan — scan every file in the workspace (respects .secretguardignore) and list findings in the Problems panel.
- Git staged-changes scan — check exactly what is about to be committed.
- Pre-commit secret guard — one command installs a Git pre-commit hook that blocks commits containing secrets; one command removes it.
- .secretguardignore — gitignore-style ignore patterns plus rule:<id> lines to disable individual rules.
- Custom regex rules — add your own secret patterns (name + regex + severity) to workspace settings.
- Security audit report — export a Markdown or JSON report with summary, per-rule counts and masked findings.

HOW TO ACTIVATE
1. Install SecretGuard from the VS Code Marketplace (marketplace.visualstudio.com/items?itemName=ohtoson.secretguard-pro), or install secretguard-1.0.0.vsix from the GitHub release or the file included with this purchase.
2. Command Palette → "SecretGuard: Activate Pro License…"
3. Paste the license key from this purchase. Pro unlocks immediately.

7-day offline grace: your license is verified with Gumroad at most once every 24 hours and cached for 7 days offline.

No telemetry. Local by default — the only network call is Gumroad license verification. MIT-licensed open source (source and the latest .vsix are included with this purchase): github.com/gaiceson/secretguard-vscode
