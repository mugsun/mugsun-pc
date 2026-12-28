<!-- 零图片主题自适应建筑网格 + 双源光学柔光背景（与登录页视觉语言严格统一） -->
<template>
  <div class="art-ambient-backdrop" :class="`is-tone-${tone}`" aria-hidden="true">
    <div class="ambient-grid" />
    <div class="ambient-glow" />
    <div class="ambient-scrim" />
  </div>
</template>

<script setup lang="ts">
  defineOptions({ name: 'ArtAmbientBackdrop' })

  withDefaults(
    defineProps<{
      tone?: 'primary' | 'danger'
    }>(),
    { tone: 'primary' }
  )
</script>

<style lang="scss" scoped>
  .art-ambient-backdrop {
    --amb-canvas: #f6f8fc;
    --amb-accent: var(--el-color-primary, #2b5ae0);
    --amb-grid: rgb(15 23 42 / 3.8%);
    --amb-glow-a: rgb(43 90 224 / 12%);
    --amb-glow-b: rgb(43 90 224 / 6%);

    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;
    background-color: var(--amb-canvas);
  }

  .art-ambient-backdrop.is-tone-danger {
    --amb-accent: var(--el-color-danger, #dc2626);
    --amb-glow-a: rgb(220 38 38 / 10%);
    --amb-glow-b: rgb(220 38 38 / 5%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .art-ambient-backdrop {
      --amb-canvas: color-mix(in srgb, var(--amb-accent) 2.5%, #f6f8fc);
      --amb-glow-a: color-mix(in srgb, var(--amb-accent) 12%, transparent);
      --amb-glow-b: color-mix(in srgb, var(--amb-accent) 6%, transparent);
    }

    .art-ambient-backdrop.is-tone-danger {
      --amb-canvas: color-mix(in srgb, var(--amb-accent) 2%, #f7f8fb);
      --amb-glow-a: color-mix(in srgb, var(--amb-accent) 10%, transparent);
      --amb-glow-b: color-mix(in srgb, var(--amb-accent) 5%, transparent);
    }
  }

  .ambient-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, var(--amb-grid) 1px, transparent 1px),
      linear-gradient(to bottom, var(--amb-grid) 1px, transparent 1px);
    background-size: 48px 48px;
    -webkit-mask-image: radial-gradient(ellipse 80% 74% at 50% 46%, #000 28%, transparent 90%);
    mask-image: radial-gradient(ellipse 80% 74% at 50% 46%, #000 28%, transparent 90%);
  }

  .ambient-glow {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 68% 48% at 50% -6%, var(--amb-glow-a) 0%, transparent 72%),
      radial-gradient(ellipse 56% 42% at 18% 92%, var(--amb-glow-b) 0%, transparent 72%);
  }

  .ambient-scrim {
    position: absolute;
    inset: 0;
    background: radial-gradient(
      ellipse 88% 82% at 50% 48%,
      transparent 46%,
      rgb(246 248 252 / 72%) 100%
    );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .ambient-scrim {
      background: radial-gradient(
        ellipse 88% 82% at 50% 48%,
        transparent 46%,
        color-mix(in srgb, var(--amb-canvas) 72%, transparent) 100%
      );
    }
  }

  .dark .art-ambient-backdrop {
    --amb-canvas: #0b0f19;
    --amb-grid: rgb(255 255 255 / 3.8%);
    --amb-glow-a: rgb(43 90 224 / 19%);
    --amb-glow-b: rgb(43 90 224 / 9%);
  }

  .dark .art-ambient-backdrop.is-tone-danger {
    --amb-glow-a: rgb(220 38 38 / 15%);
    --amb-glow-b: rgb(220 38 38 / 7%);
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .art-ambient-backdrop {
      --amb-canvas: color-mix(in srgb, var(--amb-accent) 3.5%, #0b0f19);
      --amb-glow-a: color-mix(in srgb, var(--amb-accent) 19%, transparent);
      --amb-glow-b: color-mix(in srgb, var(--amb-accent) 9%, transparent);
    }

    .dark .art-ambient-backdrop.is-tone-danger {
      --amb-canvas: color-mix(in srgb, var(--amb-accent) 2.5%, #0b0f19);
      --amb-glow-a: color-mix(in srgb, var(--amb-accent) 15%, transparent);
      --amb-glow-b: color-mix(in srgb, var(--amb-accent) 7%, transparent);
    }
  }

  .dark .ambient-scrim {
    background: radial-gradient(
      ellipse 88% 82% at 50% 48%,
      transparent 46%,
      rgb(11 15 25 / 72%) 100%
    );
  }

  @supports (color: color-mix(in srgb, red, blue)) {
    .dark .ambient-scrim {
      background: radial-gradient(
        ellipse 88% 82% at 50% 48%,
        transparent 46%,
        color-mix(in srgb, var(--amb-canvas) 72%, transparent) 100%
      );
    }
  }
</style>
