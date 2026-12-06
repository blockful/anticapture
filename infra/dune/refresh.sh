#!/usr/bin/env bash
# Runs the Dune queries the Anticapture API reads, one at a time, and waits for
# each to finish. The API then reads the new rows from GET /query/{id}/results.
#
# Dune's scheduler only offers minute, hourly (1 to 12 h), daily and weekly
# runs, so .github/workflows/dune-refresh.yaml calls this script instead: every
# 2 days for the ENS revenue set, on the 1st and 15th for the Shutter treasury.
# Costs and consumers of each query: infra/dune/README.md.
#
# Usage: DUNE_API_KEY=... infra/dune/refresh.sh ens-revenue
#        DUNE_API_KEY=... infra/dune/refresh.sh shutter-treasury
#        DUNE_API_KEY=... infra/dune/refresh.sh <query id>...
set -euo pipefail

API="https://api.dune.com/api/v1"
POLL_SECONDS="${POLL_SECONDS:-15}"
# Per query. revenue_totals, the slowest, takes about 2 minutes.
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-1800}"

case "${1:-}" in
  ens-revenue)
    # revenue_totals, actions, new_wallets, active_names, renewal_funnel,
    # renewal_tenure, ensv2_daily, revenue by category.
    ids=(9152944 9152945 9152946 9152947 9152948 9152949 9155159 9154590)
    ;;
  shutter-treasury)
    ids=(9154598)
    ;;
  "")
    echo "usage: $0 ens-revenue | shutter-treasury | <query id>..." >&2
    exit 2
    ;;
  *)
    for id in "$@"; do
      [[ $id =~ ^[0-9]+$ ]] || { echo "not a query id: $id" >&2; exit 2; }
    done
    ids=("$@")
    ;;
esac

: "${DUNE_API_KEY:?DUNE_API_KEY is not set}"

# Prints the execution id. Retries only a 429, which Dune answers before it
# queues anything, so a retry can never start the same query twice.
execute() {
  local id=$1 attempt response code
  for attempt in 1 2 3; do
    if ! response=$(curl -sS -X POST "$API/query/$id/execute" \
      -H "X-Dune-Api-Key: $DUNE_API_KEY" \
      -H "Content-Type: application/json" \
      -d '{"performance":"medium"}' \
      -w $'\n%{http_code}'); then
      echo "query $id: execute request failed" >&2
      return 1
    fi
    code=${response##*$'\n'}
    response=${response%$'\n'*}
    if [[ $code == 200 ]]; then
      jq -er '.execution_id' <<<"$response"
      return
    fi
    if [[ $code == 429 && $attempt -lt 3 ]]; then
      sleep $((attempt * 30))
      continue
    fi
    echo "query $id: execute answered HTTP $code: $response" >&2
    return 1
  done
}

wait_for() {
  local id=$1 execution=$2 deadline=$((SECONDS + TIMEOUT_SECONDS)) status state
  while ((SECONDS < deadline)); do
    sleep "$POLL_SECONDS"
    # A failed poll is retried on the next tick; it never re-runs the query.
    status=$(curl -sS "$API/execution/$execution/status" \
      -H "X-Dune-Api-Key: $DUNE_API_KEY") || continue
    state=$(jq -r '.state // empty' <<<"$status" 2>/dev/null) || continue
    case $state in
      QUERY_STATE_COMPLETED)
        echo "query $id: completed, execution $execution, ended $(jq -r '.execution_ended_at // "?"' <<<"$status")"
        return
        ;;
      QUERY_STATE_PENDING | QUERY_STATE_EXECUTING | "") ;;
      *)
        echo "query $id: $state, execution $execution: $(jq -c '.error // empty' <<<"$status")" >&2
        return 1
        ;;
    esac
  done
  echo "query $id: not finished after ${TIMEOUT_SECONDS}s, execution $execution" >&2
  return 1
}

failed=()
for id in "${ids[@]}"; do
  if execution=$(execute "$id") && wait_for "$id" "$execution"; then
    continue
  fi
  failed+=("$id")
done

if ((${#failed[@]})); then
  echo "::error::Dune queries that did not refresh: ${failed[*]}" >&2
  exit 1
fi
