<!-- 全站快捷键速查弹窗：按 `?` 键触发（输入框聚焦时不拦截）（P2-1） -->
<template>
  <ElDialog
    v-model="visible"
    :title="dialogTitle"
    width="min(520px, 94vw)"
    align-center
    append-to-body
    :close-on-click-modal="false"
    class="art-shortcut-dialog"
  >
    <div class="shortcut-groups">
      <section v-for="section in groupedShortcuts" :key="section.group" class="shortcut-group">
        <h3 class="shortcut-group__title">{{ section.group }}</h3>
        <ul class="shortcut-list">
          <li v-for="item in section.items" :key="item.id" class="shortcut-item">
            <span class="shortcut-item__desc">{{ item.description }}</span>
            <span class="shortcut-item__keys" aria-hidden="true">
              <template v-for="(keyText, idx) in item.formattedKeys" :key="`${item.id}-${idx}`">
                <span v-if="idx > 0" class="shortcut-plus">+</span>
                <kbd class="shortcut-kbd">{{ keyText }}</kbd>
              </template>
            </span>
          </li>
        </ul>
      </section>
    </div>
    <template #footer>
      <span class="shortcut-hint">{{ footerHint }}</span>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref } from 'vue'
  import { ElDialog } from 'element-plus'
  import {
    formatShortcutKeys,
    isEditableTarget,
    isMacPlatform,
    useShortcutRegistry
  } from '@/hooks/core/useShortcutRegistry'
  import i18n from '@/locales'

  defineOptions({ name: 'ArtShortcutDialog' })

  interface DisplayShortcutItem {
    id: string
    description: string
    formattedKeys: string[]
  }

  interface ShortcutGroupSection {
    group: string
    items: DisplayShortcutItem[]
  }

  function tr(key: string, fallback: string): string {
    const globalI18n = i18n?.global as
      | { te?: (k: string) => boolean; t?: (k: string) => string }
      | undefined
    if (globalI18n?.te?.(key) && globalI18n.t) {
      return globalI18n.t(key)
    }
    return fallback
  }

  const visible = ref(false)
  const isMac = isMacPlatform()
  const { shortcuts } = useShortcutRegistry()

  const dialogTitle = computed(() => tr('components.shortcutDialog.title', '键盘快捷键'))
  const footerHint = computed(() =>
    tr('components.shortcutDialog.hint', '按 Esc 关闭弹窗；在输入框中按 ? 不会触发')
  )

  const groupedShortcuts = computed<ShortcutGroupSection[]>(() => {
    const map = new Map<string, DisplayShortcutItem[]>()
    for (const entry of shortcuts.value) {
      const sourceKeys = isMac && entry.macKeys ? entry.macKeys : entry.keys
      const displayItem: DisplayShortcutItem = {
        id: entry.id,
        description: entry.description,
        formattedKeys: formatShortcutKeys(sourceKeys, isMac)
      }
      const list = map.get(entry.group)
      if (list) {
        list.push(displayItem)
      } else {
        map.set(entry.group, [displayItem])
      }
    }
    return Array.from(map.entries()).map(([group, items]) => ({ group, items }))
  })

  const open = (): void => {
    visible.value = true
  }

  const close = (): void => {
    visible.value = false
  }

  const handleKeydown = (event: KeyboardEvent): void => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    const isQuestionMark = event.key === '?' || (event.shiftKey && event.code === 'Slash')
    if (!isQuestionMark) return
    if (isEditableTarget(event.target)) return
    event.preventDefault()
    visible.value = !visible.value
  }

  onMounted(() => {
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    document.removeEventListener('keydown', handleKeydown)
  })

  defineExpose({ open, close })
</script>

<style scoped lang="scss">
  .shortcut-groups {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .shortcut-group__title {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
    letter-spacing: 0.02em;
  }

  .shortcut-list {
    padding: 0;
    margin: 0;
    list-style: none;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--art-radius-sm, 6px);
  }

  .shortcut-item {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);

    &:last-child {
      border-bottom: none;
    }
  }

  .shortcut-item__desc {
    font-size: 13px;
    color: var(--art-gray-800);
  }

  .shortcut-item__keys {
    display: inline-flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
  }

  .shortcut-plus {
    font-size: 11px;
    color: var(--el-text-color-placeholder);
  }

  .shortcut-kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 22px;
    padding: 0 6px;
    font-family: var(--art-font-mono);
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    color: var(--art-gray-800);
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color);
    border-bottom-width: 2px;
    border-radius: 4px;
  }

  .shortcut-hint {
    display: block;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    text-align: left;
  }
</style>
