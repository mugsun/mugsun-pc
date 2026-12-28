<!-- 敏感字段脱敏展示组件：支持显隐切换、异步审计取数与一键复制（P1-10） -->
<template>
  <span class="art-sensitive-text" :class="{ 'is-empty': !hasValue }">
    <span class="art-sensitive-text__value" data-testid="sensitive-value">{{ displayText }}</span>
    <span v-if="hasValue" class="art-sensitive-text__actions">
      <ElTooltip :content="toggleTooltip" placement="top" :show-after="200">
        <button
          type="button"
          class="art-sensitive-text__btn"
          :aria-label="toggleAriaLabel"
          :aria-pressed="revealed"
          :disabled="loading"
          data-testid="sensitive-toggle"
          @click="toggleReveal"
        >
          <ArtSvgIcon
            :icon="loading ? 'ri:refresh-line' : revealed ? 'ri:eye-fill' : 'ri:eye-line'"
            :class="{ 'is-spinning': loading }"
          />
        </button>
      </ElTooltip>
      <ArtCopyButton
        v-if="copyable"
        :text="copySourceText"
        :text-resolver="copyTextResolver"
        :aria-label="copyAriaLabel"
        :tooltip="copyTooltip"
      />
    </span>
  </span>
</template>

<script lang="ts">
  export type SensitiveTextType = 'phone' | 'email' | 'idCard' | 'secret'

  /**
   * 敏感文本脱敏函数：内置 phone / email / idCard / secret 四类掩码规则。
   */
  export function maskSensitiveValue(
    raw: string | null | undefined,
    type: SensitiveTextType = 'secret'
  ): string {
    const text = raw ?? ''
    if (!text) return ''

    switch (type) {
      case 'phone': {
        if (text.length <= 4) return '****'
        if (text.length <= 7) {
          return `${text.slice(0, 2)}${'*'.repeat(text.length - 3)}${text.slice(-1)}`
        }
        return `${text.slice(0, 3)}****${text.slice(-4)}`
      }
      case 'email': {
        const atIndex = text.indexOf('@')
        if (atIndex <= 0) return `${text.slice(0, 1)}***`
        const local = text.slice(0, atIndex)
        const domain = text.slice(atIndex)
        const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
        return `${visiblePrefix}***${domain}`
      }
      case 'idCard': {
        if (text.length <= 8) return `${text.slice(0, 2)}****${text.slice(-2)}`
        const prefixLen = text.length >= 15 ? 6 : 3
        const suffixLen = 4
        const maskLen = Math.max(4, text.length - prefixLen - suffixLen)
        return `${text.slice(0, prefixLen)}${'*'.repeat(maskLen)}${text.slice(-suffixLen)}`
      }
      case 'secret':
      default: {
        if (text.length <= 8) return '****'
        return `${text.slice(0, 4)}****${text.slice(-4)}`
      }
    }
  }
</script>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { ElMessage, ElTooltip } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import ArtCopyButton from '@/components/core/others/art-copy-button/index.vue'
  import i18n from '@/locales'

  defineOptions({ name: 'ArtSensitiveText' })

  interface Props {
    /** 原始或已脱敏文本 */
    value?: string | null
    /** 脱敏规则类型 */
    type?: SensitiveTextType
    /** 可选异步取数函数（用于显隐留痕/按需获取明文） */
    revealFetcher?: () => Promise<string>
    /** 是否展示复制按钮 */
    copyable?: boolean
    /** 空值占位符 */
    placeholder?: string
    /** 自定义脱敏文案（优先级高于内置规则） */
    masked?: string
  }

  interface Emits {
    (e: 'reveal', value: string): void
    (e: 'hide'): void
    (e: 'reveal-error', error: unknown): void
  }

  const props = withDefaults(defineProps<Props>(), {
    value: '',
    type: 'secret',
    revealFetcher: undefined,
    copyable: true,
    placeholder: '—',
    masked: ''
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

  const revealed = ref(false)
  const loading = ref(false)
  const fetchedValue = ref<string | null>(null)

  watch(
    () => props.value,
    () => {
      fetchedValue.value = null
      revealed.value = false
    }
  )

  const hasValue = computed(() => Boolean(props.value || props.masked || props.revealFetcher))

  const plainValue = computed(() => fetchedValue.value ?? props.value ?? '')

  const maskedText = computed(() => {
    if (props.masked) return props.masked
    if (props.value) return maskSensitiveValue(props.value, props.type)
    if (props.revealFetcher) return '••••••••'
    return ''
  })

  const displayText = computed(() => {
    if (!hasValue.value) return props.placeholder
    if (revealed.value) return plainValue.value || props.placeholder
    return maskedText.value || props.placeholder
  })

  const toggleAriaLabel = computed(() =>
    revealed.value
      ? tr('components.sensitiveText.hide', '隐藏敏感信息')
      : tr('components.sensitiveText.show', '显示敏感信息')
  )
  const toggleTooltip = computed(() => toggleAriaLabel.value)
  const copyAriaLabel = computed(() => tr('components.sensitiveText.copy', '复制完整内容'))
  const copyTooltip = computed(() => copyAriaLabel.value)

  const copySourceText = computed(() => plainValue.value)
  const copyTextResolver = computed(() => {
    if (props.revealFetcher && fetchedValue.value === null) {
      return async (): Promise<string> => {
        const result = await props.revealFetcher!()
        fetchedValue.value = result
        return result
      }
    }
    return undefined
  })

  const toggleReveal = async (): Promise<void> => {
    if (loading.value) return
    if (revealed.value) {
      revealed.value = false
      emit('hide')
      return
    }
    if (props.revealFetcher && fetchedValue.value === null) {
      loading.value = true
      try {
        const result = await props.revealFetcher()
        fetchedValue.value = result
        revealed.value = true
        emit('reveal', result)
      } catch (error) {
        emit('reveal-error', error)
        ElMessage.warning(tr('components.sensitiveText.revealFailed', '获取明文失败'))
      } finally {
        loading.value = false
      }
      return
    }
    revealed.value = true
    emit('reveal', plainValue.value)
  }
</script>

<style scoped lang="scss">
  .art-sensitive-text {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    vertical-align: middle;

    &.is-empty {
      color: var(--el-text-color-placeholder);
    }
  }

  .art-sensitive-text__value {
    min-width: 0;
    overflow: hidden;
    font-family: var(--art-font-mono);
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .art-sensitive-text__actions {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    align-items: center;
  }

  .art-sensitive-text__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: 0 4px;
    font-size: 14px;
    line-height: 1;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: var(--art-radius-sm, 6px);
    transition:
      color 0.15s ease,
      background-color 0.15s ease;

    &:hover:not(:disabled) {
      color: var(--theme-color, var(--el-color-primary));
      background-color: var(--art-hover-color);
    }

    &:focus-visible {
      outline: 2px solid var(--theme-color, var(--el-color-primary));
      outline-offset: 1px;
    }

    &:disabled {
      cursor: wait;
      opacity: 0.6;
    }
  }

  .is-spinning {
    animation: art-sensitive-spin 0.9s linear infinite;
  }

  @keyframes art-sensitive-spin {
    from {
      transform: rotate(0deg);
    }

    to {
      transform: rotate(360deg);
    }
  }
</style>
