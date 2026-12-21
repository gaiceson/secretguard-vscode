# VS Code Marketplace publication — SecretGuard

Created 2026-12-21 KST.

| Item | Value |
| --- | --- |
| Marketplace URL | https://marketplace.visualstudio.com/items?itemName=ohtoson.secretguard-pro |
| Extension ID | `ohtoson.secretguard-pro` |
| Display name | SecretGuard — Real-time API Key & Secret Leak Blocker |
| Publisher | **Ohtoson** (`ohtoson`) — already opened for ContextPack (1호기) |
| Publisher account | Microsoft account `gaiceson@gmail.com` (browser session was still signed in) |
| Publisher profile | https://marketplace.visualstudio.com/manage/publishers/ohtoson |
| Published version | **1.0.0** (2026-12-21, Public since 19:58 KST) |
| Pricing label | `Free` (Freemium: Free core + Pro unlock via Gumroad license, `$19` one-time) |
| Categories | Linters, Programming Languages, Other |
| Repository / Homepage / Issues | https://github.com/gaiceson/secretguard-vscode (+ `/issues`) |
| License | MIT |
| VSIX | `secretguard-1.0.0.vsix` (9 files, 55.64 KB; manifest `Id="secretguard-pro"`, `Publisher="ohtoson"`, `Version="1.0.0"`) |

## Naming note — why the extension id is `ohtoson.secretguard-pro`

The first upload attempt with `package.json` `"name": "secretguard"` was rejected by the Marketplace:

> Upload Error: The extension 'secretguard' already exists in the Marketplace. Please use a different 'name' in the package.json file.

The Marketplace name `secretguard` is already used by another publisher (`munnuruakhil.secretguard`, and several similar "SecretGuard" extensions exist under other publishers). Extension names are global on the Marketplace, so the package was renamed to **`secretguard-pro`** (extension id `ohtoson.secretguard-pro`), which was verified free via the gallery extension query API.

Changes made for the rename:
- `package.json`: `"name": "secretguard-pro"`
- `src/config.ts`: `EXTENSION_ID = "ohtoson.secretguard-pro"`
- `tests/manifest.test.ts`, `scripts/smoke-built-extension.cjs`: assertions updated; tests re-run (221/221) and the VSIX re-built and smoke-tested (19/19)
- Gumroad description marketplace link and `docs/RELEASE_NOTES_v1.0.0.md` updated to `itemName=ohtoson.secretguard-pro`
- Gumroad content file replaced with the rebuilt VSIX (old package removed)
- GitHub release `v1.0.0` deleted and re-created on the new commit with the rebuilt `secretguard-1.0.0.vsix` (56,974 bytes)

The VSIX file name stays `secretguard-1.0.0.vsix` (packaged with `vsce package -o secretguard-1.0.0.vsix`), while the manifest inside carries `Id="secretguard-pro"`.

## How it was published

1. Opened https://marketplace.visualstudio.com/manage/publishers/ohtoson — the browser profile was still signed in to the Microsoft account `gaiceson@gmail.com` (no new sign-in needed).
2. **New extension → Visual Studio Code → Upload a package** → selected `secretguard-1.0.0.vsix` → **Upload**.
3. The package (with the marketplace-safe metadata below) was accepted without the "suspicious content" auto-rejection that 1호기 hit, and the row appeared as **Verifying 1.0.0 / Public**.
4. Checked the public listing at https://marketplace.visualstudio.com/items?itemName=ohtoson.secretguard-pro once verification completed (Verifying → validated, public; gallery API confirmed `flags: validated, public`, version 1.0.0).

### Metadata choices carried over from 1호기 lessons
- `description` does not mention "license key" (only "optional Pro adds …").
- 5 neutral keywords (`security, secret scanner, api key, git hook, privacy`) — no provider brand names.
- `homepage` / `repository` / `bugs` point to the public GitHub repository (not the Gumroad checkout; the Pro checkout link lives in the README and the extension's upgrade commands).
- README lists provider families generically (no literal token-prefix examples).

## Existing extension not touched

`ohtoson.contextpack` (1호기, v1.0.3) remains exactly as it was; SecretGuard was uploaded as a separate extension under the same publisher.

## Evidence (in `evidence/`)

- `vscode-marketplace-live-v1.0.0-2026-12-21.png` — public Marketplace listing (v1.0.0)
- `vscode-marketplace-portal-2026-12-21.png` — publisher manage page showing both extensions (ContextPack 1.0.3 untouched + SecretGuard 1.0.0 Public)
- `gumroad-product-page-2026-12-21.png` — Gumroad public page
- `github-release-v1.0.0-2026-12-21.png` — GitHub release v1.0.0
- `test-report-2026-12-21.json` — Vitest JSON report (221/221)
- `smoke-built-extension.json` — VSIX-extracted smoke test report (19/19)
- `gumroad-license-api-check.json` — Gumroad license API probe with dummy key (404 expected)
- `github-release-v1.0.0.json` — GitHub release + asset metadata
