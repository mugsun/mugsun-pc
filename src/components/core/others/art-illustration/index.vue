<!-- Mugsun 统一风格双色定制 SVG 插画系统（同一 1.5px 几何描边、跟随主题色与亮/暗双模式自适应） -->
<template>
  <svg
    class="art-illustration"
    :class="[`is-${size}`, { 'is-error': scene === 'error-state' }]"
    viewBox="0 0 120 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <!-- 柔和衬底椭圆光斑 -->
    <ellipse cx="60" cy="79" rx="40" ry="7" class="ill-shadow" />
    <circle cx="60" cy="46" r="34" class="ill-backdrop" />

    <!-- 1. 列表暂无数据 -->
    <template v-if="scene === 'empty-data'">
      <rect x="30" y="24" width="48" height="52" rx="7" class="ill-surface ill-stroke" />
      <rect x="42" y="18" width="48" height="52" rx="7" class="ill-card ill-stroke" />
      <rect x="50" y="29" width="20" height="4" rx="2" class="ill-accent-fill" />
      <rect x="50" y="39" width="32" height="3.5" rx="1.75" class="ill-muted-fill" />
      <rect x="50" y="47" width="26" height="3.5" rx="1.75" class="ill-muted-fill" />
      <rect x="50" y="55" width="18" height="3.5" rx="1.75" class="ill-muted-fill" />
      <circle cx="84" cy="64" r="10" class="ill-accent-soft ill-accent-stroke" />
      <path d="M84 60v8M80 64h8" class="ill-accent-stroke" stroke-linecap="round" />
    </template>

    <!-- 2. 无匹配筛选结果 -->
    <template v-else-if="scene === 'empty-search'">
      <rect x="28" y="22" width="52" height="48" rx="7" class="ill-card ill-stroke" />
      <rect x="36" y="32" width="22" height="3.5" rx="1.75" class="ill-muted-fill" />
      <rect x="36" y="40" width="30" height="3.5" rx="1.75" class="ill-muted-fill" />
      <rect x="36" y="48" width="18" height="3.5" rx="1.75" class="ill-muted-fill" />
      <circle cx="74" cy="54" r="14" class="ill-accent-soft ill-accent-stroke" />
      <path d="M84 64l9 9" class="ill-accent-stroke" stroke-width="2.4" stroke-linecap="round" />
      <path d="M70 50l8 8M78 50l-8 8" class="ill-accent-stroke" stroke-linecap="round" />
    </template>

    <!-- 3. 暂无待办 -->
    <template v-else-if="scene === 'empty-todo'">
      <rect x="34" y="20" width="52" height="58" rx="8" class="ill-card ill-stroke" />
      <rect x="49" y="15" width="22" height="10" rx="4" class="ill-accent-soft ill-accent-stroke" />
      <circle cx="46" cy="40" r="4" class="ill-accent-soft ill-accent-stroke" />
      <path d="M44.5 40l1.2 1.2 2.3-2.4" class="ill-accent-stroke" stroke-linecap="round" />
      <rect x="55" y="38.5" width="22" height="3.5" rx="1.75" class="ill-muted-fill" />
      <circle cx="46" cy="54" r="4" class="ill-accent-soft ill-accent-stroke" />
      <path d="M44.5 54l1.2 1.2 2.3-2.4" class="ill-accent-stroke" stroke-linecap="round" />
      <rect x="55" y="52.5" width="18" height="3.5" rx="1.75" class="ill-muted-fill" />
      <rect x="42" y="65" width="34" height="3.5" rx="1.75" class="ill-muted-fill" />
    </template>

    <!-- 4. 暂无通知 -->
    <template v-else-if="scene === 'empty-notice'">
      <path
        d="M42 54c0-11 7.5-20 18-20s18 9 18 20v6l5 5H37l5-5v-6z"
        class="ill-card ill-stroke"
        stroke-linejoin="round"
      />
      <path d="M54 65a6 6 0 0 0 12 0" class="ill-accent-stroke" stroke-linecap="round" />
      <circle cx="60" cy="29" r="3" class="ill-accent-fill" />
      <path
        d="M31 44a20 20 0 0 1 6-12"
        class="ill-accent-stroke"
        stroke-linecap="round"
        opacity="0.55"
      />
      <path
        d="M89 44a20 20 0 0 0-6-12"
        class="ill-accent-stroke"
        stroke-linecap="round"
        opacity="0.55"
      />
      <circle cx="79" cy="37" r="7" class="ill-accent-soft ill-accent-stroke" />
      <path d="M76.5 37l1.8 1.8 3.2-3.4" class="ill-accent-stroke" stroke-linecap="round" />
    </template>

    <!-- 5. 暂无统计图表 -->
    <template v-else-if="scene === 'empty-chart'">
      <rect x="26" y="20" width="68" height="54" rx="8" class="ill-card ill-stroke" />
      <path d="M36 62h48" class="ill-stroke" stroke-linecap="round" />
      <rect x="40" y="48" width="8" height="14" rx="2.5" class="ill-muted-fill" />
      <rect
        x="53"
        y="40"
        width="8"
        height="22"
        rx="2.5"
        class="ill-accent-soft ill-accent-stroke"
      />
      <rect x="66" y="45" width="8" height="17" rx="2.5" class="ill-muted-fill" />
      <rect x="79" y="34" width="6" height="28" rx="2.5" class="ill-accent-fill" opacity="0.85" />
      <path
        d="M40 42l14-9 13 6 15-11"
        class="ill-accent-stroke"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="82" cy="28" r="3" class="ill-accent-fill" />
    </template>

    <!-- 6. 暂无流程记录 -->
    <template v-else-if="scene === 'empty-flow'">
      <rect x="24" y="38" width="22" height="18" rx="5" class="ill-card ill-stroke" />
      <rect x="50" y="22" width="24" height="18" rx="5" class="ill-accent-soft ill-accent-stroke" />
      <rect x="50" y="54" width="24" height="18" rx="5" class="ill-card ill-stroke" />
      <rect x="80" y="38" width="18" height="18" rx="5" class="ill-card ill-stroke" />
      <path d="M46 47h4m0 0V31h0m0 16v16h0" class="ill-stroke" stroke-linecap="round" />
      <path d="M74 31h15v7M74 63h15v-7" class="ill-stroke" stroke-linecap="round" />
      <circle cx="62" cy="31" r="3" class="ill-accent-fill" />
    </template>

    <!-- 7. AI 助手欢迎引导 -->
    <template v-else-if="scene === 'empty-ai'">
      <rect x="28" y="22" width="64" height="48" rx="10" class="ill-card ill-stroke" />
      <path
        d="M60 31l3.6 9.4L73 44l-9.4 3.6L60 57l-3.6-9.4L47 44l9.4-3.6L60 31z"
        class="ill-accent-soft ill-accent-stroke"
        stroke-linejoin="round"
      />
      <circle cx="77" cy="32" r="2.5" class="ill-accent-fill" />
      <circle cx="42" cy="56" r="2" class="ill-accent-fill" opacity="0.6" />
      <path d="M48 76h24" class="ill-accent-stroke" stroke-linecap="round" opacity="0.45" />
    </template>

    <!-- 8. 加载异常 / 无权限 -->
    <template v-else>
      <path
        d="M60 19l24 10v16c0 15.5-10.2 26.8-24 31-13.8-4.2-24-15.5-24-31V29l24-10z"
        class="ill-card ill-stroke"
        stroke-linejoin="round"
      />
      <circle cx="60" cy="47" r="12" class="ill-accent-soft ill-accent-stroke" />
      <path d="M60 41v7" class="ill-accent-stroke" stroke-width="2" stroke-linecap="round" />
      <circle cx="60" cy="53" r="1.4" class="ill-accent-fill" />
    </template>
  </svg>
</template>

<script setup lang="ts">
  defineOptions({ name: 'ArtIllustration' })

  export type IllustrationScene =
    | 'empty-data'
    | 'empty-search'
    | 'empty-todo'
    | 'empty-notice'
    | 'empty-chart'
    | 'empty-flow'
    | 'empty-ai'
    | 'error-state'

  withDefaults(
    defineProps<{
      scene?: IllustrationScene
      size?: 'sm' | 'md' | 'lg'
    }>(),
    {
      scene: 'empty-data',
      size: 'md'
    }
  )
</script>

<style lang="scss" scoped>
  .art-illustration {
    --ill-accent: var(--el-color-primary);

    display: block;
    flex-shrink: 0;
    width: 112px;
    height: 90px;

    &.is-sm {
      width: 84px;
      height: 68px;
    }

    &.is-lg {
      width: 136px;
      height: 108px;
    }

    &.is-error {
      --ill-accent: var(--el-color-danger);
    }

    .ill-shadow {
      fill: rgb(100 116 139 / 10%);
    }

    .ill-backdrop {
      fill: rgb(43 90 224 / 7%);
      transform-origin: 60px 46px;
      animation: ill-breathe 4.2s ease-in-out infinite;
    }

    .ill-surface {
      fill: var(--art-surface-subtle);
    }

    .ill-card {
      fill: var(--default-box-color);
      animation: ill-float 3.6s ease-in-out infinite;
    }

    .ill-stroke {
      stroke: var(--art-gray-400);
      stroke-width: 1.5;
    }

    .ill-muted-fill {
      fill: var(--art-gray-300);
    }

    .ill-accent-soft {
      fill: rgb(43 90 224 / 12%);
      animation: ill-float 3.6s ease-in-out infinite;
    }

    &.is-error .ill-backdrop {
      fill: rgb(220 38 38 / 8%);
    }

    &.is-error .ill-accent-soft {
      fill: rgb(220 38 38 / 12%);
    }

    @supports (color: color-mix(in srgb, red, blue)) {
      .ill-shadow {
        fill: color-mix(in srgb, var(--art-gray-500) 10%, transparent);
      }

      .ill-backdrop {
        fill: color-mix(in srgb, var(--ill-accent) 7%, transparent);
      }

      .ill-accent-soft {
        fill: color-mix(in srgb, var(--ill-accent) 14%, var(--default-box-color));
      }
    }

    .ill-accent-stroke {
      stroke: var(--ill-accent);
      stroke-width: 1.6;
      animation: ill-float 3.6s ease-in-out infinite;
    }

    .ill-accent-fill {
      fill: var(--ill-accent);
      animation: ill-pulse 2.8s ease-in-out infinite;
    }
  }

  @keyframes ill-float {
    0%,
    100% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-2.5px);
    }
  }

  @keyframes ill-breathe {
    0%,
    100% {
      opacity: 0.9;
      transform: scale(1);
    }

    50% {
      opacity: 1;
      transform: scale(1.04);
    }
  }

  @keyframes ill-pulse {
    0%,
    100% {
      opacity: 0.85;
    }

    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .art-illustration * {
      animation: none !important;
    }
  }
</style>
