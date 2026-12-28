<!-- 403 / 404 / 500 异常页分层毛玻璃微矢量插画（零文字、零位图、自动跟随亮暗与主题主色） -->
<template>
  <div class="art-exception-artwork" :class="[`is-code-${code}`]" aria-hidden="true">
    <div class="exc-halo" />
    <div class="exc-orbit" />
    <div class="exc-floor" />

    <!-- 主微立体毛玻璃窗口 -->
    <div class="exc-window">
      <div class="exc-chrome">
        <span class="exc-dot" />
        <span class="exc-dot" />
        <span class="exc-dot" />
        <span class="exc-chrome__bar" />
      </div>

      <!-- 403: 受限访问列表骨架 -->
      <div v-if="code === '403'" class="exc-body exc-body--403">
        <div class="exc-lock-row">
          <span class="exc-sk exc-sk--strong exc-sk--w42" />
          <span class="exc-sk exc-sk--muted exc-sk--w24" />
        </div>
        <div class="exc-lock-row">
          <span class="exc-sk exc-sk--soft exc-sk--w58" />
          <span class="exc-pill" />
        </div>
        <div class="exc-lock-row">
          <span class="exc-sk exc-sk--soft exc-sk--w48" />
          <span class="exc-pill exc-pill--muted" />
        </div>
        <div class="exc-lock-row">
          <span class="exc-sk exc-sk--muted exc-sk--w64" />
          <span class="exc-pill exc-pill--muted" />
        </div>
      </div>

      <!-- 404: 断链路径节点 -->
      <div v-else-if="code === '404'" class="exc-body exc-body--404">
        <svg viewBox="0 0 240 120" class="exc-route-svg">
          <path d="M36 82 C72 82, 78 38, 108 38" class="exc-route-line" />
          <path d="M132 38 C162 38, 168 82, 204 82" class="exc-route-line exc-route-line--dashed" />
          <rect x="20" y="68" width="28" height="28" rx="8" class="exc-node exc-node--primary" />
          <circle cx="34" cy="82" r="4" class="exc-node__core" />
          <circle cx="120" cy="38" r="10" class="exc-gap-ring" />
          <path d="M116.5 34.5L123.5 41.5M123.5 34.5L116.5 41.5" class="exc-gap-x" />
          <rect x="192" y="68" width="28" height="28" rx="8" class="exc-node exc-node--dashed" />
          <circle cx="206" cy="82" r="3.5" class="exc-node__muted" />
        </svg>
        <div class="exc-route-footer">
          <span class="exc-sk exc-sk--soft exc-sk--w35" />
          <span class="exc-sk exc-sk--muted exc-sk--w24" />
        </div>
      </div>

      <!-- 500: 中断脉冲波形 -->
      <div v-else class="exc-body exc-body--500">
        <svg viewBox="0 0 240 100" class="exc-pulse-svg">
          <line x1="0" y1="26" x2="240" y2="26" class="exc-pulse-rule" />
          <line x1="0" y1="54" x2="240" y2="54" class="exc-pulse-rule" />
          <line x1="0" y1="80" x2="240" y2="80" class="exc-pulse-rule" />
          <path d="M0 58 H48 L60 30 L74 78 L88 46 L98 58 H116" class="exc-pulse-line" />
          <path d="M142 58 H240" class="exc-pulse-line exc-pulse-line--flat" />
          <circle cx="129" cy="58" r="9" class="exc-break-ring" />
          <path d="M129 53.5V59" class="exc-break-mark" />
          <circle cx="129" cy="62.5" r="1.2" class="exc-break-dot" />
        </svg>
        <div class="exc-route-footer">
          <span class="exc-sk exc-sk--soft exc-sk--w42" />
          <span class="exc-pill" />
        </div>
      </div>
    </div>

    <!-- 悬浮毛玻璃徽章卡 -->
    <div class="exc-float">
      <div class="exc-badge">
        <!-- 403 锁头盾牌 -->
        <svg v-if="code === '403'" viewBox="0 0 28 28" class="exc-badge-svg">
          <path d="M10.5 13V10.5a3.5 3.5 0 1 1 7 0V13" class="exc-icon-stroke" />
          <rect x="7" y="13" width="14" height="10" rx="3" class="exc-icon-fill" />
          <circle cx="14" cy="18" r="1.4" class="exc-icon-dot" />
        </svg>
        <!-- 404 放大镜探索 -->
        <svg v-else-if="code === '404'" viewBox="0 0 28 28" class="exc-badge-svg">
          <circle cx="12.5" cy="12.5" r="6" class="exc-icon-fill" />
          <path d="M17 17l5 5" class="exc-icon-stroke exc-icon-stroke--bold" />
        </svg>
        <!-- 500 告警恢复 -->
        <svg v-else viewBox="0 0 28 28" class="exc-badge-svg">
          <path d="M14 5.5l8.5 15h-17l8.5-15z" class="exc-icon-fill" />
          <path d="M14 11.5v4.2" class="exc-icon-stroke exc-icon-stroke--bold" />
          <circle cx="14" cy="18.2" r="1.1" class="exc-icon-dot" />
        </svg>
      </div>
      <div class="exc-float__lines">
        <span class="exc-sk exc-sk--strong exc-sk--w72" />
        <span class="exc-sk exc-sk--soft exc-sk--w48" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  defineOptions({ name: 'ArtExceptionArtwork' })

  defineProps<{
    code: '403' | '404' | '500'
  }>()
</script>

<style lang="scss" scoped>
  .art-exception-artwork {
    --exc-accent: var(--el-color-primary, #2b5ae0);
    --exc-halo: rgb(43 90 224 / 15%);
    --exc-orbit: rgb(43 90 224 / 14%);
    --exc-floor: rgb(15 23 42 / 9%);
    --exc-surface: rgb(255 255 255 / 92%);
    --exc-surface-float: rgb(255 255 255 / 88%);
    --exc-surface-inset: rgb(241 245 251 / 80%);
    --exc-border: rgb(15 23 42 / 8%);
    --exc-border-soft: rgb(15 23 42 / 6%);
    --exc-ink-strong: rgb(15 23 42 / 22%);
    --exc-ink-soft: rgb(15 23 42 / 10%);
    --exc-ink-muted: rgb(15 23 42 / 6%);
    --exc-accent-soft: rgb(43 90 224 / 13%);
    --exc-accent-mid: rgb(43 90 224 / 36%);
    --exc-shadow:
      0 24px 52px -20px rgb(15 23 42 / 18%), 0 4px 14px -4px rgb(15 23 42 / 6%),
      inset 0 1px 0 rgb(255 255 255 / 92%);
    --exc-float-shadow:
      0 18px 36px -14px rgb(15 23 42 / 20%), 0 2px 8px rgb(15 23 42 / 5%),
      inset 0 1px 0 rgb(255 255 255 / 92%);

    position: relative;
    width: 100%;
    max-width: 380px;
    aspect-ratio: 380 / 280;
    pointer-events: none;
    user-select: none;
  }

  .art-exception-artwork.is-code-500 {
    --exc-accent: var(--el-color-danger, #dc2626);
    --exc-halo: rgb(220 38 38 / 12%);
    --exc-orbit: rgb(220 38 38 / 14%);
    --exc-accent-soft: rgb(220 38 38 / 12%);
    --exc-accent-mid: rgb(220 38 38 / 34%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .art-exception-artwork {
      --exc-halo: color-mix(in srgb, var(--exc-accent) 16%, transparent);
      --exc-orbit: color-mix(in srgb, var(--exc-accent) 15%, transparent);
      --exc-accent-soft: color-mix(in srgb, var(--exc-accent) 13%, transparent);
      --exc-accent-mid: color-mix(in srgb, var(--exc-accent) 36%, transparent);
    }
  }

  .exc-halo {
    position: absolute;
    inset: -10% 0 -4%;
    background: radial-gradient(ellipse 68% 62% at 50% 48%, var(--exc-halo) 0%, transparent 72%);
  }

  .exc-orbit {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 78%;
    aspect-ratio: 1;
    border: 1px dashed var(--exc-orbit);
    border-radius: 50%;
    opacity: 0.7;
    transform: translate(-50%, -50%);
  }

  .exc-floor {
    position: absolute;
    right: 12%;
    bottom: 3%;
    left: 12%;
    height: 16px;
    background: radial-gradient(ellipse at center, var(--exc-floor) 0%, transparent 72%);
    filter: blur(4px);
  }

  .exc-window {
    position: absolute;
    inset: 10% 8% 14%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background-color: var(--exc-surface);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    border: 1px solid var(--exc-border);
    border-radius: 16px;
    box-shadow: var(--exc-shadow);
  }

  .exc-chrome {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 28px;
    padding: 0 12px;
    border-bottom: 1px solid var(--exc-border-soft);
  }

  .exc-dot {
    width: 6px;
    height: 6px;
    background-color: var(--exc-ink-soft);
    border-radius: 50%;
  }

  .exc-chrome__bar {
    width: 76px;
    height: 7px;
    margin: 0 auto;
    background-color: var(--exc-surface-inset);
    border: 1px solid var(--exc-border-soft);
    border-radius: 999px;
  }

  .exc-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    padding: 14px 16px;
  }

  .exc-body--403 {
    gap: 9px;
  }

  .exc-lock-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 26px;
    padding: 0 12px;
    background-color: var(--exc-surface-inset);
    border: 1px solid var(--exc-border-soft);
    border-radius: 8px;
  }

  .exc-pill {
    width: 28px;
    height: 8px;
    background-color: var(--exc-accent-soft);
    border-radius: 999px;
  }

  .exc-pill--muted {
    background-color: var(--exc-ink-soft);
  }

  .exc-route-svg,
  .exc-pulse-svg {
    display: block;
    width: 100%;
    height: 112px;
  }

  .exc-route-line {
    fill: none;
    stroke: var(--exc-accent);
    stroke-linecap: round;
    stroke-width: 2;
  }

  .exc-route-line--dashed {
    stroke: var(--exc-ink-strong);
    stroke-dasharray: 4 5;
  }

  .exc-node {
    fill: var(--exc-surface);
    stroke: var(--exc-border);
    stroke-width: 1.5;
  }

  .exc-node--primary {
    fill: var(--exc-accent);
    stroke: var(--exc-accent);
  }

  .exc-node--dashed {
    fill: var(--exc-surface-inset);
    stroke: var(--exc-ink-strong);
    stroke-dasharray: 4 3;
  }

  .exc-node__core {
    fill: #fff;
  }

  .exc-node__muted {
    fill: var(--exc-ink-soft);
  }

  .exc-gap-ring,
  .exc-break-ring {
    fill: var(--exc-accent-soft);
    stroke: var(--exc-accent);
    stroke-width: 1.6;
  }

  .exc-gap-x,
  .exc-break-mark {
    fill: none;
    stroke: var(--exc-accent);
    stroke-linecap: round;
    stroke-width: 1.8;
  }

  .exc-break-dot {
    fill: var(--exc-accent);
  }

  .exc-pulse-rule {
    stroke: var(--exc-ink-muted);
    stroke-dasharray: 3 4;
    stroke-width: 1;
  }

  .exc-pulse-line {
    fill: none;
    stroke: var(--exc-accent);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
  }

  .exc-pulse-line--flat {
    stroke: var(--exc-ink-strong);
    stroke-dasharray: 4 4;
  }

  .exc-route-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 4px 0;
  }

  .exc-sk {
    display: block;
    height: 5px;
    border-radius: 999px;
  }

  .exc-sk--strong {
    height: 6px;
    background-color: var(--exc-ink-strong);
  }

  .exc-sk--soft {
    background-color: var(--exc-ink-soft);
  }

  .exc-sk--muted {
    background-color: var(--exc-ink-muted);
  }

  .exc-sk--w24 {
    width: 24%;
  }

  .exc-sk--w35 {
    width: 35%;
  }

  .exc-sk--w42 {
    width: 42%;
  }

  .exc-sk--w48 {
    width: 48%;
  }

  .exc-sk--w58 {
    width: 58%;
  }

  .exc-sk--w64 {
    width: 64%;
  }

  .exc-sk--w72 {
    width: 72%;
  }

  .exc-float {
    position: absolute;
    right: 2%;
    bottom: 6%;
    display: flex;
    gap: 10px;
    align-items: center;
    width: 132px;
    padding: 11px 12px;
    background-color: var(--exc-surface-float);
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
    border: 1px solid var(--exc-border);
    border-radius: 14px;
    box-shadow: var(--exc-float-shadow);
    animation: excFloat 6s ease-in-out infinite;
  }

  .exc-badge {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    background-color: var(--exc-accent-soft);
    border: 1px solid var(--exc-accent-mid);
    border-radius: 10px;
  }

  .exc-badge-svg {
    width: 20px;
    height: 20px;
  }

  .exc-icon-fill {
    fill: var(--exc-accent-soft);
    stroke: var(--exc-accent);
    stroke-linejoin: round;
    stroke-width: 1.7;
  }

  .exc-icon-stroke {
    fill: none;
    stroke: var(--exc-accent);
    stroke-linecap: round;
    stroke-width: 1.7;
  }

  .exc-icon-stroke--bold {
    stroke-width: 1.9;
  }

  .exc-icon-dot {
    fill: var(--exc-accent);
  }

  .exc-float__lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  @keyframes excFloat {
    0%,
    100% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .exc-float {
      animation: none !important;
    }
  }

  .dark .art-exception-artwork {
    --exc-floor: rgb(0 0 0 / 50%);
    --exc-surface: rgb(18 24 38 / 90%);
    --exc-surface-float: rgb(22 29 46 / 88%);
    --exc-surface-inset: rgb(255 255 255 / 4.5%);
    --exc-border: rgb(255 255 255 / 9%);
    --exc-border-soft: rgb(255 255 255 / 6%);
    --exc-ink-strong: rgb(255 255 255 / 26%);
    --exc-ink-soft: rgb(255 255 255 / 11%);
    --exc-ink-muted: rgb(255 255 255 / 6%);
    --exc-shadow:
      0 28px 60px -20px rgb(0 0 0 / 72%), 0 6px 18px rgb(0 0 0 / 34%),
      inset 0 1px 0 rgb(255 255 255 / 9%);
    --exc-float-shadow:
      0 22px 44px -14px rgb(0 0 0 / 75%), 0 4px 12px rgb(0 0 0 / 35%),
      inset 0 1px 0 rgb(255 255 255 / 10%);
  }
</style>
