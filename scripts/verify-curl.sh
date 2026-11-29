#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd "$script_dir/.." && pwd)
port="${PORT:-3210}"
evidence_file="$repo_dir/evidence/curl-transcript.txt"
server_log=$(mktemp)

cleanup() {
  if [[ -n "${server_pid:-}" ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -f "$server_log"
}
trap cleanup EXIT

mkdir -p "$repo_dir/evidence"
cd "$repo_dir"
PORT="$port" node src/server.js >"$server_log" 2>&1 &
server_pid=$!

for _ in {1..30}; do
  if curl -fsS "http://127.0.0.1:$port/v1/monitoring/alerts" >/dev/null 2>&1; then break; fi
  sleep 0.1
done

if ! kill -0 "$server_pid" 2>/dev/null; then
  cat "$server_log" >&2
  exit 1
fi

timestamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)
{
  echo "# curl verification run at $timestamp"
  echo "# Server: http://127.0.0.1:$port"
} >"$evidence_file"

perform() {
  local label=$1
  shift
  printf '\n>>> %s\n' "$label" >>"$evidence_file"
  curl -sS -i "$@" >>"$evidence_file"
  printf '\n' >>"$evidence_file"
}

perform 'PUT threshold configuration (created)' \
  -X PUT "http://127.0.0.1:$port/v1/monitoring/services/checkout-api/thresholds" \
  -H 'content-type: application/json' \
  --data '{"latencyMs":250,"errorRate":2}'

perform 'POST metric exactly at threshold (edge case: no alert)' \
  -X POST "http://127.0.0.1:$port/v1/monitoring/metrics" \
  -H 'content-type: application/json' \
  --data "{\"service\":\"checkout-api\",\"timestamp\":\"$timestamp\",\"latencyMs\":250,\"errorRate\":2}"

perform 'POST metric over latency threshold (alert created)' \
  -X POST "http://127.0.0.1:$port/v1/monitoring/metrics" \
  -H 'content-type: application/json' \
  --data "{\"service\":\"checkout-api\",\"timestamp\":\"$timestamp\",\"latencyMs\":251,\"errorRate\":1.5}"

perform 'GET dashboard summary' \
  "http://127.0.0.1:$port/v1/monitoring/services/checkout-api/summary?windowMinutes=60"

perform 'GET open alerts' \
  "http://127.0.0.1:$port/v1/monitoring/alerts?service=checkout-api&status=open"

perform 'POST invalid metric (documented error response)' \
  -X POST "http://127.0.0.1:$port/v1/monitoring/metrics" \
  -H 'content-type: application/json' \
  --data '{"service":"Checkout API","timestamp":"bad-date","latencyMs":-1,"errorRate":101}'

cat "$evidence_file"
