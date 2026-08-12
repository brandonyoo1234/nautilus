#!/usr/bin/env bash
set -euo pipefail

APP_URL="${NAUTILUS_URL:-https://nautilus-zeta-steel.vercel.app}"
RELAY_URL="${NAUTILUS_RELAY_URL:-https://nautilus-local-relay.nautilus-local-relay.workers.dev}"
INSTALL_DIR="${NAUTILUS_INSTALL_DIR:-$HOME/.nautilus}"
RAW_BASE="https://raw.githubusercontent.com/brandonyoo1234/nautilus/main"

mkdir -p "$INSTALL_DIR"
curl -fsSL "$RAW_BASE/companion/nautilus-companion.mjs" -o "$INSTALL_DIR/nautilus-companion.mjs"
chmod 700 "$INSTALL_DIR/nautilus-companion.mjs"

printf '\nNautilus desktop companion\n\n'
read -r -p 'Pairing token: ' PAIRING_TOKEN
read -r -p 'Project folder: ' PROJECT_ROOT
read -r -p 'Agent [claude/codex]: ' AGENT
AGENT="${AGENT:-claude}"

cat > "$INSTALL_DIR/start.sh" <<EOF
#!/usr/bin/env bash
NAUTILUS_URL='$APP_URL' \\
NAUTILUS_RELAY_URL='$RELAY_URL' \\
NAUTILUS_PAIRING_TOKEN='$PAIRING_TOKEN' \\
NAUTILUS_ROOT='$PROJECT_ROOT' \\
NAUTILUS_AGENT='$AGENT' \\
node '$INSTALL_DIR/nautilus-companion.mjs'
EOF
chmod 700 "$INSTALL_DIR/start.sh"

printf '\nInstalled. Start it with:\n  %s/start.sh\n\n' "$INSTALL_DIR"
