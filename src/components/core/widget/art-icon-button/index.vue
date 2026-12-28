<!-- 按钮组件 -->
<template>
  <button
    type="button"
    :aria-label="ariaLabel || undefined"
    :data-gate-action="gateAction || undefined"
    class="size-8 shrink-0 inline-flex flex-cc c-p bg-transparent text-g-600 dark:text-g-600 text-[16px] leading-none transition-colors duration-150 hover:bg-hover-color hover:text-g-900 dark:hover:text-g-900 border-0 p-0 outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    :class="circle ? 'rounded-full' : 'rounded-md'"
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
