#!/usr/bin/env bash
# Builds release artifacts into dist/:
#   openchrome-<version>-<os>-<arch>[.exe]   CLI / MCP server / native host
#   openchrome-extension-<version>.zip        unpacked-extension build (pinned dev ID)
#   openchrome-extension-store-<version>.zip  Chrome Web Store upload (no "key")
#   SHA256SUMS
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-$(node -p "require('./apps/extension/manifest.json').version")}"
OUT=dist
rm -rf "$OUT"
mkdir -p "$OUT"

echo "Building OpenChrome $VERSION"
for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64 windows/arm64; do
  os="${target%/*}"
  arch="${target#*/}"
  ext=""
  [ "$os" = "windows" ] && ext=".exe"
  echo "  go build $os/$arch"
  CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" go build -trimpath \
    -ldflags "-s -w -X openchrome/internal/version.Current=$VERSION" \
    -o "$OUT/openchrome-$VERSION-$os-$arch$ext" ./cmd/openchrome
done

echo "  extension"
pnpm --dir apps/extension build >/dev/null
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync('apps/extension/dist/manifest.json', 'utf8'));
if (m.version !== '$VERSION') { console.error('manifest version ' + m.version + ' != $VERSION'); process.exit(1) }
"
(cd apps/extension/dist && zip -qr "../../../$OUT/openchrome-extension-$VERSION.zip" .)

STORE=$(mktemp -d)
cp -r apps/extension/dist/. "$STORE/"
node -e "
const fs = require('fs');
const p = '$STORE/manifest.json';
const m = JSON.parse(fs.readFileSync(p, 'utf8'));
delete m.key;
fs.writeFileSync(p, JSON.stringify(m, null, 2));
"
(cd "$STORE" && zip -qr "$OLDPWD/$OUT/openchrome-extension-store-$VERSION.zip" .)
rm -rf "$STORE"

(cd "$OUT" && sha256sum * > SHA256SUMS)
echo "Artifacts in $OUT/:"
ls -1 "$OUT"
