#!/usr/bin/env bash
# Creates the key that signs Android releases, and stores it in the repository's secrets, where the Release workflow
# finds it. Run it once, on your own computer. Then keep the key file and its password somewhere safe for good: Android
# only installs an update that is signed with the same key.
#
#   ./scripts/create-android-keystore.sh [key-file] [alias]
#
# It needs Java or OpenSSL (a Mac has OpenSSL), and stores the secrets when the GitHub CLI (`gh`) is signed in. Without
# it, it says what to paste where.
set -euo pipefail

store=${1:-downloader-upload.jks}
alias=${2:-downloader}

fail() { echo "$1" >&2; exit 1; }
[ ! -e "$store" ] || fail "$store already exists. Keep it: a new key can't update apps signed with the old one."
command -v openssl > /dev/null || fail "OpenSSL not found."

read -r -s -p "Password for the key (press Enter to get a strong one): " password; echo
if [ -z "$password" ]; then
  password=$(openssl rand -hex 20)
  echo "The password is: $password"
else
  [ ${#password} -ge 6 ] || fail "Use at least 6 characters."
  read -r -s -p "Type it again: " again; echo
  [ "$password" = "$again" ] || fail "The passwords don't match."
fi

if command -v keytool > /dev/null && keytool -help > /dev/null 2>&1; then
  PASSWORD=$password keytool -genkeypair -keystore "$store" -storetype PKCS12 -alias "$alias" \
    -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Downloader, O=Downloader" \
    -storepass:env PASSWORD -keypass:env PASSWORD 2> /dev/null
else
  # The same kind of file, without Java. Both parts stay in a folder only this user can read.
  parts=$(umask 077 && mktemp -d)
  trap 'rm -rf "$parts"' EXIT
  openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -nodes -subj "/O=Downloader/CN=Downloader" \
    -keyout "$parts/key.pem" -out "$parts/certificate.pem" 2> /dev/null
  PASSWORD=$password openssl pkcs12 -export -name "$alias" -inkey "$parts/key.pem" -in "$parts/certificate.pem" \
    -out "$store" -passout env:PASSWORD
fi
chmod 600 "$store"
echo "Created $store."
echo

encoded() { openssl base64 -A -in "$store"; }

if repository=$(gh repo view --json nameWithOwner --jq .nameWithOwner 2> /dev/null); then
  read -r -p "Store the key in the secrets of $repository on GitHub? [Y/n] " answer
  case "$answer" in
    [nN]*) ;;
    *)
      encoded | gh secret set ANDROID_KEYSTORE_BASE64
      printf '%s' "$password" | gh secret set ANDROID_KEYSTORE_PASSWORD
      printf '%s' "$password" | gh secret set ANDROID_KEY_PASSWORD
      printf '%s' "$alias" | gh secret set ANDROID_KEY_ALIAS
      stored=yes
      ;;
  esac
fi
if [ "${stored:-}" != yes ]; then
  echo "Add these secrets on GitHub, under Settings → Secrets and variables → Actions → New repository secret:"
  echo "  ANDROID_KEYSTORE_BASE64    what this prints: openssl base64 -A -in $store"
  echo "  ANDROID_KEYSTORE_PASSWORD  the password"
  echo "  ANDROID_KEY_PASSWORD       the password again"
  echo "  ANDROID_KEY_ALIAS          $alias"
fi
echo
echo "Back up $store and the password, and never commit them (git ignores *.jks)."
