#!/bin/sh
# Build the playground module once, with full source identity and served-file hashes.
# Releases stage/test this output; release-site.ts deploys it with cf --prebuilt.
set -eu
site="$(cd "$(dirname "$0")/.." && pwd)"
repo="$(cd "$site/../.." && pwd)"

# build.sh reads the module from the repository's own target/.
unset CARGO_TARGET_DIR
# The wasm32 target is rustup's; a cargo from elsewhere first on the PATH may not have it.
if command -v rustup >/dev/null 2>&1; then
  PATH="$(dirname "$(rustup which cargo)"):$PATH"
fi
PATH="$PATH:$HOME/.cargo/bin"
export PATH

sh "$repo/crates/spock_wasm/build.sh"

out="$site/public/try/pkg"
rm -rf "$out"
mkdir -p "$out"
# The page's script imports spock.js, which imports spock_wasm.js; the raw bindings' types and
# package.json aren't needed.
cp "$repo/crates/spock_wasm/pkg/spock.js" "$repo/crates/spock_wasm/pkg/spock_wasm.js" \
  "$repo/crates/spock_wasm/pkg/spock_wasm_bg.wasm" "$out/"
bun "$site/scripts/wasm-metadata.ts"
echo "wasm.sh: $(wc -c < "$out/spock_wasm_bg.wasm" | tr -d ' ') bytes of wasm in $out; identity and hashes in build.json"
