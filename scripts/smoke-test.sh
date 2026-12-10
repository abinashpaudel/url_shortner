#!/usr/bin/env bash
# End-to-end smoke test against a running deployment (or the local dev server).
#
# Usage:
#   BASE=https://abc123.execute-api.us-west-2.amazonaws.com API_KEY=... scripts/smoke-test.sh
#
# It creates one link, follows it, reads its analytics, deletes it, and checks the main
# error paths. It leaves the test link deleted; its click event remains in url-analytics
# (deleting a link does not delete its analytics, see DESIGN.md 3.4).
set -euo pipefail

: "${BASE:?Set BASE to the API base URL}"
: "${API_KEY:?Set API_KEY to the x-api-key value}"
BASE="${BASE%/}"

pass=0
fail=0
check() { # name expected actual
  if [[ "$2" == "$3" ]]; then
    printf '  PASS  %-55s %s\n' "$1" "$3"
    pass=$((pass + 1))
  else
    printf '  FAIL  %-55s expected %s, got %s\n' "$1" "$2" "$3"
    fail=$((fail + 1))
  fi
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
json() { python3 -c "import sys,json; print(json.load(sys.stdin)$1)"; }

echo "Smoke test against $BASE"

check "GET /health" 200 "$(status "$BASE/health")"

check "POST /api/links without x-api-key -> 403" 403 \
  "$(status -X POST "$BASE/api/links" -H 'content-type: application/json' -d '{"url":"https://example.com"}')"

check "POST /api/links with wrong x-api-key -> 403" 403 \
  "$(status -X POST "$BASE/api/links" -H 'x-api-key: wrong' -H 'content-type: application/json' -d '{"url":"https://example.com"}')"

created=$(curl -s -X POST "$BASE/api/links" -H "x-api-key: $API_KEY" -H 'content-type: application/json' \
  -d '{"url":"https://example.com/smoke-test?x=1"}')
code=$(echo "$created" | json '["code"]')
token=$(echo "$created" | json '["managementToken"]')
short=$(echo "$created" | json '["shortUrl"]')
check "POST /api/links returns a 6-char code" 6 "${#code}"
check "shortUrl uses this deployment's host" "$BASE/$code" "$short"

check "GET /{code} -> 302" 302 "$(status "$BASE/$code")"
check "Location is the original URL" "https://example.com/smoke-test?x=1" \
  "$(curl -s -o /dev/null -w '%{redirect_url}' "$BASE/$code")"
check "Cache-Control on redirect" "no-store" \
  "$(curl -s -D - -o /dev/null "$BASE/$code" | tr -d '\r' | awk -F': ' 'tolower($1)=="cache-control"{print $2}')"

check "analytics without token -> 401" 401 \
  "$(status "$BASE/api/links/$code/analytics" -H "x-api-key: $API_KEY")"
analytics=$(curl -s "$BASE/api/links/$code/analytics" -H "x-api-key: $API_KEY" -H "x-management-token: $token")
check "analytics counts the 3 redirects above" 3 "$(echo "$analytics" | json '["totalClicks"]')"

check "javascript: URL -> 400" 400 \
  "$(status -X POST "$BASE/api/links" -H "x-api-key: $API_KEY" -H 'content-type: application/json' -d '{"url":"javascript:alert(1)"}')"
check "unknown code -> 404" 404 "$(status "$BASE/zzzzzz")"

check "DELETE with wrong token -> 401" 401 \
  "$(status -X DELETE "$BASE/api/links/$code" -H "x-api-key: $API_KEY" -H 'x-management-token: wrong')"
check "DELETE with right token -> 204" 204 \
  "$(status -X DELETE "$BASE/api/links/$code" -H "x-api-key: $API_KEY" -H "x-management-token: $token")"
check "GET /{code} after delete -> 404" 404 "$(status "$BASE/$code")"

echo
echo "$pass passed, $fail failed (test code: $code)"
[[ $fail -eq 0 ]]
