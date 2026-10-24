#!/usr/bin/env sh
# Removes OpenChrome from Linux (Darklight Interactive, https://www.dlimedia.com/).
#
#   ./bin/uninstall.sh
#
# Unregisters the native messaging host from every browser, then deletes the
# program and the unpacked extension. Remove the extension card from
# chrome://extensions yourself. Logs in ~/.local/state/openchrome are kept.
# Honors the same OPENCHROME_BIN_DIR and OPENCHROME_EXTENSION_DIR as install.sh.
set -eu

BIN_DIR="${OPENCHROME_BIN_DIR:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
EXT_DIR="${OPENCHROME_EXTENSION_DIR:-$DATA_HOME/openchrome/extension}"

if [ -x "$BIN_DIR/openchrome" ]; then
  "$BIN_DIR/openchrome" uninstall --browser all >/dev/null || echo "warning: could not unregister the native messaging host" >&2
  rm -f "$BIN_DIR/openchrome"
  echo "Removed $BIN_DIR/openchrome"
else
  echo "No program at $BIN_DIR/openchrome"
fi
if [ -d "$EXT_DIR" ]; then
  rm -rf "$EXT_DIR"
  rmdir "$(dirname "$EXT_DIR")" 2>/dev/null || true
  echo "Removed $EXT_DIR"
fi
echo "Finally, remove OpenChrome from chrome://extensions and the \"openchrome\" entry from your opencode.json."
