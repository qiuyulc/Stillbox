# Stillbox

A local file vault for Mac. Encrypt photos, videos, and other files, then preview supported formats without exporting an unencrypted copy. No account, no uploads.

[简体中文](README.md) · English

![The Stillbox file list and an image thumbnail in the details pane](docs/screenshots/workspace-en.png)

> **Tested on:** One MacBook Pro (Apple M3 Pro, macOS 15.3.1) passed local builds and automated tests. Other hardware and platforms have not been verified.

## Quick start

If you have an **Apple silicon (arm64) DMG** that matches the source, open it and drag Stillbox into Applications. Otherwise, [run from source](#run-from-source). Local test builds may not be notarized by Apple.

1. **Create a vault.** Choose an empty folder, set a password, and save the **12-word recovery phrase** somewhere safe, separate from the vault.
2. **Import a sample file.** Drag it into the file list or choose **Import Files**. Choose **Keep originals**, then try previewing and restoring it.
3. **Manage and restore files.** Single-click for details, double-click to open a folder, or right-click to rename or move an item. To open a file in another app, choose **Restore Unencrypted Copy** and pick a destination.

## Everyday use

- **Preview.** Common image and plain-text formats and MP4/WebM are supported. In-memory image and text previews are limited to 16 MiB. Videos stream in chunks, start muted, and depend on system codec support. PDFs, archives, and installers can be imported but aren't previewed in the app.
- **Keep files apart.** Create and switch between vaults. Within a vault, the **Private Folder** stays out of the regular file list and search and asks for the current vault password again. It is not a separate layer of encryption.
- **Lock.** Lock manually or choose how long the window can be unfocused before it locks.
- **Originals.** Imports keep originals by default. You can send them to the system Trash after Stillbox verifies and saves the encrypted copy. This is not secure erasure. Unencrypted originals, trashed files, and restored copies aren't protected by the vault.

## Backup and recovery

Use **Settings → Back Up Vault** to save a complete encrypted backup on a separate drive. **Switch Vault → Restore from Backup** creates a new vault without overwriting the old one. Unlock it with the **password used when the backup was made**. Later changes to the original vault's password or recovery phrase don't update old backups.

A recovery phrase can reset the password of a vault you still have. It cannot bring back missing or deleted vault files.

<details>
<summary>More screenshots</summary>

![The Stillbox unlock screen](docs/screenshots/login-en.png)
![Stillbox preferences in light mode](docs/screenshots/settings-en.png)

Screenshots use sample files. The interface supports English, Simplified Chinese, light mode, dark mode, and system settings.

</details>

## Run from source

Install Node.js 24, pnpm, Rust stable, and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

- Run tests: `cargo test --locked --manifest-path src-tauri/Cargo.toml`
- Build a local DMG: `pnpm tauri build --bundles dmg` (default output: `src-tauri/target/release/bundle/dmg/`). A local build isn't the same as Apple Developer ID signing and notarization.

## License

Copyright (c) 2026 qiuyulc

Original project code is licensed under [GPL-3.0-only](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for other components.
