#!/usr/bin/env bash
# Creates the key that signs Android releases, and stores it in the repository's secrets, where the Release workflow
# finds it. Run it once, on your own computer. Then keep the key file and its password somewhere safe for good: Android
# only installs an update that is signed with the same key.
#
#   ./scripts/create-android-keystore.sh [key-file] [alias]
#
# It needs OpenSSL, which a Mac has, and offers to store the secrets when the GitHub CLI (`gh`) is signed in as the
# repository's owner. Otherwise it says what to paste where. A key file that is already there is only stored.
set -euo pipefail

store=${1:-downloader-upload.jks}
alias=${2:-downloader}

fail() { echo "$1" >&2; exit 1; }
command -v openssl > /dev/null || fail "OpenSSL not found."
java() { command -v keytool > /dev/null && keytool -help > /dev/null 2>&1; }

# Before a key is made: anyone can clone a public repository, but only its owner can store secrets in it.
if repository=$(gh repo view --json nameWithOwner --jq .nameWithOwner 2> /dev/null) &&
  ! gh api "repos/$repository/actions/secrets/public-key" > /dev/null 2>&1; then
  echo "The GitHub CLI is signed in as $(gh api user --jq .login 2> /dev/null || echo someone), who can't store secrets for $repository."
  [ -z "${GH_TOKEN:-}${GITHUB_TOKEN:-}" ] || echo "It takes a token from the variable GH_TOKEN or GITHUB_TOKEN: unset that first."
  echo "Sign in as the owner, then run this again:"
  echo
  echo "  gh auth login --hostname github.com --git-protocol https --web"
  echo
  read -r -p "Or go on without GitHub, and add the secrets by hand? [y/N] " answer
  case "$answer" in
    [yY]*) repository= ;;
    *) exit 1 ;;
  esac
fi

if [ -e "$store" ]; then
  echo "$store is already there, and stays: a new key can't update apps signed with the old one."
  read -r -s -p "Its password: " password; echo
  if java; then
    PASSWORD=$password keytool -list -keystore "$store" -storepass:env PASSWORD > /dev/null 2>&1
  else
    PASSWORD=$password openssl pkcs12 -in "$store" -passin env:PASSWORD -noout 2> /dev/null
  fi || fail "That isn't the password of $store."
else
  read -r -s -p "Password for the key (press Enter to get a strong one): " password; echo
  if [ -z "$password" ]; then
    password=$(openssl rand -hex 20)
    echo "The password, which is for you alone: $password"
  else
    [ ${#password} -ge 6 ] || fail "Use at least 6 characters."
    read -r -s -p "Type it again: " again; echo
    [ "$password" = "$again" ] || fail "The passwords don't match."
  fi

  if java; then
    PASSWORD=$password keytool -genkeypair -keystore "$store" -storetype PKCS12 -alias "$alias" \
      -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=X Downloader, O=X Downloader" \
      -storepass:env PASSWORD -keypass:env PASSWORD 2> /dev/null
  else
    # The same kind of file, without Java. Both parts stay in a folder only this user can read.
    parts=$(umask 077 && mktemp -d)
    trap 'rm -rf "$parts"' EXIT
    openssl req -x509 -newkey rsa:4096 -sha256 -days 10000 -nodes -subj "/O=X Downloader/CN=X Downloader" \
      -keyout "$parts/key.pem" -out "$parts/certificate.pem" 2> /dev/null
    PASSWORD=$password openssl pkcs12 -export -name "$alias" -inkey "$parts/key.pem" -in "$parts/certificate.pem" \
      -out "$store" -passout env:PASSWORD
  fi
  chmod 600 "$store"
  echo "Created $store."
fi
echo

encoded() { openssl base64 -A -in "$store"; }

if [ -n "$repository" ]; then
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
echo "Back up $store and the password, and never commit them (git ignores *.jks and *.keystore)."
