#!/usr/bin/env bash
# Builds dist/bugpatch_<version>_all.deb (needs dpkg-deb; runs in CI on Ubuntu).
# Install with:  sudo apt install ./bugpatch_<version>_all.deb   (needs Node.js >= 18)
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
LIB="$STAGE/usr/lib/bugpatch"
mkdir -p "$LIB" "$STAGE/usr/bin" "$STAGE/usr/share/man/man1" "$STAGE/usr/share/doc/bugpatch" "$STAGE/DEBIAN"
cp -R bin src package.json README.md LICENSE NOTICE "$LIB/"
ln -s ../lib/bugpatch/bin/bugpatch.mjs "$STAGE/usr/bin/bugpatch"
gzip -9n -c man/bugpatch.1 > "$STAGE/usr/share/man/man1/bugpatch.1.gz"
cp LICENSE "$STAGE/usr/share/doc/bugpatch/copyright"
cat > "$STAGE/DEBIAN/control" <<CONTROL
Package: bugpatch
Version: $VERSION
Section: games
Priority: optional
Architecture: all
Depends: nodejs (>= 18)
Maintainer: bugpatch maintainers <https://github.com/gauravgupta2299/bugpatch-game/issues>
Homepage: https://github.com/gauravgupta2299/bugpatch-game
Description: endless garden flyer your coding agent grows
 A small terminal (and browser) game to play while Claude Code, Codex or other
 coding agents work, or while you wait for your usage limit to reset. It reads
 agent session logs read-only and grows a pixel garden from your agent's work.
CONTROL
mkdir -p dist
dpkg-deb --root-owner-group --build "$STAGE" "dist/bugpatch_${VERSION}_all.deb"
echo "dist/bugpatch_${VERSION}_all.deb"
