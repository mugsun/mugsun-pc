<!-- 登录、注册、忘记密码零图片主题自适应背景舞台（center 全幅背景 / split 左侧纯净大留白） -->
<template>
  <aside
    class="login-left-view"
    :class="[`is-layout-${effectiveLayout}`, `is-pattern-${effectivePattern}`]"
    :aria-label="effectiveLayout === 'split' ? $t('pages.auth.leftView.stageAlt') : undefined"
    :aria-hidden="effectiveLayout === 'center' ? true : undefined"
  >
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

    <!-- 方向性柔光遮罩：center 轻柔晕影、split 左侧高对比可读 -->
    <div class="stage-scrim" aria-hidden="true" />

    <!-- 分屏模式纯净内容：仅保留品牌、短标语与版权，不放假监控卡片或假曲线 -->
    <template v-if="effectiveLayout === 'split'">
      <div class="stage-top">
        <AuthBrandLogo class="icon" />
      </div>

      <div v-if="!hideContent && (headline || subtitle)" class="stage-main">
        <span class="stage-accent-bar" aria-hidden="true" />
        <h2 v-if="headline" class="stage-headline">{{ headline }}</h2>
        <p v-if="subtitle" class="stage-desc">{{ subtitle }}</p>
      </div>

      <div v-if="copyright" class="stage-foot">
        <span>{{ copyright }}</span>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
  import { useAuthStage } from '@/hooks/core/useAuthStage'
  import type { AuthLayoutMode, AuthStagePattern } from '@/types/config'
  import AuthBrandLogo from './AuthBrandLogo.vue'

  const props = defineProps<{
    layout?: AuthLayoutMode
    hideContent?: boolean
  }>()

  const { stageConfig, resolveStageText } = useAuthStage()

  const effectiveLayout = computed<AuthLayoutMode>(
    () => props.layout ?? stageConfig.layout ?? 'center'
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

  const headline = computed(() => resolveStageText(stageConfig.headline))
  const subtitle = computed(() => resolveStageText(stageConfig.subtitle))
  const copyright = computed(() => resolveStageText(stageConfig.copyright))
</script>

<style lang="scss" scoped>
  .login-left-view {
    --stage-canvas: #f2f5fb;
    --stage-glow-a: rgb(43 90 224 / 16%);
    --stage-glow-b: rgb(43 90 224 / 9%);
    --stage-grid-line: rgb(15 23 42 / 4.2%);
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

  /* 左右分屏纯净模式：50vw 左侧建筑留白 */
  .login-left-view.is-layout-split {
    width: 50vw;
    min-width: 520px;
    max-width: 780px;
    height: 100%;
    padding: 28px 56px 34px;
    border-right: 1px solid rgb(15 23 42 / 7%);
  }

  /* 现代浏览器实时混入任意主题主色，旧版浏览器保留上方校准回退值 */
  @supports (color: color-mix(in srgb, red, blue)) {
    .login-left-view.is-layout-center {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 2.5%, #f6f8fc);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 13%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 6%, transparent);
    }

    .login-left-view.is-layout-split {
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 3.5%, #f2f5fb);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 16%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 9%, transparent);
    }

    .login-left-view {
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
    background-size: 44px 44px;
    -webkit-mask-image: radial-gradient(ellipse 88% 82% at 68% 44%, #000 32%, transparent 94%);
    mask-image: radial-gradient(ellipse 88% 82% at 68% 44%, #000 32%, transparent 94%);
  }

  .is-layout-center .stage-grid {
    -webkit-mask-image: radial-gradient(ellipse 76% 68% at 50% 44%, #000 28%, transparent 86%);
    mask-image: radial-gradient(ellipse 76% 68% at 50% 44%, #000 28%, transparent 86%);
  }

  /* Layer 2: 双源克制光学柔光场 */
  .stage-glow {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    background:
      radial-gradient(ellipse 72% 58% at 92% 14%, var(--stage-glow-a) 0%, transparent 68%),
      radial-gradient(ellipse 62% 48% at 18% 86%, var(--stage-glow-b) 0%, transparent 72%);
  }

  .is-layout-center .stage-glow {
    background:
      radial-gradient(ellipse 64% 46% at 50% -8%, var(--stage-glow-a) 0%, transparent 70%),
      radial-gradient(ellipse 56% 38% at 50% 106%, var(--stage-glow-b) 0%, transparent 72%);
  }

  /* Layer 3: 5 层阶梯式竖纹长虹玻璃建筑体（pattern === 'fluted'） */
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

  .is-layout-center .stage-scrim {
    background: radial-gradient(
      ellipse 86% 80% at 50% 48%,
      transparent 46%,
      rgb(246 248 252 / 72%) 100%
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

    .is-layout-center .stage-scrim {
      background: radial-gradient(
        ellipse 86% 80% at 50% 48%,
        transparent 46%,
        color-mix(in srgb, var(--stage-canvas) 72%, transparent) 100%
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

  .stage-main {
    position: relative;
    z-index: 10;
    width: 100%;
    max-width: 440px;
    margin: auto 0;
    animation: stageFadeIn 0.52s cubic-bezier(0.22, 1, 0.36, 1) both;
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
    font-size: clamp(28px, 2.5vw, 36px);
    font-weight: 600;
    line-height: 1.26;
    color: var(--stage-ink-strong);
    letter-spacing: -0.025em;
  }

  .stage-desc {
    max-width: 400px;
    margin: 16px 0 0;
    font-size: 15px;
    line-height: 1.7;
    color: var(--stage-ink-muted);
  }

  .stage-foot {
    position: relative;
    z-index: 10;
    font-size: 12px;
    color: var(--stage-ink-subtle);
    letter-spacing: 0.01em;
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

  /* 暗色模式：校准深石板色，与居中卡片 #111622 / 分屏右栏 #0e1118 无缝衔接 */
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
    --stage-ink-strong: #f1f5f9;
    --stage-ink-muted: #94a3b8;
    --stage-ink-subtle: #64748b;
  }

  .dark .login-left-view.is-layout-center {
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
      --stage-canvas: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 5%, #0b0f19);
      --stage-glow-a: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 22%, transparent);
      --stage-glow-b: color-mix(in srgb, var(--el-color-primary, #2b5ae0) 13%, transparent);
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

  .dark .is-layout-center .stage-scrim {
    background: radial-gradient(
      ellipse 86% 80% at 50% 48%,
      transparent 46%,
      rgb(11 15 25 / 72%) 100%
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

    .dark .is-layout-center .stage-scrim {
      background: radial-gradient(
        ellipse 86% 80% at 50% 48%,
        transparent 46%,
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

  /* 窄屏与平板仅收起分屏左栏；居中全幅背景始终保留 */
  /* stylelint-disable-next-line media-feature-range-notation */
  @media (max-width: 1180px) {
    .login-left-view.is-layout-split {
      display: none;
    }
  }
</style>
