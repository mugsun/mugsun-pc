<!-- 设置抽屉零图片纯 CSS 高清微缩预览（自动跟随主题主色，Retina 无模糊） -->
<template>
  <div class="setting-thumb" :class="[`is-${kind}-${variant}`]" aria-hidden="true">
    <!-- 主题模式：亮 / 暗 / 自动（斜切双拼） -->
    <template v-if="kind === 'theme'">
      <template v-if="variant === 'auto'">
        <div class="thumb-half thumb-half--light">
          <span class="mini-rail mini-rail--light" />
          <span class="mini-canvas mini-canvas--light" />
        </div>
        <div class="thumb-half thumb-half--dark">
          <span class="mini-rail mini-rail--dark" />
          <span class="mini-canvas mini-canvas--dark" />
        </div>
      </template>
      <template v-else>
        <span
          class="mini-rail"
          :class="variant === 'dark' ? 'mini-rail--dark' : 'mini-rail--light'"
        >
          <span class="mini-dot-accent" />
          <span class="mini-line" />
          <span class="mini-line mini-line--short" />
        </span>
        <span
          class="mini-main"
          :class="variant === 'dark' ? 'mini-canvas--dark' : 'mini-canvas--light'"
        >
          <span class="mini-bar" />
          <span class="mini-block" />
        </span>
      </template>
    </template>

    <!-- 菜单布局：左侧 / 顶部 / 混合 / 双栏 -->
    <template v-else-if="kind === 'layout'">
      <template v-if="variant === 'left'">
        <span class="mini-rail mini-rail--accent">
          <span class="mini-dot-accent" />
          <span class="mini-line" />
          <span class="mini-line mini-line--short" />
        </span>
        <span class="mini-main mini-canvas--surface">
          <span class="mini-bar" />
          <span class="mini-block" />
        </span>
      </template>
      <template v-else-if="variant === 'top'">
        <span class="mini-col">
          <span class="mini-topbar mini-topbar--accent" />
          <span class="mini-main mini-canvas--surface">
            <span class="mini-block mini-block--tall" />
          </span>
        </span>
      </template>
      <template v-else-if="variant === 'top-left'">
        <span class="mini-col">
          <span class="mini-topbar mini-topbar--accent" />
          <span class="mini-row">
            <span class="mini-rail mini-rail--narrow mini-rail--light">
              <span class="mini-dot-accent" />
              <span class="mini-line" />
            </span>
            <span class="mini-main mini-canvas--surface">
              <span class="mini-block mini-block--tall" />
            </span>
          </span>
        </span>
      </template>
      <template v-else>
        <span class="mini-rail mini-rail--icon mini-rail--accent">
          <span class="mini-dot-accent" />
          <span class="mini-dot" />
        </span>
        <span class="mini-rail mini-rail--narrow mini-rail--light">
          <span class="mini-line" />
          <span class="mini-line mini-line--short" />
        </span>
        <span class="mini-main mini-canvas--surface">
          <span class="mini-bar" />
          <span class="mini-block" />
        </span>
      </template>
    </template>

    <!-- 菜单风格：设计 / 暗色 / 亮色 -->
    <template v-else>
      <span
        class="mini-rail"
        :class="{
          'mini-rail--dark': variant === 'dark',
          'mini-rail--design': variant === 'design',
          'mini-rail--light': variant === 'light'
        }"
      >
        <span class="mini-dot-accent" />
        <span class="mini-line" />
        <span class="mini-line mini-line--short" />
      </span>
      <span class="mini-main mini-canvas--surface">
        <span class="mini-bar" />
        <span class="mini-block" />
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
  defineOptions({ name: 'SettingPreviewThumb' })

  defineProps<{
    kind: 'theme' | 'layout' | 'menuStyle'
    variant: string
  }>()
</script>

<style lang="scss" scoped>
  .setting-thumb {
    --th-accent: var(--el-color-primary, #2b5ae0);
    --th-border: rgb(15 23 42 / 8%);
    --th-surface: #f4f6fa;
    --th-card: #fff;
    --th-line: rgb(15 23 42 / 14%);

    position: relative;
    display: flex;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background-color: var(--th-surface);
  }

  .thumb-half {
    position: absolute;
    inset: 0;
    display: flex;
  }

  .thumb-half--light {
    background-color: #f4f6fa;
    clip-path: polygon(0 0, 100% 0, 0 100%);
  }

  .thumb-half--dark {
    background-color: #111622;
    clip-path: polygon(100% 0, 100% 100%, 0 100%);
  }

  .mini-col {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .mini-row {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .mini-topbar {
    flex-shrink: 0;
    height: 11px;
    background-color: var(--th-card);
    border-bottom: 1px solid var(--th-border);
  }

  .mini-topbar--accent {
    background-color: #182032;
    border-bottom-color: rgb(255 255 255 / 8%);
  }

  .mini-rail {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 4px;
    width: 22px;
    padding: 7px 4px;
    border-right: 1px solid var(--th-border);
  }

  .mini-rail--narrow {
    width: 17px;
    padding: 6px 3px;
  }

  .mini-rail--icon {
    align-items: center;
    width: 11px;
    padding: 7px 2px;
  }

  .mini-rail--light {
    background-color: #fff;
  }

  .mini-rail--design {
    background-color: #eef2f8;
  }

  .mini-rail--dark,
  .mini-rail--accent {
    background-color: #182032;
    border-right-color: rgb(255 255 255 / 8%);

    .mini-line {
      background-color: rgb(255 255 255 / 26%);
    }

    .mini-dot {
      background-color: rgb(255 255 255 / 26%);
    }
  }

  .mini-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 6px;
  }

  .mini-canvas--light {
    flex: 1;
    background-color: #f4f6fa;

    .mini-bar,
    .mini-block {
      background-color: #fff;
      border-color: rgb(15 23 42 / 8%);
    }
  }

  .mini-canvas--surface {
    flex: 1;
    background-color: #f4f6fa;
  }

  .mini-canvas--dark {
    flex: 1;
    background-color: #111622;

    .mini-bar,
    .mini-block {
      background-color: #1e2636;
      border-color: rgb(255 255 255 / 7%);
    }
  }

  .mini-dot-accent {
    width: 100%;
    max-width: 12px;
    height: 4px;
    background-color: var(--th-accent);
    border-radius: 2px;
  }

  .mini-dot {
    width: 4px;
    height: 4px;
    border-radius: 50%;
  }

  .mini-line {
    width: 100%;
    height: 2.5px;
    background-color: var(--th-line);
    border-radius: 2px;
  }

  .mini-line--short {
    width: 68%;
  }

  .mini-bar {
    flex-shrink: 0;
    height: 6px;
    background-color: var(--th-card);
    border: 1px solid var(--th-border);
    border-radius: 3px;
  }

  .mini-block {
    flex: 1;
    background-color: var(--th-card);
    border: 1px solid var(--th-border);
    border-radius: 3px;
  }

  .mini-block--tall {
    margin-top: 1px;
  }

  .dark .setting-thumb:not(.is-theme-light, .is-theme-auto) {
    --th-border: rgb(255 255 255 / 8%);
    --th-surface: #111622;
    --th-card: #1a2130;
    --th-line: rgb(255 255 255 / 20%);

    .mini-canvas--surface {
      background-color: #111622;
    }

    .mini-rail--light {
      background-color: #1b2232;
    }

    .mini-rail--design {
      background-color: #161d2b;
    }
  }
</style>
