<!-- 高危操作 Type-to-Confirm 二次确认弹窗（P0-4） -->
<template>
  <ElDialog
    :model-value="visible"
    width="min(460px, 94vw)"
    align-center
    append-to-body
    destroy-on-close
    :close-on-click-modal="false"
    :close-on-press-escape="true"
    :show-close="true"
    :before-close="handleBeforeClose"
    class="art-danger-confirm-dialog"
    @opened="focusInput"
    @closed="handleClosed"
  >
    <template #header>
      <div class="danger-header">
        <span class="danger-header__icon" aria-hidden="true">
          <ArtSvgIcon icon="ri:error-warning-fill" />
        </span>
        <span class="danger-header__title">{{ title }}</span>
      </div>
    </template>

    <div class="danger-body">
      <p class="danger-description">{{ description }}</p>

      <div class="danger-target">
        <span class="danger-target__label">{{ resolvedExpectedLabel }}</span>
        <div class="danger-target__row">
          <code class="danger-target__code" data-testid="danger-expected-text">{{
            expectedText
          }}</code>
          <ElButton
            link
            type="primary"
            size="small"
            class="danger-target__copy"
            :aria-label="copyAriaLabel"
            @click="handleCopyTarget"
          >
            <ArtSvgIcon :icon="copied ? 'ri:check-line' : 'ri:file-copy-line'" class="btn-icon" />
            {{ copied ? copiedText : copyTextLabel }}
          </ElButton>
        </div>
      </div>

      <div class="danger-input-group">
        <label class="danger-input-label" :for="inputId">{{ promptLabel }}</label>
        <ElInput
          :id="inputId"
          ref="inputRef"
          v-model="typedText"
          :placeholder="resolvedPlaceholder"
          autocomplete="off"
          spellcheck="false"
          data-testid="danger-confirm-input"
          @keydown.enter.prevent="handleEnter"
        />
      </div>
    </div>

    <template #footer>
      <div class="danger-footer">
        <ElButton data-testid="danger-cancel-btn" @click="handleCancel">
          {{ resolvedCancelText }}
        </ElButton>
        <ElButton
          type="danger"
          :disabled="!isMatched"
          data-testid="danger-confirm-btn"
          @click="handleConfirm"
        >
          {{ resolvedConfirmText }}
        </ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
  import { ElButton, ElDialog, ElInput, ElMessage, type InputInstance } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import i18n from '@/locales'
  import { copyText } from '@/utils/clipboard'

  defineOptions({ name: 'ArtDangerConfirmDialog' })

  interface Props {
    visible: boolean
    title: string
    description: string
    expectedText: string
    expectedLabel?: string
    confirmButtonText?: string
    cancelButtonText?: string
    placeholder?: string
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'confirm'): void
    (e: 'cancel'): void
    (e: 'closed'): void
  }

  const props = withDefaults(defineProps<Props>(), {
    expectedLabel: '',
    confirmButtonText: '',
    cancelButtonText: '',
    placeholder: ''
  })

  const emit = defineEmits<Emits>()

  function tr(key: string, fallback: string, named?: Record<string, unknown>): string {
    const globalI18n = i18n?.global as
      | {
          te?: (k: string) => boolean
          t?: (k: string, params?: Record<string, unknown>) => string
        }
      | undefined
    if (globalI18n?.te?.(key) && globalI18n.t) {
      return named ? globalI18n.t(key, named) : globalI18n.t(key)
    }
    return fallback
  }

  const inputId = `art-danger-input-${useId()}`
  const inputRef = ref<InputInstance>()
  const typedText = ref('')
  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  let settled = false

  const isMatched = computed(
    () => props.expectedText.length > 0 && typedText.value === props.expectedText
  )

  const resolvedExpectedLabel = computed(
    () => props.expectedLabel || tr('common.dangerConfirm.expectedLabel', '请输入以下内容以确认')
  )
  const resolvedConfirmText = computed(
    () => props.confirmButtonText || tr('common.dangerConfirm.confirmBtn', '确认执行')
  )
  const resolvedCancelText = computed(() => props.cancelButtonText || tr('common.cancel', '取消'))
  const resolvedPlaceholder = computed(
    () =>
      props.placeholder ||
      tr('common.dangerConfirm.placeholder', `输入 ${props.expectedText}`, {
        text: props.expectedText
      })
  )
  const promptLabel = computed(() =>
    tr('common.dangerConfirm.inputLabel', '确认文本（严格区分大小写）')
  )
  const copyTextLabel = computed(() => tr('common.copy', '复制'))
  const copiedText = computed(() => tr('common.copied', '已复制'))
  const copyAriaLabel = computed(() => tr('common.dangerConfirm.copyTarget', '复制确认文本'))

  watch(
    () => props.visible,
    (open) => {
      if (open) {
        typedText.value = ''
        copied.value = false
        settled = false
      }
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    if (copyTimer) clearTimeout(copyTimer)
  })

  const focusInput = async (): Promise<void> => {
    await nextTick()
    inputRef.value?.focus()
  }

  const handleCopyTarget = async (): Promise<void> => {
    const ok = await copyText(props.expectedText)
    if (ok) {
      copied.value = true
      if (copyTimer) clearTimeout(copyTimer)
      copyTimer = setTimeout(() => {
        copied.value = false
      }, 1800)
    } else {
      ElMessage.warning(tr('common.copyFailed', '复制失败'))
    }
  }

  const handleConfirm = (): void => {
    if (!isMatched.value || settled) return
    settled = true
    emit('confirm')
    emit('update:visible', false)
  }

  const handleCancel = (): void => {
    if (settled) return
    settled = true
    emit('cancel')
    emit('update:visible', false)
  }

  const handleBeforeClose = (done: () => void): void => {
    if (!settled) {
      settled = true
      emit('cancel')
    }
    emit('update:visible', false)
    done()
  }

  const handleEnter = (): void => {
    if (isMatched.value) {
      handleConfirm()
    }
  }

  const handleClosed = (): void => {
    emit('closed')
  }
</script>

<style scoped lang="scss">
  .danger-header {
    display: flex;
    gap: 10px;
    align-items: center;
  }

  .danger-header__icon {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    font-size: 18px;
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
    border-radius: 50%;
  }

  .danger-header__title {
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--art-gray-900);
  }

  .danger-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .danger-description {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: var(--art-gray-600);
  }

  .danger-target {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: color-mix(in srgb, var(--el-color-danger) 6%, var(--el-fill-color-light));
    border: 1px solid var(--el-color-danger-light-7);
    border-radius: var(--el-border-radius-base);
  }

  .danger-target__label {
    font-size: 12px;
    color: var(--art-gray-600);
  }

  .danger-target__row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .danger-target__code {
    min-width: 0;
    font-family: var(--art-font-mono);
    font-size: 13px;
    font-weight: 700;
    color: var(--el-color-danger);
    word-break: break-all;
    user-select: all;
  }

  .danger-target__copy {
    flex-shrink: 0;
  }

  .danger-input-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .danger-input-label {
    font-size: 12px;
    font-weight: 500;
    color: var(--art-gray-700);
  }

  .danger-footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
