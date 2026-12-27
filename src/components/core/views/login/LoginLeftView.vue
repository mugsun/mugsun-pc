<!-- 登录、注册、忘记密码左侧零图片主题自适应视觉舞台（配置入口：src/config/modules/authStage.ts） -->
<template>
  <aside class="login-left-view" :class="`is-pattern-${effectivePattern}`">
    <!-- 可选自定义背景图（仅 pattern === 'custom' 且配置了图片时渲染，默认零图片） -->
    <template v-if="effectivePattern === 'custom'">
      <img
        v-if="customLightImage"
        class="stage-photo stage-photo--light"
        :src="customLightImage"
        alt=""
        aria-hidden="true"
        decoding="async"
      />
      <img
        v-if="customDarkImage"
        class="stage-photo stage-photo--dark"
        :src="customDarkImage"
        alt=""
        aria-hidden="true"
        decoding="async"
      />
    </template>

    <!-- 默认纯 CSS3 建筑长虹玻璃光场 / 极简工程网格 / 纯粹柔光场（自动跟随亮暗与任意主题主色） -->
    <template v-else>
      <div
        v-if="effectivePattern === 'fluted' || effectivePattern === 'grid'"
        class="stage-grid"
        aria-hidden="true"
      />
      <div class="stage-glow" aria-hidden="true" />
      <div v-if="effectivePattern === 'fluted'" class="stage-ribs" aria-hidden="true">
        <span class="stage-fin stage-fin--1" />
        <span class="stage-fin stage-fin--2" />
        <span class="stage-fin stage-fin--3" />
        <span class="stage-fin stage-fin--4" />
        <span class="stage-fin stage-fin--5" />
      </div>
    </template>

    <!-- 方向性柔光遮罩：保证左侧文案高对比清晰、右侧建筑肌理自然透出 -->
    <div class="stage-scrim" aria-hidden="true" />

    <!-- 顶部品牌栏 -->
    <div class="stage-top">
      <AuthBrandLogo class="icon" />
      <span v-if="versionBadge" class="stage-ver">{{ versionBadge }}</span>
    </div>

    <!-- 中部左对齐编辑式主体 + 毛玻璃特性展示卡 -->
    <div v-if="!hideContent" class="stage-main">
      <h2 v-if="headline" class="stage-headline">{{ headline }}</h2>
      <p v-if="subtitle" class="stage-desc">{{ subtitle }}</p>

      <div
        v-if="showShowcase"
        class="showcase-card"
        role="img"
        :aria-label="$t('pages.auth.leftView.stageAlt')"
      >
        <div v-if="cardTitle || cardStatus" class="showcase-card__head">
          <span v-if="cardTitle" class="showcase-card__title">{{ cardTitle }}</span>
          <span v-if="cardStatus" class="showcase-card__status">
            <span class="showcase-card__dot" aria-hidden="true" />
            {{ cardStatus }}
          </span>
        </div>

        <!-- 平滑贝塞尔活跃趋势示意曲线 + 纯 CSS 1:1 圆点标记（避免非等比缩放变椭圆） -->
        <div v-if="showTrend" class="showcase-chart" aria-hidden="true">
          <svg viewBox="0 0 420 96" preserveAspectRatio="none" class="showcase-chart__svg">
            <defs>
              <linearGradient id="stageCurveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="var(--stage-curve-fill-top)" />
                <stop offset="100%" stop-color="transparent" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="24"
              x2="420"
              y2="24"
              class="showcase-chart__grid"
              vector-effect="non-scaling-stroke"
            />
            <line
              x1="0"
              y1="52"
              x2="420"
              y2="52"
              class="showcase-chart__grid"
              vector-effect="non-scaling-stroke"
            />
            <line
              x1="0"
              y1="80"
              x2="420"
              y2="80"
              class="showcase-chart__grid"
              vector-effect="non-scaling-stroke"
            />
            <path
              d="M0,74 C44,72 68,62 112,58 C156,54 188,64 232,46 C276,28 310,36 354,22 C384,12 404,16 420,14 L420,96 L0,96 Z"
              fill="url(#stageCurveFill)"
            />
            <path
              d="M0,74 C44,72 68,62 112,58 C156,54 188,64 232,46 C276,28 310,36 354,22 C384,12 404,16 420,14"
              class="showcase-chart__line"
              fill="none"
              vector-effect="non-scaling-stroke"
            />
          </svg>
          <span class="showcase-chart__marker" />
        </div>

        <ul v-if="highlights.length" class="showcase-list">
          <li v-for="(item, idx) in highlights" :key="idx" class="showcase-row">
            <span class="showcase-row__label">
              <ArtSvgIcon :icon="item.icon" class="showcase-row__icon" />
              <span>{{ item.label }}</span>
            </span>
            <span class="showcase-row__val">{{ item.value }}</span>
          </li>
        </ul>
      </div>
    </div>

    <!-- 底部技术栈 / 版权 / 备案信息 -->
    <div v-if="footerItems.length" class="stage-foot">
      <template v-for="(item, idx) in footerItems" :key="idx">
        <span v-if="idx > 0" class="stage-foot__sep" aria-hidden="true" />
        <span>{{ item }}</span>
      </template>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import AppConfig from '@/config'
  import type { AuthStageConfig, AuthStagePattern } from '@/types/config'
  import AuthBrandLogo from './AuthBrandLogo.vue'

  defineProps<{
    hideContent?: boolean
  }>()

  const { t, te } = useI18n()

  const stageConfig: AuthStageConfig = AppConfig.authStage ?? { pattern: 'fluted' }

  const resolveText = (val?: string | false): string => {
    if (!val) return ''
    return te(val) ? t(val) : val
  }

  const customLightImage = computed(
    () => stageConfig.customImage?.light?.trim() || stageConfig.customImage?.dark?.trim() || ''
  )
  const customDarkImage = computed(
    () => stageConfig.customImage?.dark?.trim() || stageConfig.customImage?.light?.trim() || ''
  )
  const hasCustomImage = computed(() => Boolean(customLightImage.value || customDarkImage.value))

  const effectivePattern = computed<AuthStagePattern>(() =>
    stageConfig.pattern === 'custom' && !hasCustomImage.value ? 'fluted' : stageConfig.pattern
  )

  const versionBadge = computed(() =>
    stageConfig.versionBadge === false ? '' : (stageConfig.versionBadge ?? '').trim()
  )
  const headline = computed(() => resolveText(stageConfig.headline))
  const subtitle = computed(() => resolveText(stageConfig.subtitle))

  const cardTitle = computed(() => resolveText(stageConfig.showcase?.title))
  const cardStatus = computed(() => resolveText(stageConfig.showcase?.status))
  const showTrend = computed(() => stageConfig.showcase?.showTrend !== false)
  const highlights = computed(() =>
    (stageConfig.showcase?.highlights ?? []).map((item) => ({
      icon: item.icon,
      label: resolveText(item.label),
      value: resolveText(item.value)
    }))
  )
  const showShowcase = computed(
    () =>
      stageConfig.showShowcaseCard !== false &&
      Boolean(cardTitle.value || cardStatus.value || showTrend.value || highlights.value.length)
  )

  const footerItems = computed(() =>
    (stageConfig.footerItems ?? []).map((item) => resolveText(item)).filter(Boolean)
  )
</script>

<style lang="scss" scoped>
  .login-left-view {
    --stage-curve-stroke: var(--el-color-primary, #2b5ae0);
    --stage-canvas: #f2f5fb;
    --stage-curve-fill-top: rgb(43 90 224 / 18%);
    --stage-glow-a: rgb(43 90 224 / 16%);
    --stage-glow-b: rgb(43 90 224 / 9%);
    --stage-grid-line: rgb(15 23 42 / 4.5%);
    --stage-fin-base: rgb(255 255 255 / 44%);
    --stage-fin-edge: rgb(43 90 224 / 18%);
    --stage-fin-top-edge: rgb(255 255 255 / 92%);
    --stage-fin-groove-hi: rgb(255 255 255 / 62%);
    --stage-fin-groove-lo: rgb(15 23 42 / 5.5%);
    --stage-fin-sheen: rgb(43 90 224 / 7%);
    --stage-fin-shadow: rgb(15 23 42 / 10%);
    --stage-card-bg: rgb(255 255 255 / 72%);
    --stage-card-border: rgb(15 23 42 / 9%);
    --stage-card-shadow:
      0 24px 60px -24px rgb(15 23 42 / 14%), 0 2px 6px rgb(15 23 42 / 4%),
      inset 0 1px 0 rgb(255 255 255 / 80%);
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
    padding: 28px 56px 34px;
    overflow: hidden;
    background-color: var(--stage-canvas);
    border-right: 1px solid rgb(15 23 42 / 7%);
  }

  /* 现代浏览器实时混入任意主题主色，旧版浏览器保留上方校准回退值 */
  @supports (color: color-mix(in srgb, red, blue)) {
    .login-left-view {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 3.5%, #f2f5fb);
      --stage-curve-fill-top: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 18%, transparent);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 16%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 9%, transparent);
      --stage-fin-edge: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 18%, #fff);
      --stage-fin-sheen: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 7%, transparent);
    }
  }

  /* 可选自定义背景图（pattern === 'custom'） */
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

  /* Layer 1: 精密瑞士坐标网格（边缘径向淡出） */
  .stage-grid {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background-image:
      linear-gradient(to right, var(--stage-grid-line) 1px, transparent 1px),
      linear-gradient(to bottom, var(--stage-grid-line) 1px, transparent 1px);
    background-size: 48px 48px;
    -webkit-mask-image: radial-gradient(ellipse 88% 82% at 68% 44%, #000 32%, transparent 94%);
    mask-image: radial-gradient(ellipse 88% 82% at 68% 44%, #000 32%, transparent 94%);
  }

  /* Layer 2: 双源克制光学柔光场（主色自动折射进毛玻璃卡片与玻璃柱体） */
  .stage-glow {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background:
      radial-gradient(ellipse 72% 58% at 92% 14%, var(--stage-glow-a) 0%, transparent 68%),
      radial-gradient(ellipse 62% 48% at 18% 86%, var(--stage-glow-b) 0%, transparent 72%);
  }

  /* Layer 3: 5 层阶梯式竖纹长虹玻璃建筑体（skewY 保持纹路严格垂直、顶部切出 -18° 天际线） */
  .stage-ribs {
    position: absolute;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    pointer-events: none;
  }

  .stage-fin {
    position: absolute;
    bottom: -22%;
    box-sizing: border-box;
    background-color: var(--stage-fin-base);
    background-image:
      repeating-linear-gradient(
        90deg,
        var(--stage-fin-groove-hi) 0 1px,
        transparent 1px 6px,
        var(--stage-fin-groove-lo) 6px 7.5px,
        transparent 7.5px 12px
      ),
      linear-gradient(160deg, var(--stage-fin-sheen) 0%, transparent 48%, rgb(15 23 42 / 3%) 100%);
    border-top: 1px solid var(--stage-fin-top-edge);
    border-left: 1px solid var(--stage-fin-edge);
    box-shadow: -18px 0 38px -14px var(--stage-fin-shadow);
    transform: skewY(-18deg);
    transform-origin: top left;
  }

  .stage-fin--1 {
    left: 34%;
    width: 16%;
    height: 74%;
    opacity: 0.48;
  }

  .stage-fin--2 {
    left: 48%;
    width: 15%;
    height: 84%;
    opacity: 0.64;
  }

  .stage-fin--3 {
    left: 61%;
    width: 16%;
    height: 93%;
    opacity: 0.78;
  }

  .stage-fin--4 {
    left: 74%;
    width: 17%;
    height: 102%;
    opacity: 0.9;
  }

  .stage-fin--5 {
    left: 86%;
    width: 22%;
    height: 112%;
    opacity: 1;
  }

  /* Layer 4: 方向性柔光遮罩 */
  .stage-scrim {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background:
      linear-gradient(
        98deg,
        var(--stage-canvas) 0%,
        rgb(242 245 251 / 82%) 42%,
        rgb(242 245 251 / 12%) 100%
      ),
      linear-gradient(
        180deg,
        rgb(242 245 251 / 48%) 0%,
        transparent 22%,
        transparent 76%,
        rgb(242 245 251 / 62%) 100%
      );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .stage-scrim {
      background:
        linear-gradient(
          98deg,
          var(--stage-canvas) 0%,
          color-mix(in srgb, var(--stage-canvas) 82%, transparent) 42%,
          color-mix(in srgb, var(--stage-canvas) 10%, transparent) 100%
        ),
        linear-gradient(
          180deg,
          color-mix(in srgb, var(--stage-canvas) 48%, transparent) 0%,
          transparent 22%,
          transparent 76%,
          color-mix(in srgb, var(--stage-canvas) 62%, transparent) 100%
        );
    }
  }

  .is-pattern-custom .stage-scrim {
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
    background-color: rgb(255 255 255 / 62%);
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

  /* 毛玻璃特性展示卡 */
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
    position: relative;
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

  /* 严格 1:1 圆形节点标记（不受 SVG preserveAspectRatio="none" 拉伸影响） */
  .showcase-chart__marker {
    position: absolute;
    top: 22.92%;
    left: 84.28%;
    box-sizing: border-box;
    width: 9px;
    height: 9px;
    background-color: var(--stage-curve-stroke);
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 3px rgb(43 90 224 / 16%);
    transform: translate(-50%, -50%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .showcase-chart__marker {
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--stage-curve-stroke) 18%, transparent);
    }
  }

  .showcase-list {
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .showcase-row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 0;
    font-size: 13px;
    border-top: 1px solid var(--stage-row-border);
  }

  .showcase-row__label {
    display: inline-flex;
    flex-shrink: 0;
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
    text-align: right;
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
    --stage-canvas: #0b0f19;
    --stage-glow-a: rgb(43 90 224 / 22%);
    --stage-glow-b: rgb(43 90 224 / 13%);
    --stage-grid-line: rgb(255 255 255 / 4%);
    --stage-fin-base: rgb(20 26 42 / 58%);
    --stage-fin-edge: rgb(96 142 255 / 26%);
    --stage-fin-top-edge: rgb(255 255 255 / 16%);
    --stage-fin-groove-hi: rgb(255 255 255 / 6.5%);
    --stage-fin-groove-lo: rgb(0 0 0 / 32%);
    --stage-fin-sheen: rgb(43 90 224 / 14%);
    --stage-fin-shadow: rgb(0 0 0 / 56%);
    --stage-card-bg: rgb(18 23 36 / 70%);
    --stage-card-border: rgb(255 255 255 / 9%);
    --stage-card-shadow: 0 28px 64px -24px rgb(0 0 0 / 68%), inset 0 1px 0 rgb(255 255 255 / 8%);
    --stage-row-border: rgb(255 255 255 / 7%);
    --stage-ink-strong: #f1f5f9;
    --stage-ink-muted: #94a3b8;
    --stage-ink-subtle: #64748b;

    border-right-color: rgb(255 255 255 / 7%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .login-left-view {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 5%, #0b0f19);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 22%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 13%, transparent);
      --stage-fin-edge: color-mix(
        in srgb,
        var(--el-color-primary, #2b5ae0) 34%,
        rgb(255 255 255 / 14%)
      );
      --stage-fin-sheen: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 14%, transparent);
    }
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
        98deg,
        var(--stage-canvas) 0%,
        rgb(11 15 25 / 80%) 42%,
        rgb(11 15 25 / 12%) 100%
      ),
      linear-gradient(
        180deg,
        rgb(11 15 25 / 44%) 0%,
        transparent 22%,
        transparent 76%,
        rgb(11 15 25 / 64%) 100%
      );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .stage-scrim {
      background:
        linear-gradient(
          98deg,
          var(--stage-canvas) 0%,
          color-mix(in srgb, var(--stage-canvas) 80%, transparent) 42%,
          color-mix(in srgb, var(--stage-canvas) 10%, transparent) 100%
        ),
        linear-gradient(
          180deg,
          color-mix(in srgb, var(--stage-canvas) 44%, transparent) 0%,
          transparent 22%,
          transparent 76%,
          color-mix(in srgb, var(--stage-canvas) 64%, transparent) 100%
        );
    }
  }

  .dark .is-pattern-custom .stage-scrim {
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

  .dark .showcase-chart__marker {
    border-color: #0d1424;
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
