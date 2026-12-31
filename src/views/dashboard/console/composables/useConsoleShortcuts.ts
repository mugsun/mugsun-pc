import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fetchWorkbenchShortcuts, saveWorkbenchShortcuts } from '@/api/workbench'
import { loadCard, type CardState } from './consoleCard'

export interface Shortcut {
  name: string
  path: string
}

export function useConsoleShortcuts(canOpen: (path: string) => boolean, shortcutsState: CardState) {
  const { t, locale } = useI18n()
  // ===== 快捷入口候选目录（含核心模块 + AI / GIS / 埋点 / 流程中心 / 站内信 / 节假日）=====
  const CATALOG = computed(() => [
    { name: t('pages.dashboard.console.catalog.user'), path: '/system/user' },
    { name: t('pages.dashboard.console.catalog.role'), path: '/system/role' },
    { name: t('pages.dashboard.console.catalog.menu'), path: '/system/menu' },
    { name: t('pages.dashboard.console.catalog.dept'), path: '/system/dept' },
    { name: t('pages.dashboard.console.catalog.post'), path: '/system/post' },
    { name: t('pages.dashboard.console.catalog.dict'), path: '/system/dict' },
    { name: t('pages.dashboard.console.catalog.param'), path: '/system/param' },
    { name: t('pages.dashboard.console.catalog.tenant'), path: '/saas/tenant' },
    { name: t('pages.dashboard.console.catalog.notice'), path: '/system/notice' },
    { name: t('pages.dashboard.console.catalog.myNotice'), path: '/system/my-notice' },
    { name: t('pages.dashboard.console.catalog.message'), path: '/system/message' },
    { name: t('pages.dashboard.console.catalog.flowTodo'), path: '/system/flow-todo' },
    { name: t('pages.dashboard.console.catalog.flowCenter'), path: '/system/flow-center' },
    { name: t('pages.dashboard.console.catalog.holiday'), path: '/system/holiday' },
    { name: t('pages.dashboard.console.catalog.codegen'), path: '/system/gen' },
    { name: t('pages.dashboard.console.catalog.job'), path: '/system/job' },
    { name: t('pages.dashboard.console.catalog.report'), path: '/system/report' },
    { name: t('pages.dashboard.console.catalog.aiAssistant'), path: '/ai/assistant' },
    { name: t('pages.dashboard.console.catalog.gisWorkspace'), path: '/gis/workspace' },
    { name: t('pages.dashboard.console.catalog.trackOverview'), path: '/track/overview' },
    { name: t('pages.dashboard.console.catalog.helpDoc'), path: '/system/help-doc' },
    { name: t('pages.dashboard.console.catalog.changelog'), path: '/system/changelog' }
  ])
  const DEFAULT_PATHS = [
    '/system/user',
    '/system/role',
    '/system/menu',
    '/system/dict',
    '/system/notice',
    '/system/changelog'
  ]

  // ===== 快捷入口 =====
  const shortcuts = ref<Shortcut[]>([])
  const savedShortcutPaths = ref<string[]>(DEFAULT_PATHS)
  const editorVisible = ref(false)
  const selectedPaths = ref<string[]>([])
  const saving = ref(false)
  // 展示用的默认入口不代表已读到用户配置。刷新失败时仍可沿用上次成功的配置。
  const canEditShortcuts = computed(() => shortcutsState.lastSuccess !== null)
  let shortcutEditSeq = 0
  watch(
    editorVisible,
    () => {
      shortcutEditSeq++
      saving.value = false
    },
    { flush: 'sync' }
  )

  const reachableCatalog = computed(() => CATALOG.value.filter((c) => canOpen(c.path)))

  // 目录只用于校验可达性和解析当前语言下的名称，顺序始终取自用户保存的路径。
  const resolveShortcuts = (paths: string[]) => {
    const catalog = new Map(reachableCatalog.value.map((entry) => [entry.path, entry]))
    return [...new Set(paths)].flatMap((path) => catalog.get(path) ?? [])
  }
  const selectedShortcuts = computed(() => resolveShortcuts(selectedPaths.value))

  const applyShortcuts = (paths: string[]) => {
    savedShortcutPaths.value = paths
    shortcuts.value = resolveShortcuts(paths)
  }

  // 切换中英文时自动同步快捷入口译文
  watch(locale, () => {
    applyShortcuts(savedShortcutPaths.value)
  })

  const loadShortcuts = async () => {
    await loadCard(shortcutsState, fetchWorkbenchShortcuts, (json) => {
      if (json === null || json === '') return applyShortcuts(DEFAULT_PATHS)
      const entries: unknown = JSON.parse(json)
      if (!Array.isArray(entries) || entries.some((entry) => typeof entry?.path !== 'string')) {
        throw new TypeError()
      }
      applyShortcuts(entries.map((entry) => entry.path))
    })
    if (shortcutsState.failed && shortcutsState.lastSuccess === null) applyShortcuts(DEFAULT_PATHS)
  }

  const openShortcutEditor = () => {
    if (!canEditShortcuts.value || editorVisible.value) return
    selectedPaths.value = shortcuts.value.map((s) => s.path)
    editorVisible.value = true
  }

  const saveShortcuts = async () => {
    if (!canEditShortcuts.value || !editorVisible.value || saving.value) return
    const seq = shortcutEditSeq
    saving.value = true
    try {
      const list = selectedShortcuts.value
      await saveWorkbenchShortcuts(JSON.stringify(list))
      if (seq !== shortcutEditSeq || !editorVisible.value) return
      shortcutsState.seq++
      shortcutsState.pending = false
      shortcutsState.failed = false
      shortcutsState.lastSuccess = Date.now()
      applyShortcuts(list.map((s) => s.path))
      editorVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === shortcutEditSeq) saving.value = false
    }
  }

  return {
    shortcuts,
    saving,
    canEditShortcuts,
    selectedPaths,
    editorVisible,
    reachableCatalog,
    selectedShortcuts,
    openShortcutEditor,
    loadShortcuts,
    saveShortcuts
  }
}
