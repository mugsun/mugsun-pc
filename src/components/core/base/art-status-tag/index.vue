<!-- 状态标签：字典码 + 值 → 圆点 + 文字（柔和语义徽章，字典运行时驱动） -->
<template>
  <span class="art-status-tag" :style="tagStyle">
    <span class="art-status-tag__dot" />
    <span class="art-status-tag__text">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
  import { computed, watchEffect } from 'vue'
  import { useDictStore } from '@/store/modules/dict'

  defineOptions({ name: 'ArtStatusTag' })

  const props = defineProps<{
    /** 字典码 */
    code: string
    /** 业务字段值 */
    value?: string | number | null
  }>()

  const store = useDictStore()
  // 字典码变化即确保加载；并发去重由 store 统一兜底
  watchEffect(() => {
    if (props.code) store.ensure([props.code])
  })

  const item = computed(() => store.getItem(props.code, props.value))
  const label = computed(
    () => item.value?.dictValue ?? (props.value == null ? '' : String(props.value))
  )
  const dotColor = computed(() => item.value?.color || 'var(--el-color-info)')
  const tagStyle = computed(
    () =>
      ({
        '--status-tag-color': dotColor.value
      }) as Record<string, string>
  )
</script>

<style lang="scss" scoped>
  .art-status-tag {
    box-sizing: border-box;
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    color: var(--status-tag-color);
    white-space: nowrap;
    vertical-align: middle;
    background-color: color-mix(in srgb, var(--status-tag-color) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--status-tag-color) 24%, transparent);
    border-radius: 5px;

    &__dot {
      display: inline-block;
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      background-color: currentcolor;
      border-radius: 50%;
    }

    &__text {
      line-height: 1;
    }
  }

  html.dark .art-status-tag {
    color: color-mix(in srgb, var(--status-tag-color) 48%, #fff);
    background-color: color-mix(in srgb, var(--status-tag-color) 16%, transparent);
    border-color: color-mix(in srgb, var(--status-tag-color) 28%, transparent);
  }
</style>
