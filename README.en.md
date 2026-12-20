# Stillbox

A local file vault for Mac. Encrypt photos, videos, and other files, then preview supported files without exporting an unencrypted copy. No account, no uploads.

[简体中文](README.md) · English

![The Stillbox file list and an image thumbnail in the details pane](docs/screenshots/workspace-en.png)

## What it does

- **Import files and folders.** Keep originals by default, or send them to the system Trash after the encrypted copies have been verified and saved.
- **Preview inside the vault.** View JPG, PNG, WebP, AVIF, MP4, WebM, and common plain-text formats. Videos stream in chunks and start muted. You can still import PDFs, archives, and installers, then restore an unencrypted copy when you need to open them.
- **Keep files apart.** Switch between vaults. The Private Folder stays out of regular lists and search and requires the current vault password to open.
- **Back up and lock.** Back up the entire encrypted vault. Lock it manually or set it to lock after you leave the window.

## Get started

Builds have been verified on **Apple silicon Macs**. Intel Macs, Windows, and Linux have not yet been verified. If a matching DMG has been published, open it and drag Stillbox into Applications. You can also [run from source](#run-from-source).

1. Open Stillbox, choose an **empty folder**, and set your vault password. Save the **12-word recovery phrase** somewhere safe, separate from the vault.
2. Drag files or folders into the list, or choose **Import Files** or **Import Folder**. Start with a sample file, keep the original, and try restoring it before you import anything important.
3. Click a file to inspect it, or double-click a folder to open it. To open a file in another app, choose **Restore Unencrypted Copy**.

**Moving to another Mac or restoring files:** Go to **Settings → Back Up Vault** and save a copy on a separate drive. **Switch Vault → Restore from Backup** creates a new vault without overwriting the old one. Unlock it with the **password used when the backup was made**. Changing your current vault password does not change old backups. The recovery phrase can reset a forgotten password, but it cannot replace a file backup.

<details>
<summary>More screenshots and limits</summary>

![The Stillbox unlock screen](docs/screenshots/login-en.png)
![Stillbox preferences in light mode](docs/screenshots/settings-en.png)

Screenshots use sample files. The interface supports English, Simplified Chinese, light mode, dark mode, and system preferences.

Image and text previews are limited to 16 MiB. Video playback depends on system codec support. The Private Folder is not a separate layer of encryption. Unencrypted originals and restored copies outside Stillbox are not protected by the vault.

</details>

## Run from source

Install Node.js 24, pnpm, Rust stable, and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

- Run tests: `cargo test --locked --manifest-path src-tauri/Cargo.toml`
- Build a local DMG: `pnpm tauri build --bundles dmg` (defaults to `src-tauri/target/release/bundle/dmg/`; this does not sign or notarize it.)

## License

Copyright (c) 2026 qiuyulc

Original project code is licensed under [GPL-3.0-only](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md) for other components.
