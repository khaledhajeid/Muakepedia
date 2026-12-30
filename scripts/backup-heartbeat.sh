#!/usr/bin/env bash
# Tells Sentry how the nightly backup went (P5-07; docs/OPERATIONS.md, "Monitoring").
#
#   scripts/backup-heartbeat.sh ok|error
#
# A failed run emails by itself; this is for the run that never starts, which nobody would
# notice. Sentry warns when no word came by the deadline below. The monitor is created by the
# first call. Without SENTRY_DSN it does nothing, and it never fails the backup.
set -euo pipefail

status=${1:?ok or error}
if [ -z "${SENTRY_DSN:-}" ]; then
  echo 'SENTRY_DSN is not set: no heartbeat sent.'
  exit 0
fi

# https://<key>@<host>/<project>
[[ $SENTRY_DSN =~ ^(https?)://([^@:/]+)@([^/]+)/([0-9]+)$ ]] || {
  echo '::warning::SENTRY_DSN is not a DSN: no heartbeat sent.'
  exit 0
}
url="${BASH_REMATCH[1]}://${BASH_REMATCH[3]}/api/${BASH_REMATCH[4]}/cron/nightly-backup/${BASH_REMATCH[2]}/"

# The schedule is backup.yml's. GitHub has started it seven hours late: allow twelve.
body='{"status":"'$status'","monitor_config":{"schedule":{"type":"crontab","value":"37 1 * * *"},"timezone":"UTC","checkin_margin":720,"max_runtime":30,"failure_issue_threshold":1,"recovery_threshold":1}}'
if curl -sS --fail --max-time 20 --retry 3 -o /dev/null -X POST -H 'Content-Type: application/json' -d "$body" "$url"; then
  echo "Heartbeat sent: $status"
else
  echo '::warning::The heartbeat was not sent; the backup itself is not affected.'
fi
