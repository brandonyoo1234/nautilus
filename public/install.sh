#!/usr/bin/env bash
set -euo pipefail

APP_URL="${NAUTILUS_URL:-https://nautilus-zeta-steel.vercel.app}"
RELAY_URL="${NAUTILUS_RELAY_URL:-https://nautilus-local-relay.nautilus-local-relay.workers.dev}"
INSTALL_DIR="${NAUTILUS_INSTALL_DIR:-$HOME/.nautilus}"
RAW_BASE="$APP_URL"

mkdir -p "$INSTALL_DIR"
curl -fsSL "$RAW_BASE/nautilus-companion.mjs" -o "$INSTALL_DIR/nautilus-companion.mjs"
chmod 700 "$INSTALL_DIR/nautilus-companion.mjs"

printf '\nNautilus desktop companion\n\n'
read -r -p 'Pairing token: ' PAIRING_TOKEN </dev/tty
read -r -p 'Project folder: ' PROJECT_ROOT </dev/tty
if command -v claude >/dev/null 2>&1; then
  AGENT='claude'
  printf 'Found Claude Code; using your local Claude subscription.\n'
elif command -v codex >/dev/null 2>&1; then
  AGENT='codex'
  printf 'Found Codex CLI; using your local Codex subscription.\n'
else
  read -r -p 'Agent command (claude/codex): ' AGENT </dev/tty
  AGENT="${AGENT:-claude}"
fi

cat > "$INSTALL_DIR/start.sh" <<EOF
#!/usr/bin/env bash
NAUTILUS_URL='$APP_URL' \\
NAUTILUS_RELAY_URL='$RELAY_URL' \\
NAUTILUS_PAIRING_TOKEN='$PAIRING_TOKEN' \\
NAUTILUS_ROOT='${PROJECT_ROOT}' \\
NAUTILUS_AGENT='${AGENT}' \\
node '$INSTALL_DIR/nautilus-companion.mjs'
EOF
chmod 700 "$INSTALL_DIR/start.sh"

printf '\nInstalled. Start it with:\n  %s/start.sh\n\n' "$INSTALL_DIR"
