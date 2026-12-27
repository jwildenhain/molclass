#!/usr/bin/env bash

set -Eeuo pipefail

PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
MIGRATION="${REPO_ROOT}/sql/v3/V14__immutable_feature_contracts.sql"
LIVE_DB="${MOLCLASS_DB_NAME:-molclass_v3}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
SCRATCH_DB="molclass_v14_rehearsal_${STAMP}_$$"
SCRATCH_SQL="$(mktemp /tmp/molclass-v14-rehearsal.XXXXXX.sql)"
BACKUP="/tmp/molclass-v14-preapply-${STAMP}.sql.gz"
SCRATCH_CREATED=0

usage() {
    cat <<'EOF'
Usage: sudo tools/apply-v14-local.sh --apply

Rehearses V14 against a disposable database populated with the affected
configuration/model rows, validates the result, creates a migration-scoped
backup, and only then applies V14 to the local molclass_v3 database.
EOF
}

log() {
    printf '[V14] %s\n' "$*"
}

die() {
    printf '[V14] ERROR: %s\n' "$*" >&2
    exit 1
}

mysql_scalar() {
    mysql --protocol=socket --batch --skip-column-names "$@"
}

cleanup() {
    local exit_code=$?
    rm -f -- "${SCRATCH_SQL}"
    if [[ ${SCRATCH_CREATED} -eq 1 ]]; then
        mysql --protocol=socket --execute="DROP DATABASE IF EXISTS \`${SCRATCH_DB}\`;" >/dev/null 2>&1 || true
    fi
    exit "${exit_code}"
}

trap cleanup EXIT

[[ ${1:-} == "--apply" && $# -eq 1 ]] || {
    usage
    exit 2
}

[[ ${EUID} -eq 0 ]] || die "run this script with sudo"
[[ -f ${MIGRATION} ]] || die "migration not found: ${MIGRATION}"

for command in mysql mysqldump gzip awk grep mktemp sha256sum; do
    command -v "${command}" >/dev/null 2>&1 || die "required command is missing: ${command}"
done

mysql --protocol=socket --execute='SELECT 1;' >/dev/null || die "cannot connect to MySQL through the local root socket"

database_exists="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='${LIVE_DB}';")"
[[ ${database_exists} == "1" ]] || die "database does not exist: ${LIVE_DB}"

log "MySQL $(mysql_scalar --execute='SELECT VERSION();')"

profile_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${LIVE_DB}' AND table_name='feature_profile' AND column_name LIKE '%contract%';")"
build_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${LIVE_DB}' AND table_name='model_build' AND column_name LIKE '%contract%';")"
if (( profile_contract_columns > 0 || build_contract_columns > 0 )); then
    die "V14 appears already or partially applied (${profile_contract_columns} profile and ${build_contract_columns} build contract columns); refusing a non-idempotent replay"
fi

running_builds="$(mysql_scalar "${LIVE_DB}" --execute="SELECT COUNT(*) FROM model_build WHERE status='RUNNING';")"
[[ ${running_builds} == "0" ]] || die "${running_builds} model build(s) are RUNNING; wait for them to finish before migrating"

required_tables=(
    descriptor_generation
    descriptor_schema
    fingerprint_definition
    feature_profile
    feature_profile_component
    model_definition
    model_build
    audit_event
)

for table in "${required_tables[@]}"; do
    table_exists="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${LIVE_DB}' AND table_name='${table}';")"
    [[ ${table_exists} == "1" ]] || die "required table is missing: ${LIVE_DB}.${table}"
done

use_lines="$(grep -Eic '^[[:space:]]*USE[[:space:]]+`?molclass_v3`?[[:space:]]*;' "${MIGRATION}" || true)"
[[ ${use_lines} -ge 1 ]] || die "migration does not contain the expected USE molclass_v3 statement"

awk 'BEGIN { IGNORECASE=1 }
     /^[[:space:]]*USE[[:space:]]+`?molclass_v3`?[[:space:]]*;/ { next }
     { print }' "${MIGRATION}" > "${SCRATCH_SQL}"

if grep -Eiq '^[[:space:]]*USE[[:space:]]+' "${SCRATCH_SQL}"; then
    die "an unexpected USE statement remains in the sanitized migration"
fi
if grep -Eiq '(^|[^[:alnum:]_])`?molclass_v3`?[.]' "${SCRATCH_SQL}"; then
    die "a hard-coded molclass_v3 object reference remains in the sanitized migration"
fi

base_trigger_count="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema='${LIVE_DB}';")"

log "creating disposable rehearsal database ${SCRATCH_DB}"
mysql --protocol=socket --execute="CREATE DATABASE \`${SCRATCH_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
SCRATCH_CREATED=1

mysqldump --protocol=socket --no-data --triggers --skip-comments "${LIVE_DB}" \
    | mysql --protocol=socket "${SCRATCH_DB}"

mysqldump --protocol=socket --no-create-info --skip-triggers --skip-lock-tables --single-transaction \
    "${LIVE_DB}" "${required_tables[@]}" \
    | mysql --protocol=socket "${SCRATCH_DB}"

log "rehearsing V14 against representative local data"
mysql --protocol=socket "${SCRATCH_DB}" < "${SCRATCH_SQL}"

rehearsal_profile_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${SCRATCH_DB}' AND table_name='feature_profile' AND column_name LIKE '%contract%';")"
rehearsal_build_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${SCRATCH_DB}' AND table_name='model_build' AND column_name LIKE '%contract%';")"
rehearsal_trigger_count="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema='${SCRATCH_DB}';")"

(( rehearsal_profile_contract_columns > profile_contract_columns )) || die "rehearsal did not add feature-profile contract columns"
(( rehearsal_build_contract_columns > build_contract_columns )) || die "rehearsal did not add model-build contract columns"
(( rehearsal_trigger_count > base_trigger_count )) || die "rehearsal did not install the V14 protection triggers"

profile_hash_column="$(mysql_scalar --execute="SELECT column_name FROM information_schema.columns WHERE table_schema='${SCRATCH_DB}' AND table_name='feature_profile' AND column_name REGEXP 'contract.*sha|sha.*contract' ORDER BY ordinal_position LIMIT 1;")"
[[ -n ${profile_hash_column} ]] || die "rehearsal did not create a feature-profile contract hash column"

unsealed_profiles="$(mysql_scalar "${SCRATCH_DB}" --execute="SELECT COUNT(*) FROM feature_profile WHERE \`${profile_hash_column}\` IS NULL;")"
[[ ${unsealed_profiles} == "0" ]] || die "rehearsal left ${unsealed_profiles} feature profile(s) unsealed"

definition_count="$(mysql_scalar "${SCRATCH_DB}" --execute="SELECT COUNT(*) FROM model_definition WHERE model_definition_id IN (201,202);")"
if (( definition_count > 0 )); then
    invalid_timeouts="$(mysql_scalar "${SCRATCH_DB}" --execute="SELECT COUNT(*) FROM model_definition WHERE model_definition_id IN (201,202) AND COALESCE(build_timeout_seconds,0) <> 21600;")"
    [[ ${invalid_timeouts} == "0" ]] || die "rehearsal did not set definitions 201/202 to the six-hour timeout"
fi

log "rehearsal passed: ${rehearsal_profile_contract_columns} profile contract columns, ${rehearsal_build_contract_columns} build contract columns, ${rehearsal_trigger_count} triggers"

log "creating migration-scoped backup ${BACKUP}"
mysqldump --protocol=socket --single-transaction --skip-lock-tables --routines --triggers --hex-blob \
    "${LIVE_DB}" "${required_tables[@]}" \
    | gzip -9 > "${BACKUP}"
gzip -t "${BACKUP}"
log "backup SHA-256: $(sha256sum "${BACKUP}" | awk '{print $1}')"

log "applying V14 to ${LIVE_DB}"
mysql --protocol=socket "${LIVE_DB}" < "${SCRATCH_SQL}"

live_profile_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${LIVE_DB}' AND table_name='feature_profile' AND column_name LIKE '%contract%';")"
live_build_contract_columns="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='${LIVE_DB}' AND table_name='model_build' AND column_name LIKE '%contract%';")"
live_trigger_count="$(mysql_scalar --execute="SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema='${LIVE_DB}';")"

[[ ${live_profile_contract_columns} == "${rehearsal_profile_contract_columns}" ]] || die "live profile contract-column count differs from rehearsal"
[[ ${live_build_contract_columns} == "${rehearsal_build_contract_columns}" ]] || die "live build contract-column count differs from rehearsal"
[[ ${live_trigger_count} == "${rehearsal_trigger_count}" ]] || die "live trigger count differs from rehearsal"

live_profile_hash_column="$(mysql_scalar --execute="SELECT column_name FROM information_schema.columns WHERE table_schema='${LIVE_DB}' AND table_name='feature_profile' AND column_name REGEXP 'contract.*sha|sha.*contract' ORDER BY ordinal_position LIMIT 1;")"
live_unsealed_profiles="$(mysql_scalar "${LIVE_DB}" --execute="SELECT COUNT(*) FROM feature_profile WHERE \`${live_profile_hash_column}\` IS NULL;")"
[[ ${live_unsealed_profiles} == "0" ]] || die "live migration left ${live_unsealed_profiles} feature profile(s) unsealed"

if (( definition_count > 0 )); then
    live_invalid_timeouts="$(mysql_scalar "${LIVE_DB}" --execute="SELECT COUNT(*) FROM model_definition WHERE model_definition_id IN (201,202) AND COALESCE(build_timeout_seconds,0) <> 21600;")"
    [[ ${live_invalid_timeouts} == "0" ]] || die "live definitions 201/202 do not have the six-hour timeout"
fi

log "V14 applied successfully to ${LIVE_DB}"
log "rollback backup retained at ${BACKUP}"
