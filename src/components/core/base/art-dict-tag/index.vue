<!-- 字典标签：柔和语义浅底徽章（字典运行时驱动，替代刺眼高饱和实心色块与硬编码 options） -->
<template>
  <span v-if="item" class="art-dict-tag" :style="tagStyle">
    <span class="art-dict-tag__dot" />
    <span class="art-dict-tag__label">{{ item.dictValue }}</span>
  </span>
  <span v-else class="art-dict-tag--empty">{{ fallbackText }}</span>
</template>

<script setup lang="ts">
  import { computed, watchEffect } from 'vue'
  import { useDictStore } from '@/store/modules/dict'

  defineOptions({ name: 'ArtDictTag' })

  const props = defineProps<{
    /** 字典码 */
    code: string
    /** 业务字段值 */
    value?: string | number | null
  }>()

  const store = useDictStore()
  watchEffect(() => {
    if (props.code) store.ensure([props.code])
  })

  const item = computed(() => store.getItem(props.code, props.value))
  const fallbackText = computed(() =>
    props.value === null || props.value === undefined || props.value === ''
      ? '—'
      : String(props.value)
  )

  const resolvedColor = computed(() => item.value?.color || 'var(--el-color-info)')

  const tagStyle = computed(() => {
    const c = resolvedColor.value
    return {
      '--dict-tag-color': c
    } as Record<string, string>
  })
</script>

<style lang="scss" scoped>
  .art-dict-tag {
    box-sizing: border-box;
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 22px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    vertical-align: middle;
    color: var(--dict-tag-color);
    white-space: nowrap;
    background-color: color-mix(in srgb, var(--dict-tag-color) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--dict-tag-color) 24%, transparent);
    border-radius: 5px;

    &__dot {
      flex-shrink: 0;
      width: 6px;
      height: 6px;
      background-color: currentcolor;
      border-radius: 50%;
    }

    &__label {
      line-height: 1;
    }
  }

  html.dark .art-dict-tag {
    color: color-mix(in srgb, var(--dict-tag-color) 48%, #fff);
    background-color: color-mix(in srgb, var(--dict-tag-color) 16%, transparent);
    border-color: color-mix(in srgb, var(--dict-tag-color) 28%, transparent);
  }

  .art-dict-tag--empty {
    color: var(--art-gray-500);
  }
</style>
