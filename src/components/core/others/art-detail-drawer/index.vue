<!-- 非打断式响应式详情抽屉（P1-6）：支持元信息胶囊、骨架屏、上下条键盘翻页、JSON 等宽预览与一键复制 -->
<template>
  <ElDrawer
    :model-value="visible"
    :size="size"
    direction="rtl"
    append-to-body
    destroy-on-close
    class="art-detail-drawer"
    @update:model-value="emit('update:visible', $event)"
  >
    <template #header>
      <div class="detail-header">
        <div class="detail-header__main">
          <div class="detail-header__title-row">
            <h3 class="detail-header__title">{{ title }}</h3>
            <span v-if="positionText" class="detail-header__position tabular-nums">
              {{ positionText }}
            </span>
          </div>
          <p v-if="subtitle" class="detail-header__subtitle">{{ subtitle }}</p>
        </div>

        <div class="detail-header__actions">
          <slot name="header-extra" />
          <div v-if="showNav" class="detail-nav-group" role="group" :aria-label="navGroupLabel">
            <ElButton
              size="small"
              :disabled="!hasPrev"
              :title="prevTooltip"
              :aria-label="prevTooltip"
              data-testid="detail-drawer-prev"
              @click="emit('prev')"
            >
              <ArtSvgIcon icon="ri:arrow-up-line" />
            </ElButton>
            <ElButton
              size="small"
              :disabled="!hasNext"
              :title="nextTooltip"
              :aria-label="nextTooltip"
              data-testid="detail-drawer-next"
              @click="emit('next')"
            >
              <ArtSvgIcon icon="ri:arrow-down-line" />
            </ElButton>
          </div>
        </div>
      </div>
    </template>

    <div class="detail-body">
      <div v-if="$slots.meta" class="detail-meta-bar">
        <slot name="meta" />
      </div>

      <div v-if="loading" class="detail-skeleton" data-testid="detail-drawer-skeleton">
        <ElSkeleton :rows="6" animated />
      </div>

      <template v-else>
        <div class="detail-content">
          <slot />
        </div>

        <section v-if="hasJson" class="detail-json-section">
          <div class="detail-json-header">
            <span class="detail-json-title">
              <ArtSvgIcon icon="ri:code-box-line" class="btn-icon" />
              {{ resolvedJsonTitle }}
            </span>
            <ElButton
              link
              type="primary"
              size="small"
              data-testid="detail-drawer-copy-json"
              @click="handleCopyJson"
            >
              <ArtSvgIcon :icon="copied ? 'ri:check-line' : 'ri:file-copy-line'" class="btn-icon" />
              {{ copied ? copiedLabel : copyLabel }}
            </ElButton>
          </div>
          <pre class="art-code-pre detail-json-pre">{{ formattedJson }}</pre>
        </section>
      </template>
    </div>

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { ElButton, ElDrawer, ElMessage, ElSkeleton } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import i18n from '@/locales'
  import { copyText } from '@/utils/clipboard'

  defineOptions({ name: 'ArtDetailDrawer' })

  interface Props {
    visible: boolean
    title?: string
    subtitle?: string
    loading?: boolean
    size?: string
    hasPrev?: boolean
    hasNext?: boolean
    showNav?: boolean
    positionText?: string
    json?: unknown
    jsonTitle?: string
    enableKeyboardNav?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'prev'): void
    (e: 'next'): void
  }

  const props = withDefaults(defineProps<Props>(), {
    title: '',
    subtitle: '',
    loading: false,
    size: 'min(760px, 95vw)',
    hasPrev: false,
    hasNext: false,
    showNav: true,
    positionText: '',
    json: undefined,
    jsonTitle: '',
    enableKeyboardNav: true
  })

  const emit = defineEmits<Emits>()

  function tr(key: string, fallback: string): string {
    const globalI18n = i18n?.global as
      | {
          te?: (k: string) => boolean
          t?: (k: string) => string
        }
      | undefined
    if (globalI18n?.te?.(key) && globalI18n.t) {
      return globalI18n.t(key)
    }
    return fallback
  }

  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined

  const navGroupLabel = computed(() => tr('common.detailDrawer.navGroup', '记录导航'))
  const prevTooltip = computed(() => tr('common.detailDrawer.prev', '上一条 (↑)'))
  const nextTooltip = computed(() => tr('common.detailDrawer.next', '下一条 (↓)'))
  const resolvedJsonTitle = computed(() => props.jsonTitle || 'JSON')
  const copyLabel = computed(() => tr('common.copy', '复制'))
  const copiedLabel = computed(() => tr('common.copied', '已复制'))

  const hasJson = computed(() => {
    if (props.json === undefined || props.json === null || props.json === '') return false
    return true
  })

  const formattedJson = computed(() => {
    if (!hasJson.value) return ''
    if (typeof props.json === 'string') {
      try {
        return JSON.stringify(JSON.parse(props.json), null, 2)
      } catch {
        return props.json
      }
    }
    try {
      return JSON.stringify(props.json, null, 2)
    } catch {
      return String(props.json)
    }
  })

  const handleCopyJson = async (): Promise<void> => {
    const text = formattedJson.value
    if (!text) return
    const ok = await copyText(text)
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

  function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false
    const tag = target.tagName.toLowerCase()
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
  }

  const handleKeydown = (event: KeyboardEvent): void => {
    if (!props.visible || !props.enableKeyboardNav) return
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (isTypingTarget(event.target)) return
    if (event.key === 'ArrowUp' && props.hasPrev) {
      event.preventDefault()
      emit('prev')
    } else if (event.key === 'ArrowDown' && props.hasNext) {
      event.preventDefault()
      emit('next')
    }
  }

  let keyListenerAttached = false

  const attachKeyListener = (): void => {
    if (keyListenerAttached || typeof window === 'undefined') return
    window.addEventListener('keydown', handleKeydown)
    keyListenerAttached = true
  }

  const detachKeyListener = (): void => {
    if (!keyListenerAttached || typeof window === 'undefined') return
    window.removeEventListener('keydown', handleKeydown)
    keyListenerAttached = false
  }

  watch(
    () => props.visible && props.enableKeyboardNav,
    (active) => {
      if (active) attachKeyListener()
      else detachKeyListener()
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    detachKeyListener()
    if (copyTimer) clearTimeout(copyTimer)
  })
</script>

<style scoped lang="scss">
  .detail-header {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    width: 100%;
    padding-right: 8px;
  }

  .detail-header__main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .detail-header__title-row {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .detail-header__title {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
    color: var(--art-gray-900);
    white-space: nowrap;
  }

  .detail-header__position {
    flex-shrink: 0;
    padding: 1px 7px;
    font-size: 12px;
    color: var(--art-gray-600);
    background: var(--el-fill-color-light);
    border-radius: 999px;
  }

  .detail-header__subtitle {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 12px;
    color: var(--art-gray-500);
    white-space: nowrap;
  }

  .detail-header__actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
  }

  .detail-nav-group {
    display: inline-flex;
    gap: 4px;
    align-items: center;

    :deep(.el-button) {
      width: 28px;
      height: 28px;
      padding: 0;
      margin-left: 0;
    }
  }

  .detail-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .detail-meta-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--default-border);
  }

  .detail-skeleton {
    padding: 8px 0;
  }

  .detail-content {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .detail-json-section {
    overflow: hidden;
    border: 1px solid var(--default-border);
    border-radius: var(--el-border-radius-base);
  }

  .detail-json-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    background: var(--el-fill-color-light);
    border-bottom: 1px solid var(--default-border);
  }

  .detail-json-title {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    font-family: var(--art-font-mono);
    font-size: 12px;
    font-weight: 600;
    color: var(--art-gray-700);
  }

  .detail-json-pre {
    max-height: 360px;
    margin: 0;
    overflow: auto;
    border: 0;
    border-radius: 0;
  }
</style>
