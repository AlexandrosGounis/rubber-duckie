#!/bin/sh
# Apps opened from the Dock get a bare PATH, so look for Node where the usual
# installers put it.
dir=$(cd "$(dirname "$0")" && pwd)
export DUCKIE_MAC_INPUT="$dir/mac_input.node" DUCKIE_POINTER="$dir/pointer_overlay"

for node in "$DUCKIE_NODE" "$(command -v node)" /opt/homebrew/bin/node /usr/local/bin/node \
  "$HOME/.volta/bin/node" "$HOME/.local/share/mise/shims/node" "$HOME/.asdf/shims/node" \
  "$HOME"/.nvm/versions/node/*/bin/node \
  "$HOME/Library/Application Support/fnm/node-versions"/*/installation/bin/node; do
  [ -x "$node" ] || continue
  "$node" -e 'process.exit(parseInt(process.versions.node) < 18 ? 1 : 0)' </dev/null 2>/dev/null &&
    exec "$node" "$dir/index.cjs"
done

echo "Rubber Duckie needs Node 18 or later: https://nodejs.org" >&2
exit 1
