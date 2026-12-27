<!-- 登录、注册、忘记密码左侧品牌编辑式视觉舞台（Mugsun） -->
<template>
  <aside class="login-left-view">
    <!-- 全幅双主题建筑玻璃摄影底图（亮/暗几何严格对齐，切主题无缝切换） -->
    <img
      class="stage-photo stage-photo--light"
      :src="authBgLight"
      alt=""
      aria-hidden="true"
      decoding="async"
    />
    <img
      class="stage-photo stage-photo--dark"
      :src="authBgDark"
      alt=""
      aria-hidden="true"
      decoding="async"
    />
    <!-- 方向性柔光遮罩：保证左侧文案高对比清晰、右侧建筑肌理自然透出 -->
    <div class="stage-scrim" aria-hidden="true" />

    <!-- 顶部品牌栏 -->
    <div class="stage-top">
      <AuthBrandLogo class="icon" />
      <span class="stage-ver">v1.0</span>
    </div>

    <!-- 中部左对齐编辑式主体 + 毛玻璃运行基线展示卡 -->
    <div class="stage-main">
      <h2 class="stage-headline">{{ $t('login.leftView.title') }}</h2>
      <p class="stage-desc">{{ $t('login.leftView.subTitle') }}</p>

      <div class="showcase-card" role="img" :aria-label="$t('pages.auth.leftView.stageAlt')">
        <div class="showcase-card__head">
          <span class="showcase-card__title">{{ $t('pages.auth.leftView.cardTitle') }}</span>
          <span class="showcase-card__status">
            <span class="showcase-card__dot" aria-hidden="true" />
            {{ $t('pages.auth.leftView.cardStatus') }}
          </span>
        </div>

        <!-- 平滑贝塞尔活跃趋势示意曲线（极简数据美学） -->
        <div class="showcase-chart" aria-hidden="true">
          <svg viewBox="0 0 420 96" preserveAspectRatio="none" class="showcase-chart__svg">
            <defs>
              <linearGradient id="stageCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--stage-curve-fill-top)" />
                <stop offset="100%" stop-color="transparent" />
              </linearGradient>
            </defs>
            <line x1="0" y1="24" x2="420" y2="24" class="showcase-chart__grid" />
            <line x1="0" y1="52" x2="420" y2="52" class="showcase-chart__grid" />
            <line x1="0" y1="80" x2="420" y2="80" class="showcase-chart__grid" />
            <path
              d="M0,74 C44,72 68,62 112,58 C156,54 188,64 232,46 C276,28 310,36 354,22 C384,12 404,16 420,14 L420,96 L0,96 Z"
              fill="url(#stageCurveFill)"
            />
            <path
              d="M0,74 C44,72 68,62 112,58 C156,54 188,64 232,46 C276,28 310,36 354,22 C384,12 404,16 420,14"
              class="showcase-chart__line"
              fill="none"
            />
            <circle cx="354" cy="22" r="4" class="showcase-chart__node-ring" />
            <circle cx="354" cy="22" r="2.2" class="showcase-chart__node" />
          </svg>
        </div>

        <ul class="showcase-list">
          <li class="showcase-row">
            <span class="showcase-row__label">
              <ArtSvgIcon icon="ri:building-line" class="showcase-row__icon" />
              <span>{{ $t('pages.auth.leftView.pillarTenant') }}</span>
            </span>
            <span class="showcase-row__val">{{ $t('pages.auth.leftView.cardMetricA') }}</span>
          </li>
          <li class="showcase-row">
            <span class="showcase-row__label">
              <ArtSvgIcon icon="ri:lock-2-line" class="showcase-row__icon" />
              <span>{{ $t('pages.auth.leftView.pillarCaptcha') }}</span>
            </span>
            <span class="showcase-row__val">{{ $t('pages.auth.leftView.cardMetricB') }}</span>
          </li>
          <li class="showcase-row">
            <span class="showcase-row__label">
              <ArtSvgIcon icon="ri:shield-keyhole-line" class="showcase-row__icon" />
              <span>{{ $t('pages.auth.leftView.pillarCrypto') }}</span>
            </span>
            <span class="showcase-row__val">{{ $t('pages.auth.leftView.cardMetricC') }}</span>
          </li>
        </ul>
      </div>
    </div>

    <!-- 底部技术栈信任条 -->
    <div class="stage-foot">
      <span>Spring Boot 4</span>
      <span class="stage-foot__sep" aria-hidden="true" />
      <span>Vue 3</span>
      <span class="stage-foot__sep" aria-hidden="true" />
      <span>PG / MySQL / DM8 / openGauss / Kingbase / Oracle</span>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import AuthBrandLogo from './AuthBrandLogo.vue'
  import authBgLight from '@/assets/images/auth/auth-bg-light.webp'
  import authBgDark from '@/assets/images/auth/auth-bg-dark.webp'

  defineProps<{
    hideContent?: boolean
  }>()
</script>

<style lang="scss" scoped>
  .login-left-view {
    --stage-curve-stroke: var(--el-color-primary, #2b5ae0);
    --stage-curve-fill-top: rgb(43 90 224 / 18%);
    --stage-grid-line: rgb(15 23 42 / 5%);
    --stage-card-bg: rgb(255 255 255 / 72%);
    --stage-card-border: rgb(15 23 42 / 9%);
    --stage-card-shadow: 0 24px 60px -24px rgb(15 23 42 / 14%), 0 2px 6px rgb(15 23 42 / 4%);
    --stage-row-border: rgb(15 23 42 / 7%);
    --stage-ink-strong: #0f172a;
    --stage-ink-muted: #475569;
    --stage-ink-subtle: #64748b;

    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 50vw;
    min-width: 520px;
    max-width: 780px;
    height: 100%;
    padding: 36px 56px 34px;
    overflow: hidden;
    background-color: #eef3fb;
    border-right: 1px solid rgb(15 23 42 / 7%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .login-left-view {
      --stage-curve-fill-top: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 18%, transparent);
    }
  }

  /* 全幅建筑摄影底图：亮暗同机位叠放，纯 opacity 零位移切换 */
  .stage-photo {
    position: absolute;
    inset: 0;
    z-index: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    user-select: none;
    object-fit: cover;
    object-position: right center;
    transition: opacity 0.35s ease;
  }

  .stage-photo--light {
    opacity: 1;
  }

  .stage-photo--dark {
    opacity: 0;
  }

  .stage-scrim {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background:
      linear-gradient(
        96deg,
        rgb(241 245 251 / 90%) 0%,
        rgb(241 245 251 / 68%) 46%,
        rgb(241 245 251 / 12%) 100%
      ),
      linear-gradient(
        180deg,
        rgb(241 245 251 / 46%) 0%,
        transparent 24%,
        transparent 74%,
        rgb(235 241 249 / 64%) 100%
      );
  }

  .stage-top {
    position: relative;
    z-index: 10;
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .stage-ver {
    padding: 3px 8px;
    font-family: var(--art-font-mono, ui-monospace, 'SFMono-Regular', monospace);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.2;
    color: var(--stage-ink-muted);
    background-color: rgb(255 255 255 / 60%);
    border: 1px solid rgb(15 23 42 / 9%);
    border-radius: 999px;
  }

  .stage-main {
    position: relative;
    z-index: 10;
    width: 100%;
    max-width: 480px;
    margin: auto 0;
    animation: stageFadeIn 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .stage-headline {
    margin: 0;
    font-size: clamp(28px, 2.5vw, 34px);
    font-weight: 600;
    line-height: 1.26;
    color: var(--stage-ink-strong);
    letter-spacing: -0.025em;
  }

  .stage-desc {
    max-width: 420px;
    margin: 14px 0 32px;
    font-size: 15px;
    line-height: 1.65;
    color: var(--stage-ink-muted);
  }

  /* 毛玻璃运行基线展示卡（真实排版 + 1px 高光描边 + 柔光层次阴影） */
  .showcase-card {
    box-sizing: border-box;
    padding: 20px 22px 14px;
    background-color: var(--stage-card-bg);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    border: 1px solid var(--stage-card-border);
    border-radius: 14px;
    box-shadow: var(--stage-card-shadow);
  }

  .showcase-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }

  .showcase-card__title {
    font-size: 13px;
    font-weight: 600;
    color: var(--stage-ink-strong);
    letter-spacing: -0.01em;
  }

  .showcase-card__status {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    font-weight: 500;
    color: #0e7a56;
  }

  .showcase-card__dot {
    width: 6px;
    height: 6px;
    background-color: #10b981;
    border-radius: 50%;
    box-shadow: 0 0 0 3px rgb(16 185 129 / 18%);
  }

  .showcase-chart {
    width: 100%;
    height: 88px;
    margin-bottom: 14px;
    overflow: hidden;
    border-radius: 8px;
  }

  .showcase-chart__svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .showcase-chart__grid {
    stroke: var(--stage-row-border);
    stroke-dasharray: 3 4;
    stroke-width: 1;
  }

  .showcase-chart__line {
    fill: none;
    stroke: var(--stage-curve-stroke);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
  }

  .showcase-chart__node-ring {
    fill: #fff;
    stroke: var(--stage-curve-stroke);
    stroke-width: 1.5;
  }

  .showcase-chart__node {
    fill: var(--stage-curve-stroke);
  }

  .showcase-list {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .showcase-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 0;
    font-size: 13px;
    border-top: 1px solid var(--stage-row-border);
  }

  .showcase-row__label {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    color: var(--stage-ink-muted);
  }

  .showcase-row__icon {
    font-size: 15px;
    color: var(--stage-curve-stroke);
  }

  .showcase-row__val {
    font-family: var(--art-font-mono, ui-monospace, 'SFMono-Regular', monospace);
    font-size: 12px;
    font-weight: 500;
    color: var(--stage-ink-strong);
  }

  .stage-foot {
    position: relative;
    z-index: 10;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    font-size: 12px;
    color: var(--stage-ink-subtle);
    letter-spacing: 0.01em;
  }

  .stage-foot__sep {
    width: 3px;
    height: 3px;
    background-color: var(--stage-ink-subtle);
    border-radius: 50%;
    opacity: 0.55;
  }

  @keyframes stageFadeIn {
    from {
      opacity: 0;
      transform: translateY(10px);
    }

    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .stage-main {
      animation: none !important;
    }
  }

  /* 暗色模式：无缝衔接右侧 #0e1118 面板 */
  .dark .login-left-view {
    --stage-grid-line: rgb(255 255 255 / 5%);
    --stage-card-bg: rgb(18 23 36 / 72%);
    --stage-card-border: rgb(255 255 255 / 9%);
    --stage-card-shadow: 0 28px 64px -24px rgb(0 0 0 / 65%), inset 0 1px 0 rgb(255 255 255 / 6%);
    --stage-row-border: rgb(255 255 255 / 7%);
    --stage-ink-strong: #f1f5f9;
    --stage-ink-muted: #94a3b8;
    --stage-ink-subtle: #64748b;

    background-color: #0b101b;
    border-right-color: rgb(255 255 255 / 7%);
  }

  .dark .stage-photo--light {
    opacity: 0;
  }

  .dark .stage-photo--dark {
    opacity: 1;
  }

  .dark .stage-scrim {
    background:
      linear-gradient(
        96deg,
        rgb(11 16 27 / 90%) 0%,
        rgb(11 16 27 / 66%) 46%,
        rgb(11 16 27 / 14%) 100%
      ),
      linear-gradient(
        180deg,
        rgb(11 16 27 / 42%) 0%,
        transparent 24%,
        transparent 74%,
        rgb(11 16 27 / 64%) 100%
      );
  }

  .dark .stage-ver {
    color: #cbd5e1;
    background-color: rgb(255 255 255 / 6%);
    border-color: rgb(255 255 255 / 12%);
  }

  .dark .showcase-card__status {
    color: #34d399;
  }

  .dark .showcase-chart__node-ring {
    fill: #0d1424;
  }

  /* 矮视口收紧留白 */
  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-height: 700px) {
    .login-left-view {
      padding: 24px 40px;
    }

    .stage-desc {
      margin: 10px 0 20px;
      font-size: 14px;
    }

    .showcase-card {
      padding: 16px 18px 10px;
    }

    .showcase-chart {
      height: 68px;
      margin-bottom: 10px;
    }
  }

  /* 窄屏与平板收起左栏 */
  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-width: 1180px) {
    .login-left-view {
      display: none;
    }
  }
</style>
