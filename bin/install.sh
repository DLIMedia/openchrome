#!/usr/bin/env sh
# OpenChrome installer for Linux (Darklight Interactive, https://www.dlimedia.com/).
#
# From a clone of https://github.com/DLIMedia/openchrome:
#   ./bin/install.sh [openchrome install flags...]
# Without a clone:
#   curl -fsSL https://github.com/DLIMedia/openchrome/raw/main/bin/install.sh | sh
#
# Installs the openchrome program to ~/.local/bin, unpacks the Chrome extension
# to ~/.local/share/openchrome/extension, and registers the native messaging
# host with every detected Chromium browser. Nothing needs root.
#
# Environment overrides:
#   OPENCHROME_BIN_DIR        where the program goes      (default ~/.local/bin)
#   OPENCHROME_EXTENSION_DIR  where the extension goes    (default ~/.local/share/openchrome/extension)
#   OPENCHROME_REF            branch or tag to download   (default main; e.g. v0.1.0)
#   OPENCHROME_BASE_URL       download base URL           (default https://github.com/DLIMedia/openchrome/raw/$OPENCHROME_REF)
set -eu

REF="${OPENCHROME_REF:-main}"
BASE_URL="${OPENCHROME_BASE_URL:-https://github.com/DLIMedia/openchrome/raw/$REF}"
BIN_DIR="${OPENCHROME_BIN_DIR:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
EXT_DIR="${OPENCHROME_EXTENSION_DIR:-$DATA_HOME/openchrome/extension}"

say() { printf '%s\n' "$*"; }
die() { printf 'openchrome install: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || die "this installer is for Linux; on Windows run bin\\install.cmd"

case "$(uname -m)" in
  x86_64 | amd64) ARCH=amd64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) die "unsupported CPU architecture $(uname -m) (supported: x86_64, arm64)" ;;
esac

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT INT TERM

# A Git LFS pointer is a small text file instead of the real binary; it means
# the clone was made without git-lfs.
is_lfs_pointer() { head -c 40 "$1" 2>/dev/null | grep -q '^version https://git-lfs'; }

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -q "$1" -O "$2"
  else
    die "need curl or wget to download $1"
  fi
}

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

# Use the files next to this script when it runs from a clone; otherwise download.
SRC=""
case "$0" in
  */install.sh) SRC="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)" ;;
esac
if [ -n "$SRC" ] && [ -f "$SRC/bin/linux-$ARCH/openchrome" ] && [ -f "$SRC/SHA256SUMS" ]; then
  if is_lfs_pointer "$SRC/bin/linux-$ARCH/openchrome"; then
    die "bin/linux-$ARCH/openchrome is a Git LFS pointer. Run 'git lfs install && git lfs pull' in the clone, or use the curl one-liner."
  fi
  say "Installing OpenChrome $(cat "$SRC/VERSION" 2>/dev/null || echo) from $SRC"
  cp "$SRC/SHA256SUMS" "$TMP/SHA256SUMS"
  cp "$SRC/bin/linux-$ARCH/openchrome" "$TMP/openchrome"
  cp "$SRC/bin/openchrome-extension.zip" "$TMP/extension.zip"
else
  say "Downloading OpenChrome ($REF) from $BASE_URL"
  download "$BASE_URL/SHA256SUMS" "$TMP/SHA256SUMS"
  download "$BASE_URL/bin/linux-$ARCH/openchrome" "$TMP/openchrome"
  download "$BASE_URL/bin/openchrome-extension.zip" "$TMP/extension.zip"
fi

verify() {
  want="$(grep " $2\$" "$TMP/SHA256SUMS" | cut -d' ' -f1)"
  [ -n "$want" ] || die "no checksum for $2 in SHA256SUMS"
  got="$(sha256 "$1")"
  [ "$want" = "$got" ] || die "checksum mismatch for $2 (download corrupted or incomplete)"
}
verify "$TMP/openchrome" "bin/linux-$ARCH/openchrome"
verify "$TMP/extension.zip" "bin/openchrome-extension.zip"

# Program: write next to the target and rename, so a running native host
# ("Text file busy") doesn't block the update.
mkdir -p "$BIN_DIR"
cp "$TMP/openchrome" "$BIN_DIR/.openchrome.new"
chmod 755 "$BIN_DIR/.openchrome.new"
mv -f "$BIN_DIR/.openchrome.new" "$BIN_DIR/openchrome"

# Extension: replace the folder in place so Chrome keeps loading it from the same path.
mkdir -p "$TMP/ext"
if command -v unzip >/dev/null 2>&1; then
  unzip -q "$TMP/extension.zip" -d "$TMP/ext"
elif command -v python3 >/dev/null 2>&1; then
  python3 -m zipfile -e "$TMP/extension.zip" "$TMP/ext"
elif command -v bsdtar >/dev/null 2>&1; then
  bsdtar -xf "$TMP/extension.zip" -C "$TMP/ext"
else
  die "need unzip, python3 or bsdtar to unpack the extension"
fi
[ -f "$TMP/ext/manifest.json" ] || die "the extension archive has no manifest.json"
mkdir -p "$(dirname "$EXT_DIR")"
rm -rf "$EXT_DIR"
mv "$TMP/ext" "$EXT_DIR"

say ""
"$BIN_DIR/openchrome" install "$@" >/dev/null || die "registering the native messaging host failed; run: $BIN_DIR/openchrome install"

VERSION="$("$BIN_DIR/openchrome" version)"
say "Installed OpenChrome $VERSION"
say "  program:   $BIN_DIR/openchrome"
say "  extension: $EXT_DIR"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "  note: $BIN_DIR is not on your PATH; use the full path or add it." ;;
esac
cat <<EOF

Next steps
  1. Chrome: open chrome://extensions, turn on Developer mode, click
     "Load unpacked" and choose:
       $EXT_DIR
     (Already loaded? Click the reload icon on the OpenChrome card instead.)
  2. Check the connection:
       $BIN_DIR/openchrome doctor
  3. Connect OpenCode: add this to opencode.json (global or per project):
       {
         "\$schema": "https://opencode.ai/config.json",
         "mcp": {
           "servers": {
             "openchrome": { "type": "local", "command": ["$BIN_DIR/openchrome", "mcp"] }
           }
         }
       }

Full documentation: https://github.com/DLIMedia/openchrome#readme
EOF
