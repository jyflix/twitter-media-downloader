#!/usr/bin/env bash
# Creates the Android upload key used to sign release APKs, and prepares the four GitHub secrets the
# Release workflow reads. Run it once, on your own computer, and keep the keystore somewhere safe:
# Android only installs updates signed with the same key.
#
#   ./scripts/create-android-keystore.sh [keystore-file] [alias]
set -euo pipefail

store=${1:-xvideo-upload.jks}
alias=${2:-xvideo}

command -v keytool > /dev/null || { echo "keytool not found: install a JDK (17 or newer) first." >&2; exit 1; }
[ -e "$store" ] && { echo "$store already exists; refusing to overwrite it." >&2; exit 1; }

read -r -s -p "Choose a keystore password (at least 6 characters): " password; echo
read -r -s -p "Type it again: " again; echo
[ "$password" = "$again" ] || { echo "The passwords don't match." >&2; exit 1; }
[ ${#password} -ge 6 ] || { echo "Use at least 6 characters." >&2; exit 1; }

keytool -genkeypair -keystore "$store" -storetype PKCS12 -alias "$alias" \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$password" -keypass "$password" \
  -dname "CN=Downloader, O=Downloader" > /dev/null

echo
echo "Created $store (alias \"$alias\")."
echo
if command -v gh > /dev/null; then
  echo "To store the GitHub secrets with the GitHub CLI, run:"
  echo
  echo "  base64 < $store | tr -d '\\n' | gh secret set ANDROID_KEYSTORE_BASE64"
  echo "  gh secret set ANDROID_KEYSTORE_PASSWORD   # paste the password"
  echo "  gh secret set ANDROID_KEY_PASSWORD        # paste the same password"
  echo "  gh secret set ANDROID_KEY_ALIAS --body $alias"
else
  echo "Add these repository secrets (Settings → Secrets and variables → Actions):"
  echo "  ANDROID_KEYSTORE_BASE64   the output of: base64 < $store | tr -d '\\n'"
  echo "  ANDROID_KEYSTORE_PASSWORD the password you chose"
  echo "  ANDROID_KEY_PASSWORD      the same password"
  echo "  ANDROID_KEY_ALIAS         $alias"
fi
echo
echo "Back up $store and its password. Never commit it (the repository ignores *.jks)."
