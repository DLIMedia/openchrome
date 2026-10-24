#!/usr/bin/env sh
# Installs the openchrome CLI for the current user (Linux and macOS) and
# registers the native messaging host with every detected Chromium browser.
#
#   ./install.sh /path/to/openchrome [--extension-id ID]
#
# The binary is copied to ~/.local/bin (override with OPENCHROME_BIN_DIR).
set -eu

SRC="${1:-}"
if [ -z "$SRC" ] || [ ! -f "$SRC" ]; then
  echo "usage: $0 /path/to/openchrome [--extension-id ID]" >&2
  exit 2
fi
shift

BIN_DIR="${OPENCHROME_BIN_DIR:-$HOME/.local/bin}"
mkdir -p "$BIN_DIR"
cp "$SRC" "$BIN_DIR/openchrome"
chmod 755 "$BIN_DIR/openchrome"
# macOS quarantines downloaded binaries; Chrome cannot launch them otherwise.
if [ "$(uname -s)" = "Darwin" ]; then
  xattr -d com.apple.quarantine "$BIN_DIR/openchrome" 2>/dev/null || true
fi

"$BIN_DIR/openchrome" install "$@"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Note: $BIN_DIR is not on your PATH. Add it, or use the full path below." ;;
esac
echo
echo "Installed $("$BIN_DIR/openchrome" version) to $BIN_DIR/openchrome"
echo "Connect OpenCode by adding this to the \"mcp\" section of opencode.json:"
echo "  \"openchrome\": { \"type\": \"local\", \"command\": [\"$BIN_DIR/openchrome\", \"mcp\"], \"enabled\": true }"
echo "Then check the setup with: openchrome doctor"
