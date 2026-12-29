<!-- 分屏登录左侧主题自适应微立体玻璃工作台插画（零文字、零位图、自动跟随亮暗与任意主题主色） -->
<template>
  <div class="auth-hero-artwork" aria-hidden="true">
    <!-- 柔和光学光晕 + 细线轨道环 + 底部悬浮投影 -->
    <div class="hero-halo" />
    <div class="hero-orbit" />
    <div class="hero-floor" />

    <!-- 主微立体毛玻璃工作台窗口 -->
    <div class="hero-window">
      <div class="hero-chrome">
        <span class="hero-dot" />
        <span class="hero-dot" />
        <span class="hero-dot" />
        <span class="hero-chrome__bar" />
        <span class="hero-chrome__avatar" />
      </div>

      <div class="hero-body">
        <div class="hero-rail">
          <span class="hero-rail__active" />
          <span class="hero-rail__item" />
          <span class="hero-rail__item hero-rail__item--short" />
          <span class="hero-rail__item" />
          <span class="hero-rail__item hero-rail__item--mid" />
          <span class="hero-rail__foot" />
        </div>

        <div class="hero-content">
          <!-- 顶部 3 枚抽象指标微卡（纯几何，不含任何文字或假数字） -->
          <div class="hero-kpis">
            <div class="hero-kpi">
              <span class="hero-kpi__badge" />
              <div class="hero-kpi__lines">
                <span class="hero-sk hero-sk--strong hero-sk--w60" />
                <span class="hero-sk hero-sk--soft hero-sk--w80" />
              </div>
            </div>
            <div class="hero-kpi hero-kpi--bars">
              <span class="hero-bar hero-bar--1" />
              <span class="hero-bar hero-bar--2" />
              <span class="hero-bar hero-bar--3" />
              <span class="hero-bar hero-bar--4" />
            </div>
            <div class="hero-kpi hero-kpi--ring">
              <svg viewBox="0 0 28 28" class="hero-donut">
                <circle cx="14" cy="14" r="10.5" class="hero-donut__track" />
                <circle cx="14" cy="14" r="10.5" class="hero-donut__value" />
              </svg>
              <div class="hero-kpi__lines">
                <span class="hero-sk hero-sk--strong hero-sk--w55" />
                <span class="hero-sk hero-sk--soft hero-sk--w85" />
              </div>
            </div>
          </div>

          <!-- 中部平滑流线波纹面板 -->
          <div class="hero-wave">
            <svg viewBox="0 0 240 68" preserveAspectRatio="none" class="hero-wave__svg">
              <defs>
                <linearGradient :id="gradId" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--hero-wave-fill)" />
                  <stop offset="100%" stop-color="transparent" />
                </linearGradient>
              </defs>
              <line
                x1="0"
                y1="18"
                x2="240"
                y2="18"
                class="hero-wave__rule"
                vector-effect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1="38"
                x2="240"
                y2="38"
                class="hero-wave__rule"
                vector-effect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1="56"
                x2="240"
                y2="56"
                class="hero-wave__rule"
                vector-effect="non-scaling-stroke"
              />
              <path
                d="M0,52 C28,50 42,40 68,42 C94,44 108,26 138,30 C166,34 182,16 208,18 C222,19 232,14 240,12 L240,68 L0,68 Z"
                :fill="`url(#${gradId})`"
              />
              <path
                d="M0,52 C28,50 42,40 68,42 C94,44 108,26 138,30 C166,34 182,16 208,18 C222,19 232,14 240,12"
                class="hero-wave__line"
                fill="none"
                vector-effect="non-scaling-stroke"
              />
            </svg>
            <span class="hero-wave__marker" />
          </div>

          <!-- 底部 2 行抽象列表骨架 -->
          <div class="hero-rows">
            <div class="hero-row">
              <span class="hero-row__dot hero-row__dot--accent" />
              <span class="hero-sk hero-sk--soft hero-sk--w35" />
              <span class="hero-sk hero-sk--muted hero-sk--w25" />
              <span class="hero-row__pill" />
            </div>
            <div class="hero-row">
              <span class="hero-row__dot" />
              <span class="hero-sk hero-sk--soft hero-sk--w42" />
              <span class="hero-sk hero-sk--muted hero-sk--w18" />
              <span class="hero-row__pill hero-row__pill--muted" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 左下悬浮毛玻璃安全盾牌卡 -->
    <div class="hero-float hero-float--shield">
      <div class="hero-shield-icon">
        <svg viewBox="0 0 28 28" class="hero-shield-svg">
          <path
            d="M14 3.5L22 6.8V13.4C22 18.8 18.5 22.8 14 24.5C9.5 22.8 6 18.8 6 13.4V6.8L14 3.5Z"
            class="hero-shield-body"
          />
          <path d="M10.4 14L12.9 16.5L17.8 11.4" class="hero-shield-check" />
        </svg>
      </div>
      <div class="hero-float__lines">
        <span class="hero-sk hero-sk--strong hero-sk--w72" />
        <span class="hero-sk hero-sk--soft hero-sk--w48" />
      </div>
    </div>

    <!-- 右上悬浮毛玻璃三节点模块流卡 -->
    <div class="hero-float hero-float--nodes">
      <svg viewBox="0 0 76 42" class="hero-nodes-svg">
        <path d="M18 21 C30 21, 32 10, 44 10" class="hero-node-link" />
        <path d="M18 21 C30 21, 32 32, 44 32" class="hero-node-link" />
        <path d="M44 10 L62 10" class="hero-node-link hero-node-link--soft" />
        <path d="M44 32 L62 32" class="hero-node-link hero-node-link--soft" />
        <rect x="6" y="13" width="16" height="16" rx="5" class="hero-node hero-node--primary" />
        <circle cx="14" cy="21" r="2.6" class="hero-node__core" />
        <rect x="38" y="4" width="12" height="12" rx="4" class="hero-node" />
        <circle cx="44" cy="10" r="2" class="hero-node__dot" />
        <rect x="38" y="26" width="12" height="12" rx="4" class="hero-node" />
        <circle cx="44" cy="32" r="2" class="hero-node__dot" />
        <rect x="58" y="5" width="12" height="10" rx="3" class="hero-node hero-node--soft" />
        <rect x="58" y="27" width="12" height="10" rx="3" class="hero-node hero-node--soft" />
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
  defineOptions({ name: 'AuthHeroArtwork' })

  const gradId = `auth-hero-wave-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
</script>

<style lang="scss" scoped>
  .auth-hero-artwork {
    --hero-accent: var(--el-color-primary, #2b5ae0);
    --hero-halo: rgb(43 90 224 / 16%);
    --hero-orbit: rgb(43 90 224 / 15%);
    --hero-floor: rgb(15 23 42 / 9%);
    --hero-surface: rgb(255 255 255 / 92%);
    --hero-surface-float: rgb(255 255 255 / 88%);
    --hero-surface-inset: rgb(241 245 251 / 78%);
    --hero-border: rgb(15 23 42 / 8%);
    --hero-border-soft: rgb(15 23 42 / 6%);
    --hero-ink-strong: rgb(15 23 42 / 22%);
    --hero-ink-soft: rgb(15 23 42 / 10%);
    --hero-ink-muted: rgb(15 23 42 / 6%);
    --hero-accent-soft: rgb(43 90 224 / 14%);
    --hero-accent-mid: rgb(43 90 224 / 36%);
    --hero-wave-fill: rgb(43 90 224 / 20%);
    --hero-shadow:
      0 26px 56px -22px rgb(15 23 42 / 18%), 0 6px 16px -6px rgb(15 23 42 / 6%),
      inset 0 1px 0 rgb(255 255 255 / 92%);
    --hero-float-shadow:
      0 18px 36px -14px rgb(15 23 42 / 20%), 0 2px 8px rgb(15 23 42 / 5%),
      inset 0 1px 0 rgb(255 255 255 / 92%);

    position: relative;
    width: 100%;
    max-width: 460px;
    aspect-ratio: 460 / 320;
    pointer-events: none;
    user-select: none;
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .auth-hero-artwork {
      --hero-halo: color-mix(in srgb, var(--hero-accent) 18%, transparent);
      --hero-orbit: color-mix(in srgb, var(--hero-accent) 16%, transparent);
      --hero-accent-soft: color-mix(in srgb, var(--hero-accent) 13%, transparent);
      --hero-accent-mid: color-mix(in srgb, var(--hero-accent) 38%, transparent);
      --hero-wave-fill: color-mix(in srgb, var(--hero-accent) 22%, transparent);
    }
  }

  .hero-halo {
    position: absolute;
    inset: -12% 2% -6%;
    background: radial-gradient(ellipse 68% 62% at 50% 48%, var(--hero-halo) 0%, transparent 72%);
  }

  .hero-orbit {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 78%;
    aspect-ratio: 1;
    border: 1px dashed var(--hero-orbit);
    border-radius: 50%;
    opacity: 0.72;
    transform: translate(-50%, -50%);
  }

  .hero-floor {
    position: absolute;
    right: 12%;
    bottom: 2%;
    left: 12%;
    height: 18px;
    background: radial-gradient(ellipse at center, var(--hero-floor) 0%, transparent 72%);
    filter: blur(4px);
  }

  /* 主微立体毛玻璃工作台窗口 */
  .hero-window {
    position: absolute;
    inset: 10% 8% 12%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background-color: var(--hero-surface);
    border: 1px solid var(--hero-border);
    border-radius: 16px;
    box-shadow: var(--hero-shadow);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
  }

  .hero-chrome {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    height: 28px;
    padding: 0 12px;
    border-bottom: 1px solid var(--hero-border-soft);
  }

  .hero-dot {
    width: 6px;
    height: 6px;
    background-color: var(--hero-ink-soft);
    border-radius: 50%;
  }

  .hero-chrome__bar {
    width: 82px;
    height: 8px;
    margin: 0 auto;
    background-color: var(--hero-surface-inset);
    border: 1px solid var(--hero-border-soft);
    border-radius: 999px;
  }

  .hero-chrome__avatar {
    width: 11px;
    height: 11px;
    background-color: var(--hero-accent-soft);
    border: 1px solid var(--hero-accent-mid);
    border-radius: 50%;
  }

  .hero-body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .hero-rail {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 9px;
    width: 20%;
    padding: 12px 10px;
    background-color: var(--hero-surface-inset);
    border-right: 1px solid var(--hero-border-soft);
  }

  .hero-rail__active {
    height: 11px;
    background-color: var(--hero-accent);
    border-radius: 4px;
    opacity: 0.92;
  }

  .hero-rail__item {
    width: 84%;
    height: 6px;
    background-color: var(--hero-ink-soft);
    border-radius: 999px;
  }

  .hero-rail__item--short {
    width: 60%;
  }

  .hero-rail__item--mid {
    width: 72%;
  }

  .hero-rail__foot {
    height: 10px;
    margin-top: auto;
    background-color: var(--hero-ink-muted);
    border: 1px solid var(--hero-border-soft);
    border-radius: 4px;
  }

  .hero-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 12px;
  }

  .hero-kpis {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .hero-kpi {
    display: flex;
    gap: 7px;
    align-items: center;
    height: 44px;
    padding: 0 9px;
    background-color: var(--hero-surface-inset);
    border: 1px solid var(--hero-border-soft);
    border-radius: 9px;
  }

  .hero-kpi__badge {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    background-color: var(--hero-accent-soft);
    border: 1px solid var(--hero-accent-mid);
    border-radius: 6px;
  }

  .hero-kpi__lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .hero-kpi--bars {
    gap: 4px;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 10px;
  }

  .hero-bar {
    width: 7px;
    background-color: var(--hero-accent-mid);
    border-radius: 2px;
  }

  .hero-bar--1 {
    height: 10px;
  }

  .hero-bar--2 {
    height: 16px;
  }

  .hero-bar--3 {
    height: 13px;
  }

  .hero-bar--4 {
    height: 22px;
    background-color: var(--hero-accent);
  }

  .hero-kpi--ring {
    gap: 6px;
  }

  .hero-donut {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    transform: rotate(-90deg);
  }

  .hero-donut__track {
    fill: none;
    stroke: var(--hero-ink-soft);
    stroke-width: 3;
  }

  .hero-donut__value {
    fill: none;
    stroke: var(--hero-accent);
    stroke-width: 3;
    stroke-linecap: round;
    stroke-dasharray: 46 66;
  }

  .hero-wave {
    position: relative;
    flex: 1;
    min-height: 62px;
    overflow: hidden;
    background-color: var(--hero-surface-inset);
    border: 1px solid var(--hero-border-soft);
    border-radius: 9px;
  }

  .hero-wave__svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .hero-wave__rule {
    stroke: var(--hero-ink-muted);
    stroke-width: 1;
    stroke-dasharray: 2 4;
  }

  .hero-wave__line {
    fill: none;
    stroke: var(--hero-accent);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* 严格 1:1 圆形节点锚点（不受 preserveAspectRatio="none" 拉伸影响） */
  .hero-wave__marker {
    position: absolute;
    top: 26.47%;
    left: 86.67%;
    box-sizing: border-box;
    width: 8px;
    height: 8px;
    background-color: var(--hero-accent);
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 3px var(--hero-accent-soft);
    transform: translate(-50%, -50%);
  }

  .hero-rows {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hero-row {
    display: flex;
    gap: 8px;
    align-items: center;
    height: 22px;
    padding: 0 10px;
    background-color: var(--hero-surface-inset);
    border: 1px solid var(--hero-border-soft);
    border-radius: 7px;
  }

  .hero-row__dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    background-color: var(--hero-ink-soft);
    border-radius: 50%;
  }

  .hero-row__dot--accent {
    background-color: var(--hero-accent);
  }

  .hero-row__pill {
    width: 24px;
    height: 8px;
    margin-left: auto;
    background-color: var(--hero-accent-soft);
    border-radius: 999px;
  }

  .hero-row__pill--muted {
    background-color: var(--hero-ink-soft);
  }

  /* 通用抽象骨架条 */
  .hero-sk {
    display: block;
    height: 5px;
    border-radius: 999px;
  }

  .hero-sk--strong {
    height: 6px;
    background-color: var(--hero-ink-strong);
  }

  .hero-sk--soft {
    background-color: var(--hero-ink-soft);
  }

  .hero-sk--muted {
    background-color: var(--hero-ink-muted);
  }

  .hero-sk--w18 {
    width: 18%;
  }

  .hero-sk--w25 {
    width: 25%;
  }

  .hero-sk--w35 {
    width: 35%;
  }

  .hero-sk--w42 {
    width: 42%;
  }

  .hero-sk--w48 {
    width: 48%;
  }

  .hero-sk--w55 {
    width: 55%;
  }

  .hero-sk--w60 {
    width: 60%;
  }

  .hero-sk--w72 {
    width: 72%;
  }

  .hero-sk--w80 {
    width: 80%;
  }

  .hero-sk--w85 {
    width: 85%;
  }

  /* 悬浮毛玻璃附属卡 */
  .hero-float {
    position: absolute;
    display: flex;
    align-items: center;
    background-color: var(--hero-surface-float);
    border: 1px solid var(--hero-border);
    border-radius: 14px;
    box-shadow: var(--hero-float-shadow);
    -webkit-backdrop-filter: blur(14px);
    backdrop-filter: blur(14px);
  }

  .hero-float--shield {
    bottom: 6%;
    left: 1%;
    gap: 10px;
    width: 132px;
    padding: 11px 12px;
    animation: heroFloatA 6.4s ease-in-out infinite;
  }

  .hero-shield-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    background-color: var(--hero-accent-soft);
    border: 1px solid var(--hero-accent-mid);
    border-radius: 10px;
  }

  .hero-shield-svg {
    width: 20px;
    height: 20px;
  }

  .hero-shield-body {
    fill: var(--hero-accent-soft);
    stroke: var(--hero-accent);
    stroke-width: 1.7;
    stroke-linejoin: round;
  }

  .hero-shield-check {
    fill: none;
    stroke: var(--hero-accent);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .hero-float__lines {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .hero-float--nodes {
    top: 3%;
    right: 1%;
    padding: 10px 12px;
    animation: heroFloatB 7.2s ease-in-out infinite;
  }

  .hero-nodes-svg {
    display: block;
    width: 82px;
    height: 45px;
  }

  .hero-node-link {
    fill: none;
    stroke: var(--hero-accent-mid);
    stroke-width: 1.4;
    stroke-linecap: round;
  }

  .hero-node-link--soft {
    stroke: var(--hero-ink-soft);
  }

  .hero-node {
    fill: var(--hero-surface);
    stroke: var(--hero-border);
    stroke-width: 1.2;
  }

  .hero-node--primary {
    fill: var(--hero-accent);
    stroke: var(--hero-accent);
  }

  .hero-node--soft {
    fill: var(--hero-surface-inset);
    stroke: var(--hero-border-soft);
  }

  .hero-node__core {
    fill: #fff;
  }

  .hero-node__dot {
    fill: var(--hero-accent);
  }

  @keyframes heroFloatA {
    0%,
    100% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-5px);
    }
  }

  @keyframes heroFloatB {
    0%,
    100% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(5px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hero-float--shield,
    .hero-float--nodes {
      animation: none !important;
    }
  }

  /* 暗色模式：细腻深石板玻璃与微高光描边 */
  .dark .auth-hero-artwork {
    --hero-halo: rgb(59 105 230 / 22%);
    --hero-orbit: rgb(96 142 255 / 16%);
    --hero-floor: rgb(0 0 0 / 48%);
    --hero-surface: rgb(18 24 38 / 90%);
    --hero-surface-float: rgb(22 29 46 / 88%);
    --hero-surface-inset: rgb(255 255 255 / 4%);
    --hero-border: rgb(255 255 255 / 9%);
    --hero-border-soft: rgb(255 255 255 / 6%);
    --hero-ink-strong: rgb(255 255 255 / 26%);
    --hero-ink-soft: rgb(255 255 255 / 11%);
    --hero-ink-muted: rgb(255 255 255 / 6%);
    --hero-accent-soft: rgb(59 105 230 / 18%);
    --hero-accent-mid: rgb(96 142 255 / 42%);
    --hero-wave-fill: rgb(59 105 230 / 24%);
    --hero-shadow:
      0 30px 64px -20px rgb(0 0 0 / 72%), 0 6px 18px rgb(0 0 0 / 34%),
      inset 0 1px 0 rgb(255 255 255 / 9%);
    --hero-float-shadow:
      0 22px 44px -14px rgb(0 0 0 / 75%), 0 4px 12px rgb(0 0 0 / 35%),
      inset 0 1px 0 rgb(255 255 255 / 10%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .auth-hero-artwork {
      --hero-halo: color-mix(in srgb, var(--hero-accent) 24%, transparent);
      --hero-orbit: color-mix(in srgb, var(--hero-accent) 20%, transparent);
      --hero-accent-soft: color-mix(in srgb, var(--hero-accent) 18%, transparent);
      --hero-accent-mid: color-mix(in srgb, var(--hero-accent) 44%, transparent);
      --hero-wave-fill: color-mix(in srgb, var(--hero-accent) 26%, transparent);
    }
  }

  .dark .hero-wave__marker {
    border-color: #111622;
  }
</style>
