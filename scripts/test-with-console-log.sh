#!/usr/bin/env bash

set -u

log_file="${TEST_CONSOLE_LOG:-test-console.log}"
: > "$log_file"

worker_args=()
cache_args=()
if [ -z "${CI:-}" ] || [ "${CI}" = "false" ]; then
  worker_args=(--maxWorkers=50%)
fi

# An explicit Jest worker limit takes precedence over the local default.
has_coverage=false
has_no_cache=false
for arg in "$@"; do
  case "$arg" in
    --coverage|--coverage=*) has_coverage=true ;;
    --no-cache) has_no_cache=true ;;
  esac
  case "$arg" in
    --maxWorkers|--maxWorkers=*|-w|-w=*|--runInBand|-i) worker_args=() ;;
  esac
done

# Workspace files moved between packages can have identical contents while
# mapping to different source paths. Avoid stale Jest transform maps so LCOV
# coverage is attributed to the current workspace paths.
if [[ "$has_coverage" == true && "$has_no_cache" == false ]]; then
  cache_args=(--no-cache)
fi

NODE_OPTIONS="${NODE_OPTIONS:-} --experimental-vm-modules" \
  backstage-cli repo test --watch=false ${worker_args[@]+"${worker_args[@]}"} "$@" ${cache_args[@]+"${cache_args[@]}"} \
  2> "$log_file"
status=$?

# Keep console.warn/console.error output out of the terminal on success.
# Replay it on failure so the primary error output isn't lost; the command
# status still comes from Jest, so CI fails normally when tests fail.
if [ "$status" -ne 0 ]; then
  cat "$log_file" >&2
fi
exit "$status"
