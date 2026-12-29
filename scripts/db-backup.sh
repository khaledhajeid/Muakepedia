#!/usr/bin/env bash
# Database backups (docs/OPERATIONS.md, "Backups"). Needs only Docker, curl and jq.
#
#   scripts/db-backup.sh backup            dump the database to the backup bucket
#   scripts/db-backup.sh restore latest    fetch a backup, restore it, check it row for row
#   scripts/db-backup.sh restore <key>     the same for one backup (nightly/….dump)
#   scripts/db-backup.sh list              the backups there are
#   scripts/db-backup.sh pitr              drill Neon's point-in-time restore on a throwaway branch
#
# Without TARGET_DATABASE_URL, `restore` uses a throwaway Postgres and deletes it: a drill.
# With it, the backup goes into that database, which must be empty.
#
# The repository is public, and so are its logs: print no rows, table sizes or addresses.
set -euo pipefail

AWS_CLI=2.44.10
AWS_IMAGE=
NEON_API=https://console.neon.tech/api/v2
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
CONTAINER=muakepedia-backup-$$
DRILL_BRANCH=

say() { echo "==> $*"; }
fail() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::error::$*"; else echo "error: $*" >&2; fi
  exit 1
}
need() {
  local name
  for name in "$@"; do [ -n "${!name:-}" ] || fail "$name is not set (docs/OPERATIONS.md, Backups)"; done
}

# pull IMAGE…: the first of these addresses that answers. Each registry limits anonymous pulls by
# address, and GitHub's runners share theirs, so any one of them refuses now and then.
pull() {
  local image
  for image in "$@"; do
    if docker image inspect "$image" >/dev/null 2>&1 || docker pull -q "$image" >/dev/null 2>&1; then
      printf '%s' "$image"
      return
    fi
    echo "Could not pull $image" >&2
  done
  return 1
}

cleanup() {
  local code=$?
  docker rm -fv "$CONTAINER" >/dev/null 2>&1 || true
  if [ -n "$DRILL_BRANCH" ]; then
    neon DELETE "/branches/$DRILL_BRANCH" >/dev/null ||
      echo "The drill's Neon branch was not deleted; it expires by itself within the hour." >&2
  fi
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT

# --- Neon ---------------------------------------------------------------

# neon METHOD PATH [JSON]: one call to the project's API. The key goes in through a pipe, so it
# is never in the process list.
neon() {
  local args=(-sS --fail-with-body --max-time 60 -X "$1" -H 'Accept: application/json')
  [ $# -lt 3 ] || args+=(-H 'Content-Type: application/json' -d "$3")
  local answer
  if ! answer=$(printf 'header = "Authorization: Bearer %s"\n' "$NEON_API_KEY" |
    curl -K - "${args[@]}" "$NEON_API/projects/$NEON_PROJECT_ID$2"); then
    echo "Neon refused $1 ${2%%\?*}: $(jq -r '.message? // "no message"' <<<"$answer" 2>/dev/null)" >&2
    return 1
  fi
  printf '%s' "$answer"
}

neon_default_branch() {
  neon GET /branches | jq -er '.branches[] | select(.default) | .id'
}

# neon_url BRANCH: a direct (unpooled) address, as pg_dump needs.
neon_url() {
  local databases name owner url
  databases=$(neon GET "/branches/$1/databases")
  [ "$(jq '.databases | length' <<<"$databases")" = 1 ] || [ -n "${NEON_DATABASE:-}" ] ||
    fail 'The Neon project has several databases: set NEON_DATABASE'
  name=${NEON_DATABASE:-$(jq -r '.databases[0].name' <<<"$databases")}
  owner=$(jq -er --arg name "$name" '.databases[] | select(.name == $name) | .owner_name' <<<"$databases")
  url=$(neon GET "/connection_uri?branch_id=$1&database_name=$name&role_name=$owner&pooled=false" | jq -er .uri)
  printf '%s' "$url"
}

# Hides an address and its password should anything print them.
mask() {
  [ -n "${GITHUB_ACTIONS:-}" ] || return 0
  local password=${1#*://*:}
  echo "::add-mask::$1"
  echo "::add-mask::${password%%@*}"
}

# --- Postgres -----------------------------------------------------------

# One throwaway Postgres, of the server's own major version: its tools do the dump and the
# restore, and drills restore into it.
start_postgres() {
  say "Starting a throwaway Postgres $1"
  local image _
  image=$(pull "public.ecr.aws/docker/library/postgres:$1-alpine" "mirror.gcr.io/library/postgres:$1-alpine" \
    "docker.io/library/postgres:$1-alpine") || fail 'No registry gave the Postgres image'
  docker run -d --name "$CONTAINER" -e POSTGRES_PASSWORD=throwaway -v "$WORK:/work" "$image" >/dev/null
  # Over TCP: while the image sets itself up, it answers on the socket only.
  for _ in $(seq 60); do
    docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres && return
    sleep 1
  done
  fail 'The throwaway Postgres did not start'
}

# in_pg URL COMMAND…: runs a tool in the container with the address in $DB. A tool's own error
# lines are shown; DETAIL and CONTEXT lines, which quote rows, are not.
in_pg() {
  local url=$1
  shift
  if ! DB=$url docker exec -i -e DB -e PGCONNECT_TIMEOUT=30 "$CONTAINER" "$@" 2>"$WORK/errors"; then
    grep -E '(ERROR|FATAL|error):' "$WORK/errors" | grep -vE 'DETAIL|CONTEXT' | cut -c1-200 | head -5 >&2 || true
    return 1
  fi
}

fingerprint() {
  in_pg "$1" sh -c 'psql "$DB" -XqAt -v ON_ERROR_STOP=1 -f -' <"$HERE/fingerprint.sql"
}

# An empty database backs up and restores perfectly, so also ask for what every real one has.
check_not_empty() {
  local table
  for table in payload_migrations users; do
    grep -qE "^table public\.$table rows=[1-9]" "$1" ||
      fail "$2 has no rows in $table: this is not the site's database"
  done
}

# --- Bucket -------------------------------------------------------------

need_bucket() {
  need R2_BACKUP_ENDPOINT R2_BACKUP_BUCKET R2_BACKUP_ACCESS_KEY_ID R2_BACKUP_SECRET_ACCESS_KEY
  AWS_IMAGE=$(pull "public.ecr.aws/aws-cli/aws-cli:$AWS_CLI" "docker.io/amazon/aws-cli:$AWS_CLI" \
    "mirror.gcr.io/amazon/aws-cli:$AWS_CLI") || fail 'No registry gave the AWS CLI image'
}

bucket() {
  AWS_ACCESS_KEY_ID=$R2_BACKUP_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY=$R2_BACKUP_SECRET_ACCESS_KEY \
    docker run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION=auto \
    -e AWS_REQUEST_CHECKSUM_CALCULATION=when_required -e AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    -v "$WORK:/work" "$AWS_IMAGE" --endpoint-url "$R2_BACKUP_ENDPOINT" "$@"
}

list_backups() {
  bucket s3api list-objects-v2 --bucket "$R2_BACKUP_BUCKET" --output json |
    jq -r '.Contents // [] | map(select(.Key | endswith(".dump"))) | sort_by(.Key | split("/")[-1])
           | .[] | "\(.Key)\t\(.Size)"'
}

# --- Commands -----------------------------------------------------------

backup() {
  local source=${SOURCE_DATABASE_URL:-} version name folder folders=nightly
  if [ -z "$source" ]; then
    need NEON_API_KEY NEON_PROJECT_ID
    source=$(neon_url "$(neon_default_branch)")
  fi
  mask "$source"

  version=${POSTGRES_VERSION:-}
  [ -n "$version" ] || version=$(neon GET '' | jq -er .project.pg_version)
  start_postgres "$version"

  # The fingerprint and the dump read one snapshot, so they agree even while people are writing.
  say 'Dumping'
  {
    echo 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;'
    echo 'SELECT pg_export_snapshot() AS snapshot \gset'
    echo '\setenv SNAPSHOT :snapshot'
    echo '\o /work/db.fingerprint'
    cat "$HERE/fingerprint.sql"
    echo '\o'
    # shellcheck disable=SC2016 # expanded in the container
    echo '\! pg_dump "$DB" --snapshot="$SNAPSHOT" --format=custom --no-owner --no-privileges --file=/work/db.dump || rm -f /work/db.dump'
    echo 'COMMIT;'
  } >"$WORK/dump.sql"
  # shellcheck disable=SC2016
  in_pg "$source" sh -c 'psql "$DB" -XqAt -v ON_ERROR_STOP=1 -f /work/dump.sql' || fail 'The dump failed'
  if [ ! -s "$WORK/db.dump" ]; then
    grep -E 'error:' "$WORK/errors" | cut -c1-200 | head -5 >&2 || true
    fail 'pg_dump failed'
  fi
  check_not_empty "$WORK/db.fingerprint" 'The source'

  # The first of each month is kept for a year, the others for a month (the bucket's own rules).
  name=$(date -u +%Y-%m-%dT%H%M%SZ)-pg$version
  [ "$(date -u +%d)" != 01 ] || folders='nightly monthly'
  for folder in $folders; do
    say "Uploading $folder/$name.dump"
    # The fingerprint first: a dump in the bucket always has one.
    bucket s3 cp --only-show-errors /work/db.fingerprint "s3://$R2_BACKUP_BUCKET/$folder/$name.fingerprint"
    bucket s3 cp --only-show-errors /work/db.dump "s3://$R2_BACKUP_BUCKET/$folder/$name.dump"
  done
  [ -z "${GITHUB_OUTPUT:-}" ] || echo "key=nightly/$name.dump" >>"$GITHUB_OUTPUT"
}

restore() {
  local key=${1:-latest} target=${TARGET_DATABASE_URL:-} version tables
  if [ "$key" = latest ]; then
    key=$(list_backups | tail -1 | cut -f1)
    [ -n "$key" ] || fail 'The bucket holds no backup'
  fi
  [[ $key == *.dump ]] || fail 'Give the key of a .dump file, or "latest"'

  say "Fetching $key"
  bucket s3 cp --only-show-errors "s3://$R2_BACKUP_BUCKET/$key" /work/db.dump
  bucket s3 cp --only-show-errors "s3://$R2_BACKUP_BUCKET/${key%.dump}.fingerprint" /work/db.fingerprint

  # The name says which Postgres it came from; older tools can't read a newer one's dump.
  version=${key##*-pg}
  version=${version%.dump}
  [[ $version =~ ^[0-9]+$ ]] || fail "$key does not name its Postgres version"
  start_postgres "$version"
  if [ -z "$target" ]; then
    target=postgres://postgres:throwaway@127.0.0.1/postgres
  else
    mask "$target"
    # shellcheck disable=SC2016
    tables=$(in_pg "$target" sh -c 'psql "$DB" -XqAt -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN (\$\$pg_catalog\$\$, \$\$information_schema\$\$)"')
    [ "$tables" = 0 ] || fail 'The target database is not empty. Restore into a new one: nothing was changed'
  fi

  say 'Restoring'
  # shellcheck disable=SC2016
  in_pg "$target" sh -c 'pg_restore --dbname="$DB" --no-owner --no-privileges --single-transaction --exit-on-error /work/db.dump' ||
    fail 'The restore failed'

  say 'Comparing every row with the original'
  fingerprint "$target" >"$WORK/restored.fingerprint"
  check_not_empty "$WORK/restored.fingerprint" 'The backup'
  if ! cmp -s "$WORK/db.fingerprint" "$WORK/restored.fingerprint"; then
    diff "$WORK/db.fingerprint" "$WORK/restored.fingerprint" | awk '/^[<>]/ {print $2, $3}' | sort -u | head -20 >&2 || true
    fail 'The restored database differs from the original (tables above)'
  fi
  say "Restored: $(grep -c '^table' "$WORK/restored.fingerprint") tables and $(grep -c '^sequence' "$WORK/restored.fingerprint") sequences, identical to the original"
}

pitr() {
  need NEON_API_KEY NEON_PROJECT_ID
  local project window now back moment body created url late _
  project=$(neon GET '')
  window=$(jq -er .project.history_retention_seconds <<<"$project")
  say "Neon keeps $((window / 3600)) hours of history"
  [ "$window" -ge 7200 ] || fail 'Neon keeps under two hours of history: point-in-time restore is as good as off'

  # Near the far end of the window, so that the whole of it is proved and not just the last minutes.
  now=$(date -u +%s)
  back=$((window - 3600))
  moment=$(jq -rn --argjson t $((now - back)) '$t | todate')
  body=$(jq -n --arg name "restore-drill-$now" --arg parent "$(neon_default_branch)" --arg moment "$moment" \
    --arg expires "$(jq -rn --argjson t $((now + 3600)) '$t | todate')" \
    '{branch: {name: $name, parent_id: $parent, parent_timestamp: $moment, expires_at: $expires},
      endpoints: [{type: "read_write"}]}')
  say "Opening the database as it was at $moment, on a throwaway branch"
  created=$(neon POST /branches "$body") || fail 'Neon did not create the branch (the free plan allows 10)'
  DRILL_BRANCH=$(jq -er .branch.id <<<"$created")
  url=$(neon_url "$DRILL_BRANCH")
  mask "$url"

  start_postgres "$(jq -er .project.pg_version <<<"$project")"
  for _ in $(seq 12); do
    if fingerprint "$url" >"$WORK/then.fingerprint" 2>"$WORK/attempt"; then break; fi
    sleep 5
  done
  [ -s "$WORK/then.fingerprint" ] || { cat "$WORK/attempt" >&2; fail 'The restored branch could not be read'; }
  check_not_empty "$WORK/then.fingerprint" 'The restored branch'

  # Nothing in it may be newer than the moment asked for.
  late=$(in_pg "$url" sh -c "psql \"\$DB\" -XqAt -v ON_ERROR_STOP=1 -v moment='$moment' -f -" <<'SQL'
SELECT count(*) FROM (
  SELECT (xpath('/row/newest/text()', query_to_xml(
    format('SELECT extract(epoch FROM max(updated_at)) AS newest FROM public.%I', table_name),
    false, true, '')))[1]::text::numeric AS newest
  FROM information_schema.columns
  JOIN information_schema.tables USING (table_schema, table_name)
  WHERE table_schema = 'public' AND column_name = 'updated_at' AND table_type = 'BASE TABLE'
) t WHERE newest > extract(epoch FROM :'moment'::timestamptz) + 60;
SQL
  )
  [ "$late" = 0 ] || fail 'The restored branch holds rows newer than the moment asked for'
  say "Point-in-time restore works: $(grep -c '^table' "$WORK/then.fingerprint") tables read as they were $((back / 3600)) hours ago"
}

case ${1:-} in
  backup) need_bucket && backup ;;
  restore) need_bucket && restore "${2:-latest}" ;;
  list) need_bucket && list_backups ;;
  pitr) pitr ;;
  *) fail 'Usage: db-backup.sh backup | restore <key|latest> | list | pitr' ;;
esac
