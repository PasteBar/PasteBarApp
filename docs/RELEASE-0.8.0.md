# Release 0.8.0: building and uploading

The release is built on the owner's own computers, with the certificates. Nothing is built on GitHub
(see "Builds" in `CLAUDE.md`). Each computer builds its own files from the same commit of `main` and
uploads them to the **draft** release `v0.8.0`. The owner publishes it when all files are there and tested.

**Publishing is the update.** `updater.pastebar.app` reads the latest *published* release on GitHub and offers
its files to every installed PasteBar. So the release stays a draft until every platform's files are uploaded,
checked and tested by the owner. Never publish it, and never upload to a published release, without the owner's word.

## The commit

**State:** the draft release `v0.8.0` exists, with the Windows x64 files, built from `d167eb7c` ("chore: release 0.8.0").
Add your files to it.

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
| | `PasteBar_0.8.0_x64-setup.nsis.zip` and `.sig` | made again from the setup, see [the update zip](#the-update-zip-on-windows) |
| | `PasteBar_0.8.0_x64_en-US.msi` | `src-tauri/target/release/bundle/msi/` |
| | `PasteBar_0.8.0_x64-portable.zip` | the signed `PasteBar.exe` from the setup, zipped alone |
| Windows ARM64 | `PasteBar_0.8.0_arm64-setup.exe` | `src-tauri/target/aarch64-pc-windows-msvc/release/bundle/nsis/` |
| | `PasteBar_0.8.0_arm64-setup.nsis.zip` and `.sig` | made again from the setup, see [the update zip](#the-update-zip-on-windows) |
| | `PasteBar_0.8.0_arm64-portable.zip` | the signed `PasteBar.exe` from the setup, zipped alone |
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

Then make the update zip and the portable zip as below, check the signatures and upload.

## Windows ARM64

On the ARM64 computer (the tools are in `BUILD_GUIDE_ARM64_WINDOWS.md`):

```powershell
npm run app:build:windows:arm
```

It uses `tauri.release.conf.json`, so it signs like the x64 build. Then the update zip and the portable zip as below, with
`arm64` in the names and `src-tauri\target\aarch64-pc-windows-msvc\release\bundle\nsis` as the folder.

If SignTool for ARM64 cannot reach the SimplySign certificate, set `TAURI_WINDOWS_SIGNTOOL_PATH` to the
`x64\signtool.exe` of the Windows SDK and build again. It only signs, and does not change the app.

## The update zip on Windows

**Do not upload the `.nsis.zip` that the build makes.** With the update files for 0.7.0 (`createUpdaterArtifacts: "v1Compatible"`),
Tauri 2.12 builds a second installer for that zip after it has put back the unsigned `PasteBar.exe`: the installer is signed, the
program in it is not. Make the zip again from the regular setup, whose `PasteBar.exe` is signed, and sign it with the updater key
(PowerShell, in the root of the repository, x64 shown):

```powershell
$dir = "src-tauri\target\release\bundle\nsis"
$zip = "$dir\PasteBar_0.8.0_x64-setup.nsis.zip"
Remove-Item $zip, "$zip.sig" -ErrorAction SilentlyContinue
Compress-Archive -Path "$dir\PasteBar_0.8.0_x64-setup.exe" -DestinationPath $zip
npx tauri signer sign $zip      # reads TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD
node scripts\verify-updater-signature.cjs $zip
```

The portable zip: take `PasteBar.exe` out of the setup with 7-Zip (`7z x <setup.exe> PasteBar.exe`), check that it is signed, and
zip it alone. `src-tauri\target\release\PasteBar.exe` is not signed after the build.

Check that the program inside each file is signed: unpack the setup with 7-Zip and run `Get-AuthenticodeSignature` on its
`PasteBar.exe` (`Valid`, `AnotherVision LLC`).

## macOS

```bash
npm run app:build -- --target aarch64-apple-darwin
npm run app:build:osx:x86_64
npm run app:build:osx:universal
```

Each build has to be signed and notarized. Check with `spctl -a -vv` on each `PasteBar.app`, and open each `.dmg` once. Unpack each
`.app.tar.gz` into an empty folder and check the `PasteBar.app` in it the same way: that is what the update installs.

## Checks before uploading

1. `node scripts/verify-updater-signature.cjs <each .nsis.zip and .app.tar.gz>` prints `ok` for every file.
2. Windows: in PowerShell, `Get-AuthenticodeSignature <file>` gives `Valid` with `AnotherVision LLC` for the
   setup, the msi, and the `PasteBar.exe` inside the setup, the update zip and the portable zip.
3. The version in the app's About is 0.8.0.
4. Install over 0.7.0 once, from the installer, and start it: the clips, history and settings are there.
5. The built interface has the contact address: `grep -l "undefined/contact" packages/pastebar-app-ui/dist-ui/assets/*.js`
   finds nothing. It comes from `packages/pastebar-app-ui/.env.production` (in the repository since `0.8.0`); a build
   without it has broken "contact us" links.
6. With a backup in Settings > Backup and Restore, go through Help > What's New to the end: no error page.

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
