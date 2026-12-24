#!/usr/bin/env bash
# Creates the dedicated Compliance database and login used by
# app-config.production.yaml. POSTGRES_USER must be allowed to create
# roles and databases.
set -euo pipefail

: "${POSTGRES_HOST:?POSTGRES_HOST is required}"
: "${POSTGRES_PORT:=5432}"
: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${COMPLIANCE_DB_USER:?COMPLIANCE_DB_USER is required}"
: "${COMPLIANCE_DB_PASSWORD:?COMPLIANCE_DB_PASSWORD is required}"

if [[ ! "$COMPLIANCE_DB_USER" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
  echo "COMPLIANCE_DB_USER must be a plain SQL identifier" >&2
  exit 1
fi

password_sql=${COMPLIANCE_DB_PASSWORD//\'/\'\'}
export PGPASSWORD="$POSTGRES_PASSWORD"

psql_cmd() {
  psql \
    --host "$POSTGRES_HOST" \
    --port "$POSTGRES_PORT" \
    --username "$POSTGRES_USER" \
    --set ON_ERROR_STOP=1 \
    "$@"
}

psql_cmd --dbname postgres <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${COMPLIANCE_DB_USER}') THEN
    EXECUTE format('CREATE ROLE ${COMPLIANCE_DB_USER} LOGIN PASSWORD %L', '${password_sql}');
  END IF;
END
\$\$;
SELECT 'CREATE DATABASE backstage_plugin_compliance OWNER ${COMPLIANCE_DB_USER}'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'backstage_plugin_compliance')
\gexec
SQL

psql_cmd --dbname backstage_plugin_compliance <<SQL
ALTER SCHEMA public OWNER TO ${COMPLIANCE_DB_USER};
GRANT ALL ON SCHEMA public TO ${COMPLIANCE_DB_USER};
SQL

echo "backstage_plugin_compliance is ready for ${COMPLIANCE_DB_USER}"
