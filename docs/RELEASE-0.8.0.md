# Release 0.8.0: building and uploading

The release is built on the owner's own computers, with the certificates. Nothing is built on GitHub
(see "Builds" in `CLAUDE.md`). Each computer builds its own files from the same commit of `main` and
uploads them to the **draft** release `v0.8.0`. The owner publishes it when all files are there and tested.

**Publishing is the update.** `updater.pastebar.app` reads the latest *published* release on GitHub and offers
its files to every installed PasteBar. So the release stays a draft until every platform's files are uploaded,
checked and tested by the owner. Never publish it, and never upload to a published release, without the owner's word.

## The commit

Build from `main` at the release commit "chore: release 0.8.0" or newer, never from another branch:

```bash
git fetch origin && git checkout main && git pull --ff-only
git log --oneline -1                       # chore: release 0.8.0 (or a later fix on main)
node -p "require('./package.json').version" # 0.8.0
npm install
```

## Keys and certificates

- **Updater key** (all computers): `TAURI_SIGNING_PRIVATE_KEY` set to PasteBar's update key, and
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` set to an empty string. The owner gives it. Never print, log or commit it.
  Without it there are no `.sig` files, and with another key the update never installs: check every build with
  `node scripts/verify-updater-signature.cjs <files>`, which compares the files with the public key in
  `src-tauri/tauri.conf.json`.
- **Windows code signing**: the Certum certificate through SimplySign Desktop, connected. `tauri.release.conf.json`
  has its thumbprint. Check before the build, in PowerShell:

  ```powershell
  Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Thumbprint -eq '95978945C634F533B8C4B73D83A8ECA88D897417' } | Format-List Subject, NotAfter, HasPrivateKey
  ```

  `HasPrivateKey` must be `True`. Signing runs at the end of the build, and the SimplySign login times out, so
  stay connected. On `SignTool Error: No certificates were found`, reconnect and run the same build again.
- **macOS**: the Developer ID certificate in the keychain, and the notarization variables Tauri reads
  (`APPLE_SIGNING_IDENTITY`, and `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`, or the API key variables).

## The files

The names must be exactly these. The update server and the download links on the website find the files by
these names, as in 0.7.0:

| Computer | File | Made from |
|---|---|---|
| Windows x64 | `PasteBar_0.8.0_x64-setup.exe` | `src-tauri/target/release/bundle/nsis/` |
| | `PasteBar_0.8.0_x64-setup.nsis.zip` and `.sig` | same folder |
| | `PasteBar_0.8.0_x64_en-US.msi` | `src-tauri/target/release/bundle/msi/` |
| | `PasteBar_0.8.0_x64-portable.zip` | `src-tauri/target/release/PasteBar.exe`, zipped alone |
| Windows ARM64 | `PasteBar_0.8.0_arm64-setup.exe` | `src-tauri/target/aarch64-pc-windows-msvc/release/bundle/nsis/` |
| | `PasteBar_0.8.0_arm64-setup.nsis.zip` and `.sig` | same folder |
| | `PasteBar_0.8.0_arm64-portable.zip` | `src-tauri/target/aarch64-pc-windows-msvc/release/PasteBar.exe`, zipped alone |
| macOS | `PasteBar_0.8.0_aarch64.dmg` | `src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/` |
| | `PasteBar_0.8.0_aarch64.app.tar.gz` and `.sig` | `.../aarch64-apple-darwin/release/bundle/macos/PasteBar.app.tar.gz`, renamed |
| | `PasteBar_0.8.0_x64.dmg` | `src-tauri/target/x86_64-apple-darwin/release/bundle/dmg/` |
| | `PasteBar_0.8.0_x64.app.tar.gz` and `.sig` | `.../x86_64-apple-darwin/release/bundle/macos/PasteBar.app.tar.gz`, renamed |
| | `PasteBar_0.8.0_universal.dmg` | `src-tauri/target/universal-apple-darwin/release/bundle/dmg/` |
| | `PasteBar_0.8.0_universal.app.tar.gz` and `.sig` | `.../universal-apple-darwin/release/bundle/macos/PasteBar.app.tar.gz`, renamed |

Rename a `.app.tar.gz` and its `.sig` together. The signature stays valid after renaming.
Intel Macs get the universal update, Apple Silicon Macs the `aarch64` one.

## Windows x64

```powershell
npx tauri build --config src-tauri/tauri.release.conf.json --bundles nsis msi
```

Then make the portable zip from `PasteBar.exe` alone, check the signatures and upload (below).

## Windows ARM64

On the ARM64 computer (the tools are in `BUILD_GUIDE_ARM64_WINDOWS.md`):

```powershell
npm run app:build:windows:arm
```

It uses `tauri.release.conf.json`, so it signs like the x64 build. Make the portable zip from `PasteBar.exe` alone.

If SignTool for ARM64 cannot reach the SimplySign certificate, set `TAURI_WINDOWS_SIGNTOOL_PATH` to the
`x64\signtool.exe` of the Windows SDK and build again. It only signs, and does not change the app.

## macOS

```bash
npm run app:build -- --target aarch64-apple-darwin
npm run app:build:osx:x86_64
npm run app:build:osx:universal
```

Each build has to be signed and notarized. Check with `spctl -a -vv` on each `PasteBar.app`, and open each `.dmg` once.

## Checks before uploading

1. `node scripts/verify-updater-signature.cjs <each .nsis.zip and .app.tar.gz>` prints `ok` for every file.
2. Windows: in PowerShell, `Get-AuthenticodeSignature <file>` gives `Valid` with `AnotherVision LLC` for the
   setup, the msi and `PasteBar.exe`.
3. The version in the app's About is 0.8.0.
4. Install over 0.7.0 once, from the installer, and start it: the clips, history and settings are there.

## Upload

```bash
gh release upload v0.8.0 <files> --repo PasteBar/PasteBarApp --clobber
gh release view v0.8.0 --repo PasteBar/PasteBarApp --json isDraft,assets --jq '.isDraft, .assets[].name'
```

The release must still say `true` for `isDraft`. Then tell the owner what was uploaded, with the output of the checks.

## Publishing (owner only)

When all files are uploaded and tested: publish the draft. Then check the update server, for example
`https://updater.pastebar.app/check/darwin/aarch64/0.7.0`, which must name `v0.8.0` and the right file for each
platform (`windows/x86_64`, `windows/aarch64`, `darwin/aarch64`, `darwin/x86_64`). A PasteBar 0.7.0 then offers
the update at its next check.
