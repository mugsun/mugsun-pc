import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useMenuStore } from '@/store/modules/menu'
import { useWorktabStore } from '@/store/modules/worktab'
import { useUserStore } from '@/store/modules/user'
import { formatMenuTitle } from '@/utils/router'
import { fetchSearchSuggest, type SearchSuggestItem } from '@/api/search'
import type { AppRouteRecord } from '@/types/router'
import type { WorkTab } from '@/types'
import type { PaletteAction } from './useGlobalSearchActions'

export type SearchSourceStatus = 'idle' | 'loading' | 'ready' | 'error'
const sources = ['menus', 'data'] as const
type SearchSource = (typeof sources)[number]
type SearchGroupKey = 'recent' | 'actions' | 'history' | 'menus' | 'data'
type Entry =
  | { group: 'actions'; action: PaletteAction }
  | { group: 'recent'; tab: WorkTab; title: string }
  | { group: 'menus'; route: AppRouteRecord; title: string }
  | { group: 'data'; data: SearchSuggestItem }
  | { group: 'history'; route: AppRouteRecord; historyIndex: number; title: string }
export type PaletteItem = Entry & { key: string; id: string; globalIndex: number }
interface GroupedSection {
  group: SearchGroupKey
  title: string
  items: PaletteItem[]
}

const RECENT_MAX_LENGTH = 5
const flattenAndFilterMenuItems = (items: AppRouteRecord[], val: string): AppRouteRecord[] => {
  const lowerVal = val.toLowerCase()
  const result: AppRouteRecord[] = []

  const flattenAndMatch = (item: AppRouteRecord) => {
    if (item.meta?.isHide) return

    const lowerItemTitle = formatMenuTitle(item.meta.title).toLowerCase()

    if (item.children && item.children.length > 0) {
      item.children.forEach(flattenAndMatch)
      return
    }

    if (
      lowerItemTitle.includes(lowerVal) &&
      ((item.path && item.path.trim()) || item.meta.link || item.meta.isIframe)
    ) {
      result.push({ ...item, children: undefined })
    }
  }

  items.forEach(flattenAndMatch)
  return result
}

export function splitHighlightSegments(text: string, query: string) {
  const term = query.trim()
  if (!term) return [{ text, match: false }]
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text
    .split(new RegExp('(' + escaped + ')', 'iu'))
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => part.text)
}

export function useGlobalSearchState(
  matchActions: (query: string, commandMode: boolean) => PaletteAction[]
) {
  const { t } = useI18n()
  const router = useRouter()
  const { menuList } = storeToRefs(useMenuStore())
  const { opened: openedTabs } = storeToRefs(useWorktabStore())
  const { searchHistory: historyResult } = storeToRefs(useUserStore())
  const searchVal = ref('')
  const activeIndex = ref(0)
  const searchResult = ref<AppRouteRecord[]>([])
  const dataResult = ref<SearchSuggestItem[]>([])
  const sourceStatus: Ref<{ menus: SearchSourceStatus; data: SearchSourceStatus }> = ref({
    menus: 'idle',
    data: 'idle'
  })
  const failedSources = computed(() =>
    sources.filter((source) => sourceStatus.value[source] === 'error')
  )
  const showLoadingState = computed(() =>
    sources.some((source) => sourceStatus.value[source] === 'loading')
  )
  const commandMode = computed(() => searchVal.value.trimStart().startsWith('>'))
  const query = computed(() => searchVal.value.trim().replace(/^>\s*/, ''))
  const matchedActions = computed(() => matchActions(query.value, commandMode.value))
  const suggestSeq = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  function searchMenus(keyword: string) {
    sourceStatus.value.menus = 'loading'
    try {
      searchResult.value = flattenAndFilterMenuItems(menuList.value, keyword)
      sourceStatus.value.menus = 'ready'
    } catch {
      searchResult.value = []
      sourceStatus.value.menus = 'error'
    }
  }

  async function searchData(keyword: string, request: number) {
    if (request !== suggestSeq.value) return
    try {
      const rows = await fetchSearchSuggest(keyword)
      if (request !== suggestSeq.value) return
      if (
        !Array.isArray(rows) ||
        rows.some((row) => !row || typeof row.path !== 'string' || typeof row.title !== 'string')
      ) {
        sourceStatus.value.data = 'error'
        return
      }
      dataResult.value = rows
      sourceStatus.value.data = 'ready'
    } catch {
      if (request === suggestSeq.value) sourceStatus.value.data = 'error'
    }
  }

  function invalidate() {
    clearTimeout(timer)
    suggestSeq.value++
  }
  onUnmounted(invalidate)

  function search(value: string) {
    invalidate()
    searchVal.value = value
    activeIndex.value = 0
    searchResult.value = []
    dataResult.value = []
    const keyword = query.value
    if (!keyword || commandMode.value) {
      sourceStatus.value = { menus: 'idle', data: 'idle' }
      return
    }
    sourceStatus.value.data = 'loading'
    searchMenus(keyword)
    const request = suggestSeq.value
    timer = setTimeout(() => void searchData(keyword, request), 300)
  }

  function retrySource(source: SearchSource) {
    if (sourceStatus.value[source] !== 'error' || commandMode.value || !query.value) return
    if (source === 'menus') return searchMenus(query.value)
    sourceStatus.value.data = 'loading'
    void searchData(query.value, ++suggestSeq.value)
  }

  const recentTabs = computed<WorkTab[]>(() => {
    if (searchVal.value.trim()) return []
    const currentPath = router.currentRoute.value?.path
    const opened = Array.isArray(openedTabs.value) ? openedTabs.value : []
    return [...opened]
      .reverse() // 旧缓存无时间戳时仍按原顺序倒排
      .sort((a, b) => (b?.lastVisitedAt || 0) - (a?.lastVisitedAt || 0))
      .filter((tab) => tab?.path && tab.path !== currentPath)
      .slice(0, RECENT_MAX_LENGTH)
  })

  const groupTitles = computed<Record<SearchGroupKey, string>>(() => ({
    recent: t('search.recentTitle'),
    actions: t('search.actionsTitle'),
    history: t('search.historyTitle'),
    menus: t('search.menusTitle'),
    data: t('search.dataTitle')
  }))

  // 统一扁平分组索引模型：所有分组共享单一线性 activeIndex (0..flatItems.length - 1)

  const flatItems = computed<PaletteItem[]>(() => {
    const items: PaletteItem[] = []
    const pushItem = (entry: Entry & { key: string }) => {
      const globalIndex = items.length
      items.push({
        ...entry,
        id: `art-search-opt-${globalIndex}`,
        globalIndex
      })
    }

    const hasQuery = Boolean(searchVal.value.trim())

    if (!hasQuery) {
      recentTabs.value.forEach((tab, idx) => {
        pushItem({
          group: 'recent',
          key: `recent-${idx}-${tab.path}`,
          tab,
          title: tab.customTitle || formatMenuTitle(tab.title) || tab.path
        })
      })
    }

    matchedActions.value.forEach((action) => {
      pushItem({ group: 'actions', key: action.id, action })
    })

    if (!hasQuery) {
      historyResult.value.forEach((route, idx) => {
        pushItem({
          group: 'history',
          key: `history-${idx}-${route.path || String(route.meta?.link || '')}`,
          historyIndex: idx,
          route,
          title: formatMenuTitle(route.meta?.title || '')
        })
      })
    } else if (!commandMode.value) {
      searchResult.value.forEach((route, idx) => {
        pushItem({
          group: 'menus',
          key: `menu-${idx}-${route.path || String(route.meta?.link || '')}`,
          route,
          title: formatMenuTitle(route.meta?.title || '')
        })
      })

      dataResult.value.forEach((data, idx) => {
        pushItem({
          group: 'data',
          key: `data-${idx}-${data.type}-${data.path}`,
          data
        })
      })
    }

    return items
  })

  const groupedSections = computed<GroupedSection[]>(() => {
    const sections: GroupedSection[] = []
    const map = new Map<SearchGroupKey, GroupedSection>()

    for (const item of flatItems.value) {
      let section = map.get(item.group)
      if (!section) {
        section = {
          group: item.group,
          title: groupTitles.value[item.group],
          items: []
        }
        map.set(item.group, section)
        sections.push(section)
      }
      section.items.push(item)
    }

    return sections
  })

  const showEmptyState = computed(
    () =>
      !!query.value &&
      !showLoadingState.value &&
      !failedSources.value.length &&
      !flatItems.value.length
  )
  watch(flatItems, (items) => {
    activeIndex.value = Math.max(0, Math.min(activeIndex.value, items.length - 1))
  })

  return {
    searchVal,
    suggestSeq,
    activeIndex,
    historyResult,
    flatItems,
    groupedSections,
    commandMode,
    query,
    sourceStatus,
    failedSources,
    showLoadingState,
    showEmptyState,
    search,
    retrySource
  }
}
