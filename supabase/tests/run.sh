#!/bin/sh
# Checks setup.sql on a Postgres that psql reaches (PGHOST, PGUSER…), in a database of its own.
set -e
cd "$(dirname "$0")"
db=groove_test_$$
createdb "$db"
trap 'dropdb "$db"' EXIT
export PGOPTIONS='-c client_min_messages=warning'
# setup.sql twice: it is safe to run again
for f in stub.sql ../setup.sql ../setup.sql shared.sql; do psql -X -q -At -v ON_ERROR_STOP=1 -d "$db" -f "$f"; done
