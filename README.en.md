# Stillbox

A local file vault for Mac. Encrypt photos, videos, and other files, then preview supported formats without exporting an unencrypted copy. No account, no uploads.

[简体中文](README.md) · English

**[Download Stillbox v0.1.7](https://github.com/qiuyulc/Stillbox/releases/tag/v0.1.7)** · [View all releases](https://github.com/qiuyulc/Stillbox/releases)

For Apple silicon Macs (arm64) only. This pre-release is not notarized by Apple. Download `Stillbox_0.1.7_aarch64.dmg` under **Assets** on the release page. See the [illustrated guide](https://qiuyulc.github.io/Stillbox/guide-en.html) for installation help.

## What's new in 0.1.7

- Switch between list and photo grid views, with in-memory thumbnails and centered previews.
- Edit names before importing files and folders, including individual names in a batch. Original names are the default.
- Cancel imports and plaintext restores before the safe commit boundary; improved progress and loading feedback.
- Built-in offline bilingual user guide, animation preferences, consistent dialogs and keyboard focus.

[Full release notes](release-notes/v0.1.7.md). Vault and backup formats remain compatible.

![The Stillbox file list and an image thumbnail in the details pane](docs/screenshots/workspace-en.png)

> **Tested on:** One MacBook Pro (Apple M3 Pro, macOS 15.3.1) passed local builds and automated tests. Other hardware and platforms have not been verified.

## When to use Stillbox

- **Lock a few files separately.** Keep ID scans, contracts, photos, or videos out of everyday folders and unlock the vault when you need them.
- **Preview without exporting.** Open supported images, plain text, and videos in the vault without creating an unencrypted copy on disk.
- **Keep an offline backup.** Save an encrypted backup to a separate drive, then restore it as a new vault if needed.

## Quick start

Open the DMG, drag Stillbox on the left into Applications on the right, then launch it from Applications. If you’re upgrading, let transfers finish and quit the previous version first.

1. **Create a vault.** Choose an empty folder, set a password, and save the **12-word recovery phrase** somewhere safe, separate from the vault.
2. **Import a sample file.** Drag it into the file list or choose **Import Files**. Confirm its name in the vault (editable, original name by default). Choose **Keep originals**, then try previewing and restoring it.
3. **Manage and restore files.** In list view, click for details and double-click to open a folder. In photo grid view, double-click a file to preview it. Right-click to rename or move an item. To open a file in another app, choose **Restore Unencrypted Copy** and pick a destination.

## Everyday use

- **Preview.** Common image and plain-text formats, PDFs, and MP4/WebM are supported. In-memory image, text, and PDF previews are limited to 16 MiB. macOS uses the built-in PDFKit for paging, zoom, and password-protected PDFs, without downloads or plugins. Videos stream in chunks, start muted, and depend on system codec support. Archives and installers can be imported but are not previewed in the app.
- **Keep files apart.** Create and switch between vaults. Within a vault, the **Private Folder** stays out of the regular file list and search and asks for the current vault password again. It is not a separate layer of encryption.
- **Lock.** Lock manually or choose how long the window can be unfocused before it locks. A confirmed import, export, or backup continues after locking. The workspace and previews close immediately. The worker keeps its own key copy until the transfer ends, then clears it. You can then unlock or switch vaults.
- **Originals.** Edit the name stored in the vault before importing without renaming the source file. Imports keep originals by default. You can send them to the system Trash after Stillbox verifies and saves the encrypted copy. This is not secure erasure. Unencrypted originals, trashed files, and restored copies aren't protected by the vault.

## How encryption works and what it protects

Stillbox uses **envelope encryption**. Each vault generates a random **256-bit data key** and uses **XChaCha20-Poly1305** to encrypt file contents and the index that includes filenames. Large files are encrypted in chunks, and each chunk is authenticated when decrypted. See the [storage implementation](src-tauri/src/vault_storage.rs).

The password and **12-word recovery phrase** each use a separate random salt and **Argon2id** to derive a key that encrypts the same vault data key. The vault stores the encrypted data key, not a plaintext password or recovery phrase. Changing the password does not re-encrypt the files. See the [key management implementation](src-tauri/src/vault_auth.rs).

**Only the encrypted copies in the vault are protected.** Plaintext left in ordinary folders, the Trash, or export locations is not protected. The Private Folder is not a second layer of encryption. Stillbox is not full-disk encryption and is not designed to protect files on a device already compromised by malware. This describes the implementation; it is not an independent security audit.

## Backup and recovery

Use **Settings → Back Up Vault** to save a complete encrypted backup on a separate drive. **Switch Vault → Restore from Backup** creates a new vault without overwriting the old one. Unlock it with the **password used when the backup was made**. Later changes to the original vault's password or recovery phrase don't update old backups.

A recovery phrase can reset the password of a vault you still have. It cannot bring back missing or deleted vault files.

The vault format is unchanged in 0.1.7. When creating or restoring a backup, the 64 MiB limit applies only to the manifest (`.stillbox-backup.json`). The total backup can be larger.

<details>
<summary>More screenshots</summary>

![The Stillbox unlock screen](docs/screenshots/login-en.png)
![Stillbox preferences in light mode](docs/screenshots/settings-en.png)

Screenshots use sample files; some show an earlier interface. The interface supports English, Simplified Chinese, light mode, dark mode, and system settings. The built-in User Guide works offline.

</details>

## Run from source

Before contributing or switching AI tools, read the [project conventions](AGENTS.md), [current handoff](HANDOFF.md) and [verification and release guide](CONTRIBUTING.md). After installing dependencies, run `pnpm check:rules` for a quick review or `pnpm check` for the desktop checks.

Install Node.js 24, pnpm, Rust stable, and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

- Run frontend tests with `pnpm test`.
- Run backend tests with `cargo test --locked --manifest-path src-tauri/Cargo.toml`.
- Build a local DMG: `pnpm tauri build --bundles dmg` (default output: `src-tauri/target/release/bundle/dmg/`). A local build isn't the same as Apple Developer ID signing and notarization.

## License

Copyright (c) 2026 qiuyulc

Original project code is licensed under [GPL-3.0-only](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for other components.
