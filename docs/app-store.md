# PasteBar for the Mac App Store

PasteBar ships two Mac versions from one codebase:

| | Direct download (unchanged) | Mac App Store |
| --- | --- | --- |
| Selected by | default | the Cargo feature `app-store` and `VITE_APP_STORE=true`, set by `scripts/app-store.sh build` |
| Signing | Developer ID, notarized | Apple Distribution, the provisioning profile, App Sandbox |
| Package | `.dmg` and the updater archive | `.pkg`, uploaded to App Store Connect |
| Updates | its own updater (`updater.pastebar.app`) | the Mac App Store only: no update check, no update menu items |
| Start at login | a LaunchAgent (`auto_launch`), turned on at the first start | `SMAppService` (macOS 13 and later), only after the user turns it on in User Preferences (App Review 2.4.5). On older macOS the switch stays off |
| Data | `~/Library/Application Support/app.anothervision.pasteBar`, or a folder the user picks | the app's container, `~/Library/Containers/app.anothervision.pasteBar`. "Custom Application Data Location" is not shown, `get_data_dir()` ignores a saved folder and the move command refuses |
| Pasting | Accessibility (`AXIsProcessTrusted`), pastes into the front app | the same switch in System Settings, asked with `CGRequestPostEventAccess` (the permission for the key events the paste posts, which works in the App Sandbox), checked with `AXIsProcessTrusted` or `CGPreflightPostEventAccess`. The second keeps its first answer until PasteBar starts again, so the first is what sees the switch turned on while the dialog waits. As the version Apple approved in 2024, it pastes |
| Minimum macOS | 10.13 | 10.15 (the event permission functions) |
| Announcement (TalkBar) | the text with the link to download TalkBar | the same, without the paragraph that links to a download outside the App Store (`withoutDirectDownloads` in `src/announcement/index.ts`); the website button stays |

**The first rule:** without the feature, nothing changes in the direct-download build. Each difference sits behind
`#[cfg(feature = "app-store")]` in Rust or `IS_APP_STORE` (`src/lib/distribution.ts`) in the interface.

The bundle id stays `app.anothervision.pasteBar`: the App Store record is the one of the version approved in 2024
(the branch `macstoresubmit`, Tauri 1, kept as it is).

## Files

- `src-tauri/tauri.appstore.conf.json`: the overlay for the App Store build (no updater files, the entitlements and
  `Info.appstore.plist`).
- `src-tauri/Entitlements.appstore.plist`: the App Sandbox, the application and team identifier, network, and files the
  user picks in a dialog (backups, settings files, "Save as File"). The rest is the same as in 2024.
- `src-tauri/Info.appstore.plist`: `Info.plist` with `ITSAppUsesNonExemptEncryption` false, so App Store Connect
  does not ask about encryption for each upload.
- `src-tauri/src/login_item.rs`: start at login with `SMAppService`.
- `scripts/app-store.sh`: the commands below. `test` and `package` refuse an app that is not the App Store build (the
  direct-download build lands at the same path), and `package` checks that the `.pkg` has no `._` files and that the
  profile is readable by every user (mode 0644).

## Before the first upload: what the owner does

1. **A Mac App Store provisioning profile for PasteBar.** The old ones have expired, and none is on this Mac.
   On developer.apple.com, Certificates, Identifiers & Profiles: Profiles, +, **Mac App Store Connect** (distribution),
   App ID `app.anothervision.pasteBar`, certificate **Apple Distribution: AnotherVision, LLC (5CV28MHZ3E)**
   (expires 2027-11-18). Save it as `~/apple-signing/PasteBar_Mac_App_Store.provisionprofile`, or set
   `PASTEBAR_MAS_PROVISIONING_PROFILE` to its path. `scripts/app-store.sh check` shows its application id and expiry.
   It can also be made with the App Store Connect API key in `~/apple-signing` (as was done for TalkBar).
2. **The version in App Store Connect:** a new macOS version (0.8.0) on PasteBar's app, with the release notes.

The certificates are already in the login keychain: Apple Distribution and 3rd Party Mac Developer Installer, both
until 2027-11-18.

## Commands

Load the signing names first, in the same shell, and never print them:

```sh
source ~/apple-signing/tauri-signing.env
```

| Command | Does |
| --- | --- |
| `scripts/app-store.sh check` | the version, bundle id, certificates, profile, and what the other commands run |
| `scripts/app-store.sh build` | the universal `PasteBar.app` with the `app-store` feature. It runs without the Developer ID and notarization variables, so the build is not signed for direct download |
| `scripts/app-store.sh test` | a copy signed for this Mac only (ad hoc) with the sandbox, in `src-tauri/target/app-store/test`, to try before an upload |
| `scripts/app-store.sh package` | embeds the profile, signs with Apple Distribution, and makes `src-tauri/target/app-store/PasteBar_<version>.pkg` with the installer certificate |

`package` sets `CFBundleVersion`, the build number, in the app it signs: `PASTEBAR_APP_STORE_BUILD_NUMBER`, or
without it the date and time (`20261206.220355`). On macOS it must be higher than that of every earlier upload of any
version, and the 2024 builds were numbered this way (`20240904.41329`), so the version itself (`0.8.0`) would be
refused. `package` prints the number to give with the upload.

The first `package` can wait for the keychain password for the Apple Distribution key: enter it and choose
**Always Allow**.

## Testing before an upload

1. `scripts/app-store.sh build`, then `scripts/app-store.sh test`.
2. Quit the other PasteBar, then open the test copy. It runs in the sandbox with its own data, in
   `~/Library/Containers/app.anothervision.pasteBar`.
   **Pasting:** the test copy has the bundle id of the installed PasteBar but another signature, so the switch of the
   installed PasteBar in the Accessibility list does not count for it, and turning it on there does nothing. Before
   testing, quit PasteBar and run `tccutil reset Accessibility app.anothervision.pasteBar` (it removes the entry of
   both), then allow the test copy. Afterwards run it again and allow the installed PasteBar. Each new test copy
   needs this again.
3. Check: the clipboard history, Quick Paste and pasting into another app (it asks for Accessibility as usual),
   global hotkeys, backup and restore, "Save as File", start at login (User Preferences), and that the Help menu and
   About have no "Check for Update". User Preferences has no "Custom Application Data Location".
4. `scripts/app-store.sh package`, then upload the `.pkg` with Transporter.

## Review notes for Apple

- PasteBar asks for the Accessibility permission only to paste the clip the user chose into the app in front (it
  posts Cmd+V). At the first start a window explains it and can be skipped. Without the permission nothing is pasted:
  the clip stays on the clipboard and the same window opens again at the next paste.
- Start at login is off until the user turns it on in User Preferences.
- Global hotkeys open PasteBar and Quick Paste.
- No account. What leaves the Mac: link previews (on hover by default, can be turned off), and anonymous usage
  statistics to `stats.pastebar.app` with an ID made from the Mac (can be turned off in User Preferences). The App
  Privacy answers in App Store Connect have to say this (usage data and a device ID, not linked to the user). The
  2024 version sent the same ID.
