#!/usr/bin/env bash
# The Mac App Store build of PasteBar. See docs/app-store.md.
#
#   scripts/app-store.sh check     what is set, which certificates and profile are there, what would run
#   scripts/app-store.sh build     the universal PasteBar.app with the app-store feature
#   scripts/app-store.sh test      a copy signed for this Mac only, in the sandbox, to try before an upload
#   scripts/app-store.sh package   signed with Apple Distribution and the profile, and the .pkg to upload
#
# Load the signing names first, in the same shell: source ~/apple-signing/tauri-signing.env
# Nothing here uploads anything. The owner uploads the .pkg with Transporter.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TAURI="$ROOT/src-tauri"
APP="$TAURI/target/universal-apple-darwin/release/bundle/macos/PasteBar.app"
OUT="$TAURI/target/app-store"
ENTITLEMENTS="$TAURI/Entitlements.appstore.plist"

TEAM_ID="${APPLE_TEAM_ID:-5CV28MHZ3E}"
BUNDLE_ID="app.anothervision.pasteBar"
APP_IDENTITY="${MAS_APP_SIGNING_IDENTITY:-Apple Distribution: AnotherVision, LLC ($TEAM_ID)}"
INSTALLER_IDENTITY="${MAS_INSTALLER_SIGNING_IDENTITY:-3rd Party Mac Developer Installer: AnotherVision, LLC ($TEAM_ID)}"
PROFILE="${PASTEBAR_MAS_PROVISIONING_PROFILE:-$HOME/apple-signing/PasteBar_Mac_App_Store.provisionprofile}"
VERSION="$(node -p "require('$ROOT/package.json').version")"

say() { printf '%s\n' "$*"; }
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }

has_identity() {
  # Installer certificates are not code signing identities, so look at all of them
  security find-identity -v 2>/dev/null | grep -qF "\"$1\""
}

# A value of the provisioning profile, such as Entitlements:com.apple.application-identifier
profile_value() {
  security cms -D -i "$PROFILE" 2>/dev/null | plutil -extract "$1" raw -o - - 2>/dev/null || true
}

check_profile() {
  [ -f "$PROFILE" ] || { say "  profile:      MISSING at $PROFILE (set PASTEBAR_MAS_PROVISIONING_PROFILE)"; return 1; }
  local app_id expires
  app_id="$(profile_value 'Entitlements.com\.apple\.application-identifier')"
  expires="$(profile_value ExpirationDate)"
  say "  profile:      $PROFILE"
  say "                application id $app_id, expires $expires"
  [ "$app_id" = "$TEAM_ID.$BUNDLE_ID" ] || { say "                WRONG: needs $TEAM_ID.$BUNDLE_ID"; return 1; }
}

check() {
  say "PasteBar $VERSION for the Mac App Store"
  say "  bundle id:    $BUNDLE_ID (the App Store record of the build approved in 2024)"
  say "  team:         $TEAM_ID"
  if has_identity "$APP_IDENTITY"; then say "  app signing:  $APP_IDENTITY"; else say "  app signing:  MISSING $APP_IDENTITY"; fi
  if has_identity "$INSTALLER_IDENTITY"; then say "  installer:    $INSTALLER_IDENTITY"; else say "  installer:    MISSING $INSTALLER_IDENTITY"; fi
  check_profile || true
  [ -d "$APP" ] && say "  built app:    $APP" || say "  built app:    none yet (run build)"
  say ""
  say "build:   VITE_APP_STORE=true tauri build --target universal-apple-darwin --bundles app --features app-store --config src-tauri/tauri.appstore.conf.json"
  say "test:    a copy in $OUT/test, signed for this Mac (ad hoc) with the sandbox"
  say "package: embed the profile, sign with Apple Distribution, productbuild $OUT/PasteBar_${VERSION}.pkg"
}

build() {
  cd "$ROOT"
  local extra=()
  # The build number is set again by "package"
  if [ -n "${PASTEBAR_APP_STORE_BUILD_NUMBER:-}" ]; then
    extra=(--config "{\"bundle\":{\"macOS\":{\"bundleVersion\":\"$PASTEBAR_APP_STORE_BUILD_NUMBER\"}}}")
  fi
  # Without the Developer ID and notarization variables: this build is signed in "package"
  env -u APPLE_SIGNING_IDENTITY -u APPLE_CERTIFICATE -u APPLE_CERTIFICATE_PASSWORD \
    -u APPLE_API_KEY -u APPLE_API_ISSUER -u APPLE_API_KEY_PATH -u APPLE_ID -u APPLE_PASSWORD \
    -u TAURI_SIGNING_PRIVATE_KEY -u TAURI_SIGNING_PRIVATE_KEY_PASSWORD \
    VITE_APP_STORE=true \
    npx tauri build --target universal-apple-darwin --bundles app --features app-store \
      --config src-tauri/tauri.appstore.conf.json ${extra[@]+"${extra[@]}"}
  [ -d "$APP" ] || fail "no app at $APP"
  check_flavor "$APP"
  say "Built: $APP"
}

# The direct-download build lands at the same path. Only the App Store build has the encryption answer of
# Info.appstore.plist and the text of the app-store feature in its binary.
check_flavor() {
  local app="$1"
  [ "$(plutil -extract ITSAppUsesNonExemptEncryption raw "$app/Contents/Info.plist" 2>/dev/null)" = "false" ] ||
    fail "$app is not the App Store build (no ITSAppUsesNonExemptEncryption): run build again"
  grep -q "The Mac App Store updates PasteBar" "$app/Contents/MacOS/PasteBar" ||
    fail "$app was built without the app-store feature: run build again"
}

fresh_copy() {
  [ -d "$APP" ] || fail "build first: no app at $APP"
  check_flavor "$APP"
  rm -rf "$1"
  mkdir -p "$(dirname "$1")"
  # Without extended attributes, which would become ._ files in the package
  ditto --norsrc --noextattr --noqtn "$APP" "$1"
}

# What the package installs: no ._ files, everything readable by every user
check_payload() {
  local pkg="$1" dir
  dir="$(mktemp -d)"
  rm -rf "$dir/x"
  pkgutil --expand "$pkg" "$dir/x"
  local bom
  bom="$(find "$dir/x" -name Bom | head -1)"
  if lsbom "$bom" | grep -q '/\._'; then
    lsbom "$bom" | grep '/\._' >&2
    rm -rf "$dir"
    fail "the package has ._ files"
  fi
  local mode
  mode="$(lsbom "$bom" | awk -F'\t' '$1 ~ /embedded\.provisionprofile$/ {print $2}')"
  rm -rf "$dir"
  [ "$mode" = "100644" ] || fail "embedded.provisionprofile has mode $mode in the package, not 100644"
}

test_build() {
  local copy="$OUT/test/PasteBar.app" entitlements="$OUT/test/Entitlements.test.plist"
  fresh_copy "$copy"
  # The application and team identifier need the profile; the sandbox itself does not
  cp "$ENTITLEMENTS" "$entitlements"
  plutil -remove "com\\.apple\\.application-identifier" "$entitlements"
  plutil -remove "com\\.apple\\.developer\\.team-identifier" "$entitlements"
  codesign --force --sign - --entitlements "$entitlements" "$copy"
  codesign --verify --strict "$copy"
  say "Signed for this Mac, in the sandbox: $copy"
  say "Its data is in ~/Library/Containers/$BUNDLE_ID. Quit the other PasteBar before starting it:"
  say "  open \"$copy\""
}

package() {
  check_profile || fail "the provisioning profile is needed (docs/app-store.md)"
  has_identity "$APP_IDENTITY" || fail "missing $APP_IDENTITY"
  has_identity "$INSTALLER_IDENTITY" || fail "missing $INSTALLER_IDENTITY"
  local copy="$OUT/PasteBar.app" pkg="$OUT/PasteBar_${VERSION}.pkg"
  fresh_copy "$copy"
  # Readable by every user who installs it, and without the attributes of the downloaded file
  install -m 0644 "$PROFILE" "$copy/Contents/embedded.provisionprofile"
  # CFBundleVersion must be higher than that of every earlier upload, of any version. The 2024 builds were
  # numbered by date and time (20240904.41329), so the version itself (0.8.0) would be refused.
  local build_number="${PASTEBAR_APP_STORE_BUILD_NUMBER:-$(date +%Y%m%d).$((10#$(date +%H%M%S)))}"
  plutil -replace CFBundleVersion -string "$build_number" "$copy/Contents/Info.plist"
  xattr -cr "$copy"
  chmod -R u+rwX,go+rX,go-w "$copy"
  # The first signing can wait for the keychain password: enter it and choose Always Allow
  codesign --force --sign "$APP_IDENTITY" --entitlements "$ENTITLEMENTS" "$copy"
  codesign --verify --strict --verbose=2 "$copy"
  rm -f "$pkg"
  COPYFILE_DISABLE=1 productbuild --component "$copy" /Applications --sign "$INSTALLER_IDENTITY" "$pkg"
  pkgutil --check-signature "$pkg" | head -5
  check_payload "$pkg"
  say "Version $(plutil -extract CFBundleShortVersionString raw "$copy/Contents/Info.plist"), build $(plutil -extract CFBundleVersion raw "$copy/Contents/Info.plist"), macOS $(plutil -extract LSMinimumSystemVersion raw "$copy/Contents/Info.plist") or later"
  say "To upload with Transporter: $pkg"
}

case "${1:-check}" in
  check) check ;;
  build) build ;;
  test) test_build ;;
  package) package ;;
  *) fail "use check, build, test or package" ;;
esac
