<!-- 通用剪贴板复制按钮：内置 HTTP 降级兜底、勾选成功反馈与 >=24px 无障碍命中区（P2-2） -->
<template>
  <ElTooltip
    :content="resolvedTooltip"
    placement="top"
    :show-after="200"
    :disabled="!resolvedTooltip"
  >
    <button
      type="button"
      class="art-copy-button"
      :class="{ 'is-copied': copied, 'has-label': Boolean(label) }"
      :aria-label="resolvedAriaLabel"
      :disabled="disabled || copying"
      data-testid="art-copy-button"
      @click.stop="handleCopy"
    >
      <ArtSvgIcon
        :icon="copied ? 'ri:check-line' : 'ri:file-copy-line'"
        class="art-copy-button__icon"
      />
      <span v-if="label" class="art-copy-button__label">{{ copied ? copiedLabel : label }}</span>
    </button>
  </ElTooltip>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue'
  import { ElMessage, ElTooltip } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import i18n from '@/locales'
  import { copyText } from '@/utils/clipboard'

  defineOptions({ name: 'ArtCopyButton' })

  interface Props {
    /** 待复制文本 */
    text?: string
    /** 可选异步取数回调（优先级高于 text） */
    textResolver?: () => Promise<string>
    /** 可选可见文案；不传时为纯图标按钮 */
    label?: string
    /** 悬停提示文案 */
    tooltip?: string
    /** 屏幕阅读器标签 */
    ariaLabel?: string
    /** 勾选状态保持毫秒数 */
    resetDelay?: number
    /** 是否禁用 */
    disabled?: boolean
  }

  interface Emits {
    (e: 'copied', value: string): void
    (e: 'failed'): void
  }

  const props = withDefaults(defineProps<Props>(), {
    text: '',
    textResolver: undefined,
    label: '',
    tooltip: '',
    ariaLabel: '',
    resetDelay: 1800,
    disabled: false
  })

  const emit = defineEmits<Emits>()

  function tr(key: string, fallback: string): string {
    const globalI18n = i18n?.global as
      | { te?: (k: string) => boolean; t?: (k: string) => string }
      | undefined
    if (globalI18n?.te?.(key) && globalI18n.t) {
      return globalI18n.t(key)
    }
    return fallback
  }

  const copied = ref(false)
  const copying = ref(false)
  let resetTimer: ReturnType<typeof setTimeout> | null = null

  const copyFallbackLabel = computed(() => tr('common.copy', '复制'))
  const copiedLabel = computed(() => tr('common.copied', '已复制'))

  const resolvedAriaLabel = computed(() => {
    if (copied.value) return copiedLabel.value
    return props.ariaLabel || props.label || copyFallbackLabel.value
  })

  const resolvedTooltip = computed(() => {
    if (copied.value) return copiedLabel.value
    return props.tooltip || props.ariaLabel || copyFallbackLabel.value
  })

  const clearResetTimer = (): void => {
    if (resetTimer) {
      clearTimeout(resetTimer)
      resetTimer = null
    }
  }

  const handleCopy = async (): Promise<void> => {
    if (props.disabled || copying.value) return
    copying.value = true
    try {
      const value = props.textResolver ? await props.textResolver() : props.text
      if (!value) {
        emit('failed')
        ElMessage.warning(tr('common.copyFailed', '复制失败'))
        return
      }
      const ok = await copyText(value)
      if (!ok) {
        emit('failed')
        ElMessage.warning(tr('common.copyFailed', '复制失败'))
        return
      }
      copied.value = true
      clearResetTimer()
      resetTimer = setTimeout(() => {
        copied.value = false
        resetTimer = null
      }, props.resetDelay)
      emit('copied', value)
    } catch {
      emit('failed')
      ElMessage.warning(tr('common.copyFailed', '复制失败'))
    } finally {
      copying.value = false
    }
  }

  onBeforeUnmount(clearResetTimer)
</script>

<style scoped lang="scss">
  .art-copy-button {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: 0 4px;
    font-size: 13px;
    line-height: 1;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: var(--art-radius-sm, 6px);
    transition:
      color 0.15s ease,
      background-color 0.15s ease;

    &.has-label {
      padding: 0 8px;
    }

    &:hover:not(:disabled) {
      color: var(--theme-color, var(--el-color-primary));
      background-color: var(--art-hover-color);
    }

    &:focus-visible {
      outline: 2px solid var(--theme-color, var(--el-color-primary));
      outline-offset: 1px;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }

    &.is-copied {
      color: var(--el-color-success);
    }
  }

  .art-copy-button__icon {
    flex-shrink: 0;
    font-size: 14px;
  }

  .art-copy-button__label {
    white-space: nowrap;
  }
</style>
