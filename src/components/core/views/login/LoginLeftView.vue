<!-- 登录、注册、忘记密码零图片主题自适应视觉舞台（split 大厂分屏大留白 / center 全幅背景） -->
<template>
  <aside
    class="login-left-view"
    :class="[`is-layout-${effectiveLayout}`, `is-pattern-${effectivePattern}`]"
    :aria-label="effectiveLayout === 'split' ? $t('pages.auth.leftView.stageAlt') : undefined"
    :aria-hidden="effectiveLayout === 'center' ? true : undefined"
  >
    <!-- 可选企业全幅背景图（仅 pattern === 'custom' 且配置了图片时渲染，默认零图片） -->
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

    <!-- 默认纯 CSS3 精工坐标网格 / 建筑长虹玻璃光场 / 纯粹柔光（自动跟随亮暗与任意主题主色） -->
    <template v-else>
      <div
        v-if="effectivePattern === 'grid' || effectivePattern === 'fluted'"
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

    <!-- 方向性柔光遮罩 -->
    <div class="stage-scrim" aria-hidden="true" />

    <!-- 分屏模式大留白舞台：品牌 + 主题自适应微立体主图 + 简短标语 + 版权 -->
    <template v-if="effectiveLayout === 'split'">
      <div class="stage-top">
        <AuthBrandLogo class="icon" />
      </div>

      <div
        v-if="!hideContent"
        class="stage-center"
        :class="{ 'is-minimal': effectiveHeroStyle === 'minimal' }"
      >
        <div v-if="effectiveHeroStyle === 'artwork'" class="stage-hero">
          <AuthHeroArtwork />
        </div>
        <div v-else-if="effectiveHeroStyle === 'custom'" class="stage-hero stage-hero--custom">
          <img
            v-if="customHeroLight"
            class="stage-hero-img stage-hero-img--light"
            :src="customHeroLight"
            alt=""
            aria-hidden="true"
            decoding="async"
          />
          <img
            v-if="customHeroDark"
            class="stage-hero-img stage-hero-img--dark"
            :src="customHeroDark"
            alt=""
            aria-hidden="true"
            decoding="async"
          />
        </div>

        <div v-if="headline || subtitle" class="stage-copy">
          <span
            v-if="effectiveHeroStyle === 'minimal'"
            class="stage-accent-bar"
            aria-hidden="true"
          />
          <h2 v-if="headline" class="stage-headline">{{ headline }}</h2>
          <p v-if="subtitle" class="stage-desc">{{ subtitle }}</p>
        </div>
      </div>

      <div v-if="copyright" class="stage-foot">
        <span>{{ copyright }}</span>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
  import { useAuthStage } from '@/hooks/core/useAuthStage'
  import type { AuthHeroStyle, AuthLayoutMode, AuthStagePattern } from '@/types/config'
  import AuthBrandLogo from './AuthBrandLogo.vue'
  import AuthHeroArtwork from './AuthHeroArtwork.vue'

  const props = defineProps<{
    layout?: AuthLayoutMode
    hideContent?: boolean
  }>()

  const { stageConfig, resolveStageText } = useAuthStage()

  const effectiveLayout = computed<AuthLayoutMode>(
    () => props.layout ?? stageConfig.layout ?? 'split'
  )

  const customLightImage = computed(
    () => stageConfig.customImage?.light?.trim() || stageConfig.customImage?.dark?.trim() || ''
  )
  const customDarkImage = computed(
    () => stageConfig.customImage?.dark?.trim() || stageConfig.customImage?.light?.trim() || ''
  )
  const hasCustomImage = computed(() => Boolean(customLightImage.value || customDarkImage.value))

  const effectivePattern = computed<AuthStagePattern>(() =>
    stageConfig.pattern === 'custom' && !hasCustomImage.value ? 'grid' : stageConfig.pattern
  )

  const customHeroLight = computed(
    () => stageConfig.heroImage?.light?.trim() || stageConfig.heroImage?.dark?.trim() || ''
  )
  const customHeroDark = computed(
    () => stageConfig.heroImage?.dark?.trim() || stageConfig.heroImage?.light?.trim() || ''
  )
  const hasCustomHeroImage = computed(() => Boolean(customHeroLight.value || customHeroDark.value))

  const effectiveHeroStyle = computed<AuthHeroStyle>(() => {
    const style = stageConfig.heroStyle ?? 'artwork'
    return style === 'custom' && !hasCustomHeroImage.value ? 'artwork' : style
  })

  const headline = computed(() => resolveStageText(stageConfig.headline))
  const subtitle = computed(() => resolveStageText(stageConfig.subtitle))
  const copyright = computed(() => resolveStageText(stageConfig.copyright))
</script>

<style lang="scss" scoped>
  .login-left-view {
    --stage-canvas: #f3f6fc;
    --stage-glow-a: rgb(43 90 224 / 13%);
    --stage-glow-b: rgb(43 90 224 / 7%);
    --stage-grid-line: rgb(15 23 42 / 3.8%);
    --stage-fin-base: rgb(255 255 255 / 44%);
    --stage-fin-edge: rgb(43 90 224 / 18%);
    --stage-fin-top-edge: rgb(255 255 255 / 92%);
    --stage-fin-groove-hi: rgb(255 255 255 / 62%);
    --stage-fin-groove-lo: rgb(15 23 42 / 5.5%);
    --stage-fin-sheen: rgb(43 90 224 / 7%);
    --stage-fin-shadow: rgb(15 23 42 / 10%);
    --stage-ink-strong: #0f172a;
    --stage-ink-muted: #475569;
    --stage-ink-subtle: #64748b;

    position: relative;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background-color: var(--stage-canvas);
  }

  /* 居中极简模式：全幅铺底，任何视口宽度均保留精工画布 */
  .login-left-view.is-layout-center {
    --stage-canvas: #f6f8fc;
    --stage-glow-a: rgb(43 90 224 / 13%);
    --stage-glow-b: rgb(43 90 224 / 6%);

    position: absolute;
    inset: 0;
    z-index: 0;
    width: 100%;
    min-width: 0;
    max-width: none;
    height: 100%;
    padding: 0;
    pointer-events: none;
    border-right: 0;
  }

  /* 大厂左右分屏·大留白模式 */
  .login-left-view.is-layout-split {
    width: 54vw;
    min-width: 520px;
    max-width: 820px;
    height: 100%;
    padding: 28px 48px;
    border-right: 1px solid rgb(15 23 42 / 6%);
  }

  /* 现代浏览器实时混入任意主题主色，旧版浏览器保留上方校准回退值 */
  @supports (color: color-mix(in srgb, red, blue)) {
    .login-left-view.is-layout-center {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 2.5%, #f6f8fc);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 13%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 6%, transparent);
    }

    .login-left-view.is-layout-split {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 4%, #f3f6fc);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 13%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 7%, transparent);
    }

    .login-left-view {
      --stage-fin-edge: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 18%, #fff);
      --stage-fin-sheen: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 7%, transparent);
    }
  }

  /* 可选企业全幅背景图（pattern === 'custom'） */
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

  .is-layout-center .stage-photo {
    object-position: center;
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
    -webkit-mask-image: radial-gradient(ellipse 84% 78% at 50% 46%, #000 30%, transparent 92%);
    mask-image: radial-gradient(ellipse 84% 78% at 50% 46%, #000 30%, transparent 92%);
  }

  /* Layer 2: 柔和双源光学柔光场 */
  .stage-glow {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background:
      radial-gradient(ellipse 68% 50% at 54% 6%, var(--stage-glow-a) 0%, transparent 72%),
      radial-gradient(ellipse 58% 44% at 16% 92%, var(--stage-glow-b) 0%, transparent 72%);
  }

  .is-layout-center .stage-glow {
    background:
      radial-gradient(ellipse 64% 46% at 50% -8%, var(--stage-glow-a) 0%, transparent 70%),
      radial-gradient(ellipse 56% 38% at 50% 106%, var(--stage-glow-b) 0%, transparent 72%);
  }

  /* Layer 3: 可选 5 层阶梯式竖纹长虹玻璃建筑体（pattern === 'fluted'） */
  .stage-ribs {
    position: absolute;
    inset: 0;
    z-index: 1;
    overflow: hidden;
    pointer-events: none;
  }

  .is-layout-center .stage-ribs {
    opacity: 0.45;
    -webkit-mask-image: radial-gradient(ellipse 88% 82% at 50% 50%, #000 38%, transparent 96%);
    mask-image: radial-gradient(ellipse 88% 82% at 50% 50%, #000 38%, transparent 96%);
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

  /* Layer 4: 轻柔晕影遮罩 */
  .stage-scrim {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    background: radial-gradient(
      ellipse 90% 84% at 50% 48%,
      transparent 48%,
      rgb(243 246 252 / 68%) 100%
    );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .stage-scrim {
      background: radial-gradient(
        ellipse 90% 84% at 50% 48%,
        transparent 48%,
        color-mix(in srgb, var(--stage-canvas) 68%, transparent) 100%
      );
    }
  }

  .is-pattern-custom .stage-scrim {
    background:
      linear-gradient(
        96deg,
        rgb(241 245 251 / 88%) 0%,
        rgb(241 245 251 / 64%) 48%,
        rgb(241 245 251 / 14%) 100%
      ),
      linear-gradient(
        180deg,
        rgb(241 245 251 / 46%) 0%,
        transparent 24%,
        transparent 74%,
        rgb(235 241 249 / 64%) 100%
      );
  }

  .is-layout-center.is-pattern-custom .stage-scrim {
    background: rgb(246 248 252 / 56%);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
  }

  .stage-top {
    position: relative;
    z-index: 10;
    display: flex;
    align-items: center;
  }

  /* 大留白居中舞台 */
  .stage-center {
    position: relative;
    z-index: 10;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 36px;
    align-items: center;
    justify-content: center;
    min-height: 0;
    padding: 20px 0;
    animation: stageFadeIn 0.56s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .stage-center.is-minimal {
    align-items: flex-start;
    max-width: 460px;
    margin: 0 auto;
  }

  .stage-hero {
    display: flex;
    justify-content: center;
    width: 100%;
    max-width: 460px;
  }

  .stage-hero--custom {
    position: relative;
    aspect-ratio: 460 / 320;
  }

  .stage-hero-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    transition: opacity 0.35s ease;
  }

  .stage-hero-img--light {
    opacity: 1;
  }

  .stage-hero-img--dark {
    opacity: 0;
  }

  .stage-copy {
    text-align: center;
  }

  .stage-center.is-minimal .stage-copy {
    text-align: left;
  }

  .stage-accent-bar {
    display: block;
    width: 32px;
    height: 2px;
    margin-bottom: 20px;
    background-color: var(--el-color-primary, #2b5ae0);
    border-radius: 999px;
  }

  .stage-headline {
    margin: 0;
    font-size: clamp(24px, 2.1vw, 28px);
    font-weight: 600;
    line-height: 1.3;
    color: var(--stage-ink-strong);
    letter-spacing: -0.02em;
  }

  .stage-center.is-minimal .stage-headline {
    font-size: clamp(28px, 2.5vw, 36px);
  }

  .stage-desc {
    max-width: 410px;
    margin: 12px auto 0;
    font-size: 14.5px;
    line-height: 1.65;
    color: var(--stage-ink-muted);
  }

  .stage-center.is-minimal .stage-desc {
    margin-left: 0;
    font-size: 15px;
  }

  .stage-foot {
    position: relative;
    z-index: 10;
    font-size: 12px;
    color: var(--stage-ink-subtle);
    text-align: center;
    letter-spacing: 0.01em;
    opacity: 0.72;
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
    .stage-center {
      animation: none !important;
    }
  }

  /* 暗色模式：校准深石板色，与右侧 #0e1118 面板无缝衔接 */
  .dark .login-left-view {
    --stage-canvas: #0a0e18;
    --stage-glow-a: rgb(43 90 224 / 20%);
    --stage-glow-b: rgb(43 90 224 / 11%);
    --stage-grid-line: rgb(255 255 255 / 3.8%);
    --stage-fin-base: rgb(20 26 42 / 58%);
    --stage-fin-edge: rgb(96 142 255 / 26%);
    --stage-fin-top-edge: rgb(255 255 255 / 16%);
    --stage-fin-groove-hi: rgb(255 255 255 / 6.5%);
    --stage-fin-groove-lo: rgb(0 0 0 / 32%);
    --stage-fin-sheen: rgb(43 90 224 / 14%);
    --stage-fin-shadow: rgb(0 0 0 / 56%);
    --stage-ink-strong: #f1f5f9;
    --stage-ink-muted: #94a3b8;
    --stage-ink-subtle: #64748b;
  }

  .dark .login-left-view.is-layout-center {
    --stage-canvas: #0b0f19;
    --stage-glow-a: rgb(43 90 224 / 19%);
    --stage-glow-b: rgb(43 90 224 / 9%);
  }

  .dark .login-left-view.is-layout-split {
    border-right-color: rgb(255 255 255 / 7%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .login-left-view.is-layout-center {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 3.5%, #0b0f19);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 19%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 9%, transparent);
    }

    .dark .login-left-view.is-layout-split {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 5%, #0a0e18);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 20%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 11%, transparent);
    }

    .dark .login-left-view {
      --stage-fin-edge: color-mix(
        in srgb,
        var(--el-color-primary, #2b5ae0) 34%,
        rgb(255 255 255 / 14%)
      );
      --stage-fin-sheen: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 14%, transparent);
    }
  }

  .dark .stage-photo--light,
  .dark .stage-hero-img--light {
    opacity: 0;
  }

  .dark .stage-photo--dark,
  .dark .stage-hero-img--dark {
    opacity: 1;
  }

  .dark .stage-scrim {
    background: radial-gradient(
      ellipse 90% 84% at 50% 48%,
      transparent 48%,
      rgb(10 14 24 / 72%) 100%
    );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .stage-scrim {
      background: radial-gradient(
        ellipse 90% 84% at 50% 48%,
        transparent 48%,
        color-mix(in srgb, var(--stage-canvas) 72%, transparent) 100%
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

  .dark .is-layout-center.is-pattern-custom .stage-scrim {
    background: rgb(11 15 25 / 58%);
    -webkit-backdrop-filter: blur(6px);
    backdrop-filter: blur(6px);
  }

  /* 矮视口收紧尺寸，确保 1280×720 留白舒展且零裁切 */
  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-height: 760px) {
    .login-left-view.is-layout-split {
      padding: 24px 40px;
    }

    .stage-center {
      gap: 24px;
      padding: 12px 0;
    }

    .stage-hero {
      max-width: 400px;
    }
  }

  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-height: 680px) {
    .stage-center {
      gap: 16px;
    }

    .stage-hero {
      max-width: 340px;
    }

    .stage-headline {
      font-size: 22px;
    }
  }

  /* 窄屏与平板仅收起分屏左栏 */
  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-width: 1180px) {
    .login-left-view.is-layout-split {
      display: none;
    }
  }
</style>
