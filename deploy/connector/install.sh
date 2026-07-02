#!/usr/bin/env bash
#
# Hermes Companion — conector (macOS / Linux)
# ------------------------------------------------------------------------------
# Roda na MÁQUINA onde o seu Hermes já está instalado. Ele:
#   1. garante o API server oficial do Hermes ligado (gera uma chave forte);
#   2. sobe um túnel de saída (cloudflared) — sem conta, sem login;
#   3. mostra um QR pra você parear no app Hermes Companion.
#
# Nada disso passa por servidor nosso: o app fala DIRETO com o seu Hermes.
# O QR é um SEGREDO (dá acesso ao seu agente) — não compartilhe.
#
# Uso:
#   ./install.sh                 # fluxo padrão (túnel anônimo + QR)
#   ./install.sh --named         # túnel fixo (pede sua conta Cloudflare grátis)
#   ./install.sh --install-service  # mantém o túnel no ar no boot
#   ./install.sh --port 8642     # porta do API server (padrão 8642)
# ------------------------------------------------------------------------------
set -euo pipefail

SCHEME="hermes-agent"
API_PORT="${HERMES_API_PORT:-8642}"
HERMES_HOME="${HERMES_HOME:-$HOME/.hermes}"
ENV_FILE="$HERMES_HOME/.env"
CONNECTOR_DIR="${HERMES_CONNECTOR_DIR:-$HOME/.hermes-connector}"
TUNNEL_LOG="$CONNECTOR_DIR/tunnel.log"
NAMED=0
INSTALL_SERVICE=0
PROFILE_NAME="${HERMES_PROFILE_NAME:-$(hostname 2>/dev/null || echo Hermes)}"

log()  { printf '\033[36m[hermes]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[hermes]\033[0m %s\n' "$*" >&2; }
err()  { printf '\033[31m[hermes]\033[0m %s\n' "$*" >&2; }

while [ $# -gt 0 ]; do
  case "$1" in
    --named) NAMED=1 ;;
    --install-service) INSTALL_SERVICE=1 ;;
    --port) API_PORT="$2"; shift ;;
    --name) PROFILE_NAME="$2"; shift ;;
    -h|--help) grep '^#' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) warn "Opcao desconhecida: $1" ;;
  esac
  shift
done

mkdir -p "$CONNECTOR_DIR" "$HERMES_HOME"

# ── 1. chave + flags no .env do Hermes ────────────────────────────────────────
gen_key() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
  else
    head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n'
  fi
}

read_env() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }

upsert_env() {
  local key="$1" val="$2"
  touch "$ENV_FILE"
  if grep -qE "^${key}=" "$ENV_FILE" 2>/dev/null; then
    grep -vE "^${key}=" "$ENV_FILE" > "$ENV_FILE.tmp" && mv "$ENV_FILE.tmp" "$ENV_FILE"
  fi
  printf '%s=%s\n' "$key" "$val" >> "$ENV_FILE"
}

ensure_env() {
  local key
  key="$(read_env API_SERVER_KEY)"
  if [ -z "$key" ] || [ "${#key}" -lt 24 ]; then
    key="$(gen_key)"
    upsert_env API_SERVER_KEY "$key"
    log "Chave de acesso (API_SERVER_KEY) gerada."
    KEY_IS_NEW=1
  else
    log "Reusando a API_SERVER_KEY existente."
    KEY_IS_NEW=0
  fi
  upsert_env API_SERVER_ENABLED true
  API_KEY="$key"
}

# ── 2. garantir o API server no ar ────────────────────────────────────────────
health_ok() { curl -fsS "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1; }

ensure_gateway() {
  if health_ok; then
    log "API server respondendo em 127.0.0.1:$API_PORT."
    [ "${KEY_IS_NEW:-0}" = "1" ] && warn "Chave nova gerada — reinicie o Hermes se a conexao falhar."
    return
  fi
  if command -v hermes >/dev/null 2>&1; then
    log "Iniciando 'hermes gateway'..."
    nohup hermes gateway >"$CONNECTOR_DIR/hermes.log" 2>&1 &
    local i
    for i in $(seq 1 25); do health_ok && break; sleep 1; done
    health_ok || warn "Nao consegui confirmar o API server. Veja $CONNECTOR_DIR/hermes.log"
  else
    warn "Comando 'hermes' nao encontrado. Inicie seu Hermes (API server :$API_PORT) e rode de novo."
  fi
}

# ── 3. cloudflared ────────────────────────────────────────────────────────────
CF_BIN=""
ensure_cloudflared() {
  if command -v cloudflared >/dev/null 2>&1; then
    CF_BIN="$(command -v cloudflared)"; return
  fi
  if [ -x "$CONNECTOR_DIR/cloudflared" ]; then
    CF_BIN="$CONNECTOR_DIR/cloudflared"; return
  fi
  local os arch url
  os="$(uname -s)"; arch="$(uname -m)"
  case "$arch" in x86_64|amd64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; esac
  case "$os" in
    Darwin)
      url="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${arch}.tgz"
      log "Baixando cloudflared (macOS/${arch})..."
      curl -fsSL "$url" -o "$CONNECTOR_DIR/cf.tgz"
      tar -xzf "$CONNECTOR_DIR/cf.tgz" -C "$CONNECTOR_DIR"
      rm -f "$CONNECTOR_DIR/cf.tgz"
      ;;
    Linux)
      url="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}"
      log "Baixando cloudflared (Linux/${arch})..."
      curl -fsSL "$url" -o "$CONNECTOR_DIR/cloudflared"
      ;;
    *) err "SO nao suportado: $os. Instale o cloudflared manualmente."; exit 1 ;;
  esac
  chmod +x "$CONNECTOR_DIR/cloudflared"
  CF_BIN="$CONNECTOR_DIR/cloudflared"
}

# ── 4. túnel ──────────────────────────────────────────────────────────────────
start_quick_tunnel() {
  : > "$TUNNEL_LOG"
  nohup "$CF_BIN" tunnel --url "http://127.0.0.1:$API_PORT" --no-autoupdate \
    >"$TUNNEL_LOG" 2>&1 &
  echo $! > "$CONNECTOR_DIR/tunnel.pid"
  local i
  for i in $(seq 1 30); do
    PUBLIC_URL="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -1 || true)"
    [ -n "${PUBLIC_URL:-}" ] && return 0
    sleep 1
  done
  err "Nao consegui obter a URL do tunel. Veja $TUNNEL_LOG"
  exit 1
}

named_tunnel_hint() {
  cat <<EOF

Para uma URL FIXA (nao muda quando a maquina reinicia), use sua conta Cloudflare gratuita:
  1. ${CF_BIN} tunnel login
  2. ${CF_BIN} tunnel create hermes
  3. ${CF_BIN} tunnel route dns hermes hermes.SEU-DOMINIO
  4. ${CF_BIN} tunnel run --url http://127.0.0.1:${API_PORT} hermes
Depois rode este script com a URL fixa em HERMES_PUBLIC_URL=... para gerar o QR.
EOF
}

# ── 5. QR + deep link ─────────────────────────────────────────────────────────
urlencode() {
  local s="$1" out="" i c
  for (( i=0; i<${#s}; i++ )); do
    c="${s:$i:1}"
    case "$c" in
      [a-zA-Z0-9.~_-]) out+="$c" ;;
      *) out+=$(printf '%%%02X' "'$c") ;;
    esac
  done
  printf '%s' "$out"
}

show_pairing() {
  local link
  link="${SCHEME}://pair?v=1&u=$(urlencode "$PUBLIC_URL")&k=$(urlencode "$API_KEY")&n=$(urlencode "$PROFILE_NAME")"
  echo
  log "Hermes pronto para parear:"
  echo "    URL:   $PUBLIC_URL"
  echo "    Chave: $API_KEY"
  echo
  if command -v qrencode >/dev/null 2>&1; then
    qrencode -t ANSIUTF8 "$link"
    echo
    log "Abra o app Hermes Companion → Escanear QR Code."
  else
    warn "Instale 'qrencode' para ver o QR (brew install qrencode / apt install qrencode)."
    log "Sem QR: no app, toque em 'inserir manualmente' e cole a URL e a Chave acima."
  fi
  echo "    (deep link: $link)"
}

# ── 6. serviço de boot ────────────────────────────────────────────────────────
install_service() {
  local os; os="$(uname -s)"
  if [ "$os" = "Darwin" ]; then
    local plist="$HOME/Library/LaunchAgents/app.hermes.connector.plist"
    cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>app.hermes.connector</string>
  <key>ProgramArguments</key>
  <array>
    <string>${CF_BIN}</string><string>tunnel</string>
    <string>--url</string><string>http://127.0.0.1:${API_PORT}</string>
    <string>--no-autoupdate</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${TUNNEL_LOG}</string>
  <key>StandardErrorPath</key><string>${TUNNEL_LOG}</string>
</dict></plist>
EOF
    launchctl unload "$plist" 2>/dev/null || true
    launchctl load "$plist"
    log "Servico launchd instalado (sobe no login). Nota: tunel anonimo muda a URL a cada restart — re-escaneie o QR ou use --named."
  elif [ "$os" = "Linux" ]; then
    local unit="$HOME/.config/systemd/user/hermes-connector.service"
    mkdir -p "$(dirname "$unit")"
    cat > "$unit" <<EOF
[Unit]
Description=Hermes Companion connector (cloudflared tunnel)
After=network-online.target

[Service]
ExecStart=${CF_BIN} tunnel --url http://127.0.0.1:${API_PORT} --no-autoupdate
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload || true
    systemctl --user enable --now hermes-connector.service || true
    loginctl enable-linger "$USER" >/dev/null 2>&1 || true
    log "Servico systemd (--user) instalado. Nota: tunel anonimo muda a URL a cada restart — use --named para URL fixa."
  else
    warn "Servico de boot nao suportado neste SO."
  fi
}

# ── main ──────────────────────────────────────────────────────────────────────
log "Configurando o conector do Hermes (porta $API_PORT)…"
ensure_env
ensure_gateway
ensure_cloudflared

if [ -n "${HERMES_PUBLIC_URL:-}" ]; then
  PUBLIC_URL="${HERMES_PUBLIC_URL%/}"
  log "Usando URL fixa fornecida: $PUBLIC_URL"
elif [ "$NAMED" = "1" ]; then
  named_tunnel_hint
  exit 0
else
  start_quick_tunnel
fi

show_pairing
[ "$INSTALL_SERVICE" = "1" ] && install_service
echo
log "Pronto. Deixe este terminal aberto (ou use --install-service para rodar no boot)."
