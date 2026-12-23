<p align="center"><img src="build-resources/icon.png" width="96" height="96" alt="Vaultkin icon"></p>

<h1 align="center">Vaultkin</h1>

<p align="center"><b>Your passwords and two-step codes, locked on your own device.</b></p>

<p align="center">
  <a href="https://github.com/solvaris-studio/vaultkin/releases"><img src="https://img.shields.io/badge/Download-Windows_%7C_macOS_%7C_Linux-6366F1?style=for-the-badge" alt="Download for Windows, macOS and Linux"></a>
  <a href="https://solvaris-studio.github.io/vaultkin/"><img src="https://img.shields.io/badge/Website-vaultkin-444444?style=for-the-badge" alt="Website"></a>
</p>

<p align="center">
  <a href="https://github.com/solvaris-studio/vaultkin/actions/workflows/ci.yml"><img src="https://github.com/solvaris-studio/vaultkin/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/solvaris-studio/vaultkin/releases"><img src="https://img.shields.io/github/v/release/solvaris-studio/vaultkin?include_prereleases&label=beta" alt="Newest beta"></a>
  <img src="https://img.shields.io/badge/encryption-AES--256--GCM%20%2B%20Argon2id-14B8A6" alt="AES-256-GCM and Argon2id">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="GPL 3.0 license"></a>
</p>

<p align="center"><b>English</b> · <a href="README.he.md">עברית</a></p>

<p align="center"><img src="docs/images/demo.webp" width="800" alt="Copying a password in Vaultkin; the clipboard clears itself"></p>

Vaultkin is a free, open-source password manager and two-step code generator. There is no account and no server of ours: the vault is encrypted on your device, and only your master password opens it. We cannot open it, and we cannot reset the password either.

> **Public beta.** Keep a backup of your vault. The programs are not code-signed yet, so Windows and macOS warn at the first start; see the [code signing policy](docs/CODE_SIGNING_POLICY.md).

## What it does

- **Keeps passwords and two-step codes together**, with secure notes and ready templates for cards, SSH keys, Wi-Fi, passports, licenses and more.
- **Watchtower** finds weak, old and reused passwords and gives the vault a score from 0 to 100.
- **Checks for leaked passwords** with Have I Been Pwned. Only the first five characters of a hash leave the device, never the password.
- **Clears up after you:** a copied password leaves the clipboard after 30 seconds, and the vault locks itself after five minutes without use. Both can be changed.
- **Moves in easily:** imports from Bitwarden, 1Password, LastPass, KeePass and CSV.
- **Syncs only if you want it to**, through your own WebDAV server, encrypted from end to end, and shows both versions side by side when they differ.
- **Backs up to paper:** the encrypted vault as a series of QR codes.
- **Duress password:** a second password that wipes the local vault and shows an empty one.
- **English and Hebrew**, with a full right-to-left layout.

<p align="center">
  <img src="docs/images/vault.webp" width="49%" alt="The vault, with demo entries">
  <img src="docs/images/authenticator.webp" width="49%" alt="Two-step codes">
</p>
<p align="center">
  <img src="docs/images/generator.webp" width="49%" alt="Password generator">
  <img src="docs/images/watchtower.webp" width="49%" alt="Watchtower: the security score of the vault">
</p>

A browser extension that fills passwords on web pages is in development and is not in the releases yet.

## Learn more

- [User guide](docs/USER_GUIDE.md) ([Hebrew](docs/USER_GUIDE.he.md)) and [troubleshooting](docs/TROUBLESHOOTING.md) ([Hebrew](docs/TROUBLESHOOTING.he.md))
- [Privacy](docs/PRIVACY.md): no accounts, no telemetry, and every network request the app makes
- [Security notes](docs/README.security.md), [threat model](docs/THREAT_MODEL.md) and [how to report a problem](docs/SECURITY.md)
- [Changelog](CHANGELOG.md) and [roadmap](docs/ROADMAP.md)

## Security design

| Layer             | Algorithm                                                         | Reference               |
| ----------------- | ----------------------------------------------------------------- | ----------------------- |
| Key derivation    | Argon2id (m=64MiB, t=3, p=1)                                      | RFC 9106                |
| Encryption        | AES-256-GCM                                                       | NIST SP 800-38D         |
| Integrity         | HMAC-SHA256 (Encrypt-then-MAC)                                    | RFC 2104                |
| 2FA               | TOTP (HMAC-SHA1/256/512, 6/8 digits)                              | RFC 6238                |
| Storage           | IndexedDB (browser) / OS keychain (desktop)                       | —                       |
| Clipboard         | Auto-clear after 30s (configurable)                               | —                       |
| Auto-lock         | 5min inactivity (configurable, system-aware)                      | —                       |
| Browser extension | No login cache; encrypted connection to the app, paired both ways | —                       |
| Sync              | E2E encrypted WebDAV                                              | RFC 4918                |
| CSP (Electron)    | `default-src 'self'`, no eval, no iframes                         | —                       |
| Sandbox           | contextIsolation + sandbox + nodeIntegration: false               | Electron Best Practices |

Vaults made by an earlier version with PBKDF2-SHA256 still open: the vault header says how its key was made.

## Build from source

React, TypeScript, Vite and Electron. You need Node.js and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm dev              # web version at http://localhost:5173
pnpm electron:dev     # desktop app
```

<details>
<summary><b>Packages, tests and project layout</b></summary>

```bash
pnpm run build                    # PWA bundle
pnpm run electron:dist:mac        # macOS DMG (Universal: x64 + arm64)
pnpm run electron:dist:win        # Windows NSIS installer
pnpm run electron:dist:linux      # AppImage + deb + rpm

pnpm test                         # Vitest unit + integration
pnpm run test:coverage            # with coverage thresholds (80/80/75/80)
pnpm run test:e2e                 # Playwright in headless Chrome
pnpm run test:e2e:headed          # with visible browser
```

| Folder                        | What is in it                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `src/core`                    | Encryption, vault format, two-step codes, password generator. No React and no DOM, so all of it can be unit-tested |
| `src/pages`, `src/components` | The screens and their parts                                                                                        |
| `src/services`                | Leak check, sync, import and export, clipboard, auto-lock, biometrics, the link to the extension                   |
| `src/electron`                | The desktop app: main process, preload, updater                                                                    |
| `extension`                   | The browser extension in development: [`extension/README.md`](extension/README.md)                                 |
| `tests`                       | Vitest integration tests, and Playwright tests for the web and the desktop app                                     |

[docs/RELEASE.md](docs/RELEASE.md) describes a release.

</details>

Vaultkin is built with the help of AI and reviewed by the developer.

## License

GPL-3.0-only. See [LICENSE](LICENSE).

<!-- solvaris-links:start -->

---

<p align="center">
  <b>Made by Solvaris</b><br>
  <a href="https://solvaris-website.pages.dev/projects/vaultkin/">Project page</a> · <a href="https://solvaris-website.pages.dev/">More apps, games and extensions</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/@solvaris-studio"><img src="https://img.shields.io/badge/YouTube-FF0000?logo=youtube&amp;logoColor=white" alt="YouTube"></a>
  <a href="https://www.instagram.com/sol.varis/"><img src="https://img.shields.io/badge/Instagram-E4405F?logo=instagram&amp;logoColor=white" alt="Instagram"></a>
  <a href="https://www.tiktok.com/@solvaris1"><img src="https://img.shields.io/badge/TikTok-000000?logo=tiktok&amp;logoColor=white" alt="TikTok"></a>
</p>

<p align="center">
  This project is free. If it helps you, you can support its development:
</p>

<p align="center">
  <a href="https://ko-fi.com/solvaris1"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&amp;logoColor=white" alt="Ko-fi"></a>
  <a href="https://buymeacoffee.com/solvaris"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&amp;logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://www.patreon.com/c/Solvaris"><img src="https://img.shields.io/badge/Patreon-FF424D?logo=patreon&amp;logoColor=white" alt="Patreon"></a>
</p>

<!-- solvaris-links:end -->
