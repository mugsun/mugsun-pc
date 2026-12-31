#!/usr/bin/env bash
# 生产产物性能与样式体积预算守卫：
# 1) 入口 JS（dist/index.html 指向的 module script）gzip 体积 <= MAX_ENTRY_GZIP_KB（默认 160 KiB，懒加载语言包后基线 137 KiB）；
# 2) 首屏预加载总 JS（entry + modulepreload 合计）gzip 体积 <= MAX_INITIAL_JS_GZIP_KB（默认 250 KiB，基线 228 KiB）；
# 3) 首屏入口与预加载 chunk 不得包含全量 highlight.js；
# 4) dist/assets/*.css 中不得泄露未编译的 Vue :deep( 伪类。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
DIST_DIR="${DIST_DIR:-dist}"
ASSETS="${DIST_DIR}/assets"
INDEX_HTML="${DIST_DIR}/index.html"
MAX_ENTRY_GZIP_KB="${MAX_ENTRY_GZIP_KB:-160}"
MAX_INITIAL_JS_GZIP_KB="${MAX_INITIAL_JS_GZIP_KB:-250}"

die() { echo "check-dist-budget: $*" >&2; exit 1; }
log() { echo "check-dist-budget: $*"; }

[[ -d "$ASSETS" ]] || die "缺少 ${ASSETS}（请先运行 pnpm run build）"
[[ -f "$INDEX_HTML" ]] || die "缺少 ${INDEX_HTML}"

gzip_kb_of() {
  local file="$1"
  local gz_bytes
  if [[ -f "${file}.gz" ]]; then
    gz_bytes=$(wc -c < "${file}.gz")
  else
    gz_bytes=$(gzip -c "$file" | wc -c)
  fi
  echo $(( (gz_bytes + 1023) / 1024 ))
}

ENTRY_BASENAMES=()
while IFS= read -r line; do
  [[ -n "$line" ]] && ENTRY_BASENAMES+=("$line")
done < <(
  grep -oE 'src="[^"]*assets/[^"]+\.js"' "$INDEX_HTML" \
    | sed -E 's/.*assets\///; s/"$//' \
    | sort -u
)
[[ ${#ENTRY_BASENAMES[@]} -gt 0 ]] || die "未能从 ${INDEX_HTML} 解析入口 script"

# 先抽 <link ... rel="modulepreload" ...> 标签再取 href，避免 rel/href 属性顺序变化漏检
PRELOAD_BASENAMES=()
while IFS= read -r line; do
  [[ -n "$line" ]] && PRELOAD_BASENAMES+=("$line")
done < <(
  grep -oE '<link[^>]*rel="modulepreload"[^>]*>' "$INDEX_HTML" \
    | grep -oE 'href="[^"]*assets/[^"]+\.js"' \
    | sed -E 's/.*assets\///; s/"$//' \
    | sort -u || true
)

fail=0
total_initial_gz_kb=0

for base in "${ENTRY_BASENAMES[@]}"; do
  file="${ASSETS}/${base}"
  [[ -f "$file" ]] || { echo "check-dist-budget: FAIL 缺少入口文件 ${file}" >&2; fail=1; continue; }
  raw_kb=$(( ($(wc -c < "$file") + 1023) / 1024 ))
  gz_kb=$(gzip_kb_of "$file")
  total_initial_gz_kb=$((total_initial_gz_kb + gz_kb))
  log "入口 ${base}: raw=${raw_kb} KiB, gzip=${gz_kb} KiB (预算 <= ${MAX_ENTRY_GZIP_KB} KiB)"
  if [[ "$gz_kb" -gt "$MAX_ENTRY_GZIP_KB" ]]; then
    echo "check-dist-budget: FAIL 入口 ${base} gzip=${gz_kb} KiB 超出预算 ${MAX_ENTRY_GZIP_KB} KiB" >&2
    fail=1
  fi
  if grep -qE 'highlight\.js|hljs-keyword' "$file"; then
    echo "check-dist-budget: FAIL 入口 ${base} 静态包含了 highlight.js" >&2
    fail=1
  fi
done

if (( ${#PRELOAD_BASENAMES[@]} > 0 )); then
  for base in "${PRELOAD_BASENAMES[@]}"; do
    [[ -z "$base" ]] && continue
    file="${ASSETS}/${base}"
    if [[ ! -f "$file" ]]; then
      echo "check-dist-budget: FAIL 缺少预加载文件 ${file}" >&2
      fail=1
      continue
    fi
    raw_kb=$(( ($(wc -c < "$file") + 1023) / 1024 ))
    gz_kb=$(gzip_kb_of "$file")
    total_initial_gz_kb=$((total_initial_gz_kb + gz_kb))
    log "预加载 ${base}: raw=${raw_kb} KiB, gzip=${gz_kb} KiB"
    if grep -qE 'highlight\.js|hljs-keyword' "$file"; then
      echo "check-dist-budget: FAIL 预加载 ${base} 拉入了 highlight.js（破坏首屏体积）" >&2
      fail=1
    fi
  done
fi

log "首屏 JS 合计（entry + modulepreload）: gzip=${total_initial_gz_kb} KiB (预算 <= ${MAX_INITIAL_JS_GZIP_KB} KiB)"
if [[ "$total_initial_gz_kb" -gt "$MAX_INITIAL_JS_GZIP_KB" ]]; then
  echo "check-dist-budget: FAIL 首屏 JS 合计 gzip=${total_initial_gz_kb} KiB 超出预算 ${MAX_INITIAL_JS_GZIP_KB} KiB" >&2
  fail=1
fi

deep_leaks=0
shopt -s nullglob
for css in "$ASSETS"/*.css; do
  if grep -q ':deep(' "$css"; then
    echo "check-dist-budget: FAIL $(basename "$css") 泄露未编译的 :deep( 选择器" >&2
    deep_leaks=$((deep_leaks + 1))
    fail=1
  fi
done
log "CSS :deep( 泄露检查: ${deep_leaks} 处"

if [[ "$fail" -ne 0 ]]; then
  exit 1
fi
log "OK"
