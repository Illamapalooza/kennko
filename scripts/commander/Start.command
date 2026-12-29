#!/bin/zsh
set -e
cd "${0:A:h}/../.."
if ! command -v node >/dev/null && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  source "$HOME/.nvm/nvm.sh"
fi
echo "Kennko Commander • Keep this window open. Control-C stops the room."
exec node scripts/commander/server.mjs --open
