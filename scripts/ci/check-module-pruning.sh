#!/usr/bin/env bash
# 保留磁盘上的全部可选模块，验证构建开关本身足以裁剪产物。
set -euo pipefail

cd "$(dirname "$0")/../.."
TMP_ROOT="$(mktemp -d /tmp/mugsun-pc-pruned.XXXXXX)"
trap 'rm -rf -- "$TMP_ROOT"' EXIT
trap 'exit 1' HUP INT TERM

check_build() {
  local name="$1" gis="$2" ai="$3" track="$4" cloud="$5"
  local output="$TMP_ROOT/$name"
  echo "check-module-pruning: $name GIS=$gis AI=$ai Track=$track Cloud=$cloud"
  VITE_MODULE_PRUNING_CHECK=true VITE_ENABLE_GIS="$gis" VITE_ENABLE_AI="$ai" VITE_ENABLE_TRACK="$track" VITE_ENABLE_CLOUD="$cloud" \
    pnpm exec vite build --outDir "$output" --emptyOutDir --config scripts/ci/vite.pruning.config.ts --logLevel warn \
    | sed -E 's/(API_URL = ).*/\1[masked]/'

  if [[ "$gis" == false ]]; then
    for asset in cesium cesiumStatic; do
      if [[ -e "$output/$asset" ]]; then
        echo "check-module-pruning: FAIL 残留 $asset/" >&2
        exit 1
      fi
    done
  fi
  if [[ "$name" == all-off ]]; then
    DIST_DIR="$output" "$BASH" scripts/ci/check-dist-budget.sh
    DIST_DIR="$output" "$BASH" scripts/ci/check-dist-no-eval.sh
  fi
}

# name, GIS, AI, Track, Cloud
check_build all-off false false false false
check_build all-on true true true true
check_build no-gis false true true true
check_build no-ai true false true true
check_build no-track true true false true
check_build no-cloud true true true false
echo "check-module-pruning: OK"
