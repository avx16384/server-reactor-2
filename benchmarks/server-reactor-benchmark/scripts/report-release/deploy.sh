#!/usr/bin/env sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
APP_NAME=${APP_NAME:-server-reactor-benchmark-report}
HOST=${HOST:-0.0.0.0}
PORT=${PORT:-4813}
DATA=${DATA:-all}
SERVICE_MODE=${SERVICE_MODE:-auto}
NODE_VERSION=${NODE_VERSION:-24.12.0}
AUTO_INSTALL_NODE=${AUTO_INSTALL_NODE:-1}
AUTO_INSTALL_DEPS=${AUTO_INSTALL_DEPS:-1}
STATE_DIR=${XDG_STATE_HOME:-"$HOME/.local/state"}/$APP_NAME
PID_FILE="$STATE_DIR/server.pid"
LOG_FILE="$STATE_DIR/server.log"
SERVICE_DIR=${XDG_CONFIG_HOME:-"$HOME/.config"}/systemd/user
SERVICE_FILE="$SERVICE_DIR/$APP_NAME.service"

usage() {
  cat <<EOF
Usage:
  ./deploy.sh run
  PORT=8080 ./deploy.sh deploy
  ./deploy.sh undeploy
  ./deploy.sh status

Environment:
  HOST=0.0.0.0          Listen host. Use HOST=127.0.0.1 for local-only access.
  PORT=4813             Listen port.
  DATA=all              all, core, or a JSON file path.
  SERVICE_MODE=auto     auto, systemd, or pid.
  NODE_VERSION=24.12.0  Node version installed through Volta when needed.
  AUTO_INSTALL_NODE=1   Install Volta/Node automatically when node is missing or wrong.
  AUTO_INSTALL_DEPS=1   Run npm install --omit=dev when node_modules is missing.
EOF
}

json_path() {
  case "$DATA" in
    all) printf '%s\n' "$ROOT_DIR/results/all-runtime-benchmark-results.json" ;;
    core) printf '%s\n' "$ROOT_DIR/results/core-benchmark-results.json" ;;
    *) printf '%s\n' "$DATA" ;;
  esac
}

check_node() {
  if command -v node >/dev/null 2>&1; then
    NODE_MAJOR=$(node -p "Number(process.versions.node.split('.')[0])")
    if [ "$NODE_MAJOR" -eq 24 ]; then
      return
    fi
  fi

  if [ "$AUTO_INSTALL_NODE" != "1" ]; then
    if command -v node >/dev/null 2>&1; then
      echo "Node.js 24.x is required. Current version: $(node -v)" >&2
    else
      echo "Node.js 24.x is required, but node was not found in PATH." >&2
    fi
    exit 1
  fi

  install_node_with_volta
}

load_volta_env() {
  export VOLTA_HOME=${VOLTA_HOME:-"$HOME/.volta"}
  export PATH="$VOLTA_HOME/bin:$PATH"
}

install_node_with_volta() {
  load_volta_env
  if ! command -v volta >/dev/null 2>&1; then
    if ! command -v curl >/dev/null 2>&1; then
      echo "curl is required to install Volta automatically." >&2
      exit 1
    fi
    echo "Installing Volta for Node.js runtime management..."
    curl https://get.volta.sh | bash
    load_volta_env
  fi

  echo "Installing Node.js $NODE_VERSION through Volta..."
  volta install "node@$NODE_VERSION"
  load_volta_env

  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js install failed: node is still not in PATH." >&2
    exit 1
  fi
  NODE_MAJOR=$(node -p "Number(process.versions.node.split('.')[0])")
  if [ "$NODE_MAJOR" -ne 24 ]; then
    echo "Node.js 24.x is required. Current version after install: $(node -v)" >&2
    exit 1
  fi
}

install_deps() {
  [ "$AUTO_INSTALL_DEPS" = "1" ] || return 0
  [ -f "$ROOT_DIR/package.json" ] || return
  if [ -d "$ROOT_DIR/node_modules" ]; then
    return
  fi
  if ! command -v npm >/dev/null 2>&1; then
    echo "npm was not found after Node setup." >&2
    exit 1
  fi
  echo "Installing package dependencies if any..."
  (cd "$ROOT_DIR" && npm install --omit=dev)
}

run_server() {
  check_node
  install_deps
  JSON_PATH=$(json_path)
  URL_HOST=$HOST
  if [ "$URL_HOST" = "0.0.0.0" ]; then URL_HOST=127.0.0.1; fi
  echo "Starting server-reactor benchmark report"
  echo "Data: $JSON_PATH"
  echo "URL:  http://$URL_HOST:$PORT/runtime-compare"
  exec node "$ROOT_DIR/report-server.mjs" "$JSON_PATH" --host "$HOST" --port "$PORT"
}

have_systemd_user() {
  command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1
}

deploy_systemd() {
  check_node
  install_deps
  mkdir -p "$SERVICE_DIR"
  NODE_BIN=$(command -v node)
  JSON_PATH=$(json_path)
  cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=Server Reactor Benchmark Report
After=network.target

[Service]
Type=simple
WorkingDirectory=$ROOT_DIR
ExecStart=$NODE_BIN $ROOT_DIR/report-server.mjs $JSON_PATH --host $HOST --port $PORT
Restart=on-failure
RestartSec=2
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now "$APP_NAME.service"
  URL_HOST=$HOST
  if [ "$URL_HOST" = "0.0.0.0" ]; then URL_HOST=127.0.0.1; fi
  echo "Deployed user service: $APP_NAME.service"
  echo "URL: http://$URL_HOST:$PORT/runtime-compare"
}

is_pid_running() {
  [ -f "$PID_FILE" ] || return 1
  PID=$(cat "$PID_FILE" 2>/dev/null || true)
  [ -n "$PID" ] || return 1
  kill -0 "$PID" 2>/dev/null
}

deploy_pid() {
  check_node
  install_deps
  mkdir -p "$STATE_DIR"
  if is_pid_running; then
    echo "Already running with pid $(cat "$PID_FILE")."
    echo "URL: http://$HOST:$PORT/runtime-compare"
    return
  fi
  JSON_PATH=$(json_path)
  URL_HOST=$HOST
  if [ "$URL_HOST" = "0.0.0.0" ]; then URL_HOST=127.0.0.1; fi
  if command -v setsid >/dev/null 2>&1; then
    setsid node "$ROOT_DIR/report-server.mjs" "$JSON_PATH" --host "$HOST" --port "$PORT" >"$LOG_FILE" 2>&1 < /dev/null &
  else
    nohup node "$ROOT_DIR/report-server.mjs" "$JSON_PATH" --host "$HOST" --port "$PORT" >"$LOG_FILE" 2>&1 < /dev/null &
  fi
  echo $! > "$PID_FILE"
  READY=0
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if is_pid_running && curl -fsS "http://$URL_HOST:$PORT/data" >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 1
  done
  if [ "$READY" -eq 1 ]; then
    echo "Deployed background process with pid $(cat "$PID_FILE")."
    echo "URL: http://$URL_HOST:$PORT/runtime-compare"
    echo "Log: $LOG_FILE"
  else
    undeploy_pid >/dev/null 2>&1 || true
    echo "Failed to start. Log:" >&2
    tail -50 "$LOG_FILE" >&2 || true
    exit 1
  fi
}

deploy() {
  case "$SERVICE_MODE" in
    systemd) deploy_systemd ;;
    pid) deploy_pid ;;
    auto)
      if have_systemd_user; then deploy_systemd; else deploy_pid; fi
      ;;
    *)
      echo "Unknown SERVICE_MODE: $SERVICE_MODE" >&2
      exit 1
      ;;
  esac
}

undeploy_systemd() {
  if command -v systemctl >/dev/null 2>&1 && [ -f "$SERVICE_FILE" ]; then
    systemctl --user disable --now "$APP_NAME.service" >/dev/null 2>&1 || true
    rm -f "$SERVICE_FILE"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    echo "Removed user service: $APP_NAME.service"
  fi
}

undeploy_pid() {
  if is_pid_running; then
    PID=$(cat "$PID_FILE")
    kill "-$PID" 2>/dev/null || kill "$PID" 2>/dev/null || true
    for _ in 1 2 3 4 5; do
      kill -0 "$PID" 2>/dev/null || break
      sleep 1
    done
    kill -9 "-$PID" 2>/dev/null || kill -9 "$PID" 2>/dev/null || true
    echo "Stopped background process: $PID"
  fi
  rm -f "$PID_FILE"
}

undeploy() {
  undeploy_systemd
  undeploy_pid
}

status() {
  if command -v systemctl >/dev/null 2>&1 && [ -f "$SERVICE_FILE" ]; then
    systemctl --user --no-pager status "$APP_NAME.service" || true
  elif is_pid_running; then
    URL_HOST=$HOST
    if [ "$URL_HOST" = "0.0.0.0" ]; then URL_HOST=127.0.0.1; fi
    echo "Running with pid $(cat "$PID_FILE")."
    echo "URL: http://$URL_HOST:$PORT/runtime-compare"
    echo "Log: $LOG_FILE"
  else
    echo "Not running."
  fi
}

case "${1:-run}" in
  run) run_server ;;
  deploy) deploy ;;
  undeploy|remove|stop) undeploy ;;
  status) status ;;
  help|-h|--help) usage ;;
  *)
    usage >&2
    exit 1
    ;;
esac
