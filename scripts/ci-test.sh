#!/usr/bin/env bash
# The whole test suite in its own box, the same on a runner and by hand: bash scripts/ci-test.sh [test files]
# Own home, own /tmp, no network, no host folder but this one: a test cannot reach a session, a sign-in or a running desk.
set -euo pipefail
cd "$(dirname "$0")/.."
image=desk-ci:$(sha256sum .github/ci.Dockerfile | cut -c1-12)
docker image inspect "$image" >/dev/null 2>&1 || docker build -q -t "$image" - < .github/ci.Dockerfile
run=(npm test); [ $# -eq 0 ] || run=(node --no-warnings --test "$@")
exec docker run --rm --init --network none --user "$(id -u):$(id -g)" --memory "${DESK_CI_MEMORY:-12g}" --cpus "${DESK_CI_CPUS:-6}" \
  --tmpfs /tmp:exec,size=6g --tmpfs /ci-home:exec,uid="$(id -u)",gid="$(id -g)" -e HOME=/ci-home -e CI=true \
  -v "$PWD:/desk" -w /desk "$image" "${run[@]}"
