<!-- 按钮组件 -->
<template>
  <button
    type="button"
    :aria-label="ariaLabel || icon"
    :data-gate-action="gateAction || undefined"
    class="size-8.5 inline-flex flex-cc c-p text-g-600 dark:text-g-800 text-xl rounded tad-300 hover:bg-hover-color border-0 p-0"
    :class="{ 'rounded-full': circle }"
  >
    <ArtSvgIcon :icon="icon"></ArtSvgIcon>
    <slot></slot>
  </button>
</template>

<script lang="ts" setup>
  defineOptions({ name: 'ArtIconButton' })

  interface Props {
    /** 图标名称 */
    icon: string
    /** 圆角按钮 */
    circle?: boolean
    /** 无障碍标签 */
    ariaLabel?: string
    /** 交互门禁原型 */
    gateAction?: string
  }

  withDefaults(defineProps<Props>(), {})
</script>
