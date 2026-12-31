<!-- 全局搜索 / 命令面板组件 -->
<template>
  <div class="layout-search">
    <ElDialog
      v-model="showSearchDialog"
      width="min(600px, 92vw)"
      :show-close="false"
      :lock-scroll="false"
      modal-class="search-modal"
      @close="closeSearchDialog"
      :close-on-click-modal="true"
    >
      <ElInput
        v-model.trim="searchVal"
        :placeholder="$t('search.placeholder')"
        :aria-label="$t('search.placeholder')"
        container-role="combobox"
        aria-autocomplete="list"
        :aria-expanded="isListboxExpanded"
        :aria-controls="listboxId"
        :aria-activedescendant="activeOptionId"
        @input="search"
        ref="searchInput"
        :prefix-icon="Search"
        class="search-input h-11"
      >
        <template #suffix>
          <div class="search-enter-hint flex-cc" aria-hidden="true">
            <ArtSvgIcon icon="ri:arrow-left-line" />
          </div>
        </template>
      </ElInput>

      <div v-show="showPanelBody" class="search-panel-body mt-3.5">
        <ElScrollbar
          v-show="flatItems.length > 0"
          max-height="360px"
          ref="searchResultScrollbar"
          always
        >
          <div
            :id="listboxId"
            role="listbox"
            :aria-label="tr('search.listboxLabel', '全局搜索结果', 'Global search results')"
            class="search-listbox w-full"
          >
            <div
              v-for="(section, sIdx) in groupedSections"
              :key="section.group"
              role="group"
              :aria-labelledby="`search-group-${section.group}`"
              class="search-section w-full"
              :class="{ 'mt-3': sIdx > 0 }"
            >
              <p
                :id="`search-group-${section.group}`"
                role="presentation"
                class="search-section-title"
              >
                {{ section.title }}
              </p>
              <div
                v-for="item in section.items"
                :key="item.key"
                class="box !mt-0 c-p text-base leading-none"
              >
                <div
                  :id="item.id"
                  role="option"
                  :aria-selected="isHighlighted(item.globalIndex)"
                  class="search-result-item mt-1.5 flex-cb"
                  :class="{
                    'is-highlighted': isHighlighted(item.globalIndex),
                    'search-data-item': item.group === 'data'
                  }"
                  @click="executeItem(item)"
                  @mouseenter="highlightOnHover(item.globalIndex)"
                >
                  <!-- 快捷系统动作 -->
                  <template v-if="item.group === 'actions'">
                    <span class="flex min-w-0 items-center gap-2 truncate">
                      <ArtSvgIcon
                        :icon="item.action.icon"
                        class="search-item-icon shrink-0 text-[15px]"
                      />
                      <span class="truncate">{{ item.action.title }}</span>
                      <span v-if="item.action.subtitle" class="search-item-sub shrink-0 text-xs">
                        {{ item.action.subtitle }}
                      </span>
                    </span>
                    <ArtSvgIcon
                      v-show="isHighlighted(item.globalIndex)"
                      icon="ri:arrow-left-line"
                      class="search-item-arrow shrink-0"
                    />
                  </template>

                  <!-- 最近访问页签 -->
                  <template v-else-if="item.group === 'recent'">
                    <span class="flex min-w-0 items-center gap-2 truncate">
                      <ArtSvgIcon
                        :icon="item.tab.icon || 'ri:history-line'"
                        class="search-item-icon shrink-0 text-[15px]"
                      />
                      <span class="truncate">{{ item.title }}</span>
                    </span>
                    <ArtSvgIcon
                      v-show="isHighlighted(item.globalIndex)"
                      icon="ri:arrow-left-line"
                      class="search-item-arrow shrink-0"
                    />
                  </template>

                  <!-- 菜单导航 -->
                  <template v-else-if="item.group === 'menus'">
                    <span class="flex min-w-0 items-center gap-2 truncate">
                      <ArtSvgIcon
                        :icon="item.route.meta?.icon || 'ri:menu-line'"
                        class="search-item-icon shrink-0 text-[15px]"
                      />
                      <span class="truncate">{{ item.title }}</span>
                    </span>
                    <ArtSvgIcon
                      v-show="isHighlighted(item.globalIndex)"
                      icon="ri:arrow-left-line"
                      class="search-item-arrow shrink-0"
                    />
                  </template>

                  <!-- 业务数据联想 -->
                  <template v-else-if="item.group === 'data'">
                    <span class="flex min-w-0 items-center gap-2 truncate">
                      <span class="search-type-badge shrink-0">
                        {{ item.data.typeName }}
                      </span>
                      <span class="truncate">{{ item.data.title }}</span>
                      <span v-if="item.data.subtitle" class="search-item-sub shrink-0 text-xs">
                        {{ item.data.subtitle }}
                      </span>
                    </span>
                    <ArtSvgIcon icon="ri:arrow-left-line" class="search-item-arrow shrink-0" />
                  </template>

                  <!-- 搜索历史 -->
                  <template v-else>
                    <span class="truncate">{{ item.title }}</span>
                    <button
                      type="button"
                      class="selected-icon history-delete-btn shrink-0 select-none rounded-full flex-cc c-p"
                      :aria-label="deleteHistoryLabel(item.title)"
                      @click.stop="deleteHistory(item.historyIndex)"
                    >
                      <ArtSvgIcon icon="ri:close-large-fill" class="text-xs" aria-hidden="true" />
                    </button>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </ElScrollbar>

        <div
          v-for="source in failedSources"
          :key="source"
          role="alert"
          :data-testid="'search-error-' + source"
          class="search-failure"
        >
          <span>{{ t(source === 'menus' ? 'search.menusFailed' : 'search.dataFailed') }}</span>
          <ElButton data-gate-action="query" size="small" @click="retrySource(source)">
            {{ t('common.session.retry') }}
          </ElButton>
        </div>

        <!-- 轻量业务数据搜索加载态 -->
        <div
          v-if="showLoadingState"
          data-testid="search-loading"
          role="status"
          aria-live="polite"
          class="search-status-row flex-c gap-2"
          :class="{ 'mt-2.5': flatItems.length > 0 }"
        >
          <ArtSvgIcon
            icon="ri:refresh-line"
            class="search-loading-spinner shrink-0 text-[15px]"
            aria-hidden="true"
          />
          <span>{{ tr('search.loading', '正在搜索业务数据...', 'Searching data...') }}</span>
        </div>

        <!-- 无命中空态 -->
        <div
          v-else-if="showEmptyState"
          data-testid="search-empty"
          role="status"
          aria-live="polite"
          class="search-empty-state flex-cc flex-col gap-2"
        >
          <ArtSvgIcon icon="ri:search-line" class="text-xl search-empty-icon" aria-hidden="true" />
          <p class="search-empty-text">{{ emptyStateText }}</p>
        </div>
      </div>

      <template #footer>
        <div class="search-footer flex w-full flex-wrap items-center gap-y-2">
          <div class="flex-cc">
            <ArtSvgIcon icon="ri:arrow-left-line" class="keyboard" />
            <span class="mr-3.5 text-xs text-g-600">{{ $t('search.selectKeydown') }}</span>
          </div>
          <div class="flex-c">
            <ArtSvgIcon icon="ri:arrow-up-wide-fill" class="keyboard" />
            <ArtSvgIcon icon="ri:arrow-down-wide-fill" class="keyboard" />
            <span class="mr-3.5 text-xs text-g-600">{{ $t('search.switchKeydown') }}</span>
          </div>
          <div class="flex-c">
            <i class="keyboard keyboard--esc flex-cc">
              <span class="text-[10px] font-medium not-italic">ESC</span>
            </i>
            <span class="mr-3.5 text-xs text-g-600">{{ $t('search.exitKeydown') }}</span>
          </div>
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script lang="ts" setup>
  import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
  import { useRouter, type LocationQueryRaw } from 'vue-router'
  import { storeToRefs } from 'pinia'
  import { useI18n } from 'vue-i18n'
  import {
    ElButton,
    ElDialog,
    ElInput,
    ElScrollbar,
    type InputInstance,
    type ScrollbarInstance
  } from 'element-plus'
  import { Search } from '@element-plus/icons-vue'
  import { useDebounceFn } from '@vueuse/core'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useUserStore } from '@/store/modules/user'
  import { useMenuStore } from '@/store/modules/menu'
  import { useWorktabStore } from '@/store/modules/worktab'
  import { useSettingStore } from '@/store/modules/setting'
  import { useCommon } from '@/hooks/core/useCommon'
  import { themeAnimation } from '@/utils/ui/animation'
  import { LanguageEnum } from '@/enums/appEnum'
  import { mittBus } from '@/utils/sys'
  import { formatMenuTitle } from '@/utils/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { fetchSearchSuggest, type SearchSuggestItem } from '@/api/search'
  import type { AppRouteRecord } from '@/types/router'
  import type { WorkTab } from '@/types'

  defineOptions({ name: 'ArtGlobalSearch' })

  type SearchGroupKey = 'recent' | 'actions' | 'history' | 'menus' | 'data'

  interface PaletteAction {
    id: string
    icon: string
    title: string
    subtitle?: string
    keywords: string[]
    core?: boolean
    restoreFocusOnRun?: boolean
    run: () => void
  }

  type PaletteItem =
    | {
        id: string
        group: 'actions'
        key: string
        globalIndex: number
        action: PaletteAction
      }
    | {
        id: string
        group: 'recent'
        key: string
        globalIndex: number
        tab: WorkTab
        title: string
      }
    | {
        id: string
        group: 'menus'
        key: string
        globalIndex: number
        route: AppRouteRecord
        title: string
      }
    | {
        id: string
        group: 'data'
        key: string
        globalIndex: number
        data: SearchSuggestItem
      }
    | {
        id: string
        group: 'history'
        key: string
        globalIndex: number
        historyIndex: number
        route: AppRouteRecord
        title: string
      }

  interface GroupedSection {
    group: SearchGroupKey
    title: string
    items: PaletteItem[]
  }

  const HISTORY_MAX_LENGTH = 10
  const RECENT_MAX_LENGTH = 5
  const listboxId = 'art-global-search-listbox'

  const router = useRouter()
  const { t, te, locale } = useI18n()
  const userStore = useUserStore()
  const settingStore = useSettingStore()
  const { menuList } = storeToRefs(useMenuStore())
  const { opened: openedTabs } = storeToRefs(useWorktabStore())
  const { isDark } = storeToRefs(settingStore)
  const { searchHistory: historyResult } = storeToRefs(userStore)
  const { homePath, refresh } = useCommon()

  const showSearchDialog = ref(false)
  const searchVal = ref('')
  const searchResult = ref<AppRouteRecord[]>([])
  const dataResult = ref<SearchSuggestItem[]>([])
  const isSearching = ref(false)
  const sources = ['menus', 'data'] as const
  type SearchSource = (typeof sources)[number]
  const failed = ref({ menus: false, data: false })
  const failedSources = computed(() => sources.filter((key) => failed.value[key]))
  const activeIndex = ref(0)
  const isKeyboardNavigating = ref(false)

  const searchInput = ref<InputInstance | null>(null)
  const searchResultScrollbar = ref<ScrollbarInstance>()

  let suggestSeq = 0
  let lastFocusedElement: HTMLElement | null = null
  let skipRestoreFocus = false
  let focusTimer: ReturnType<typeof setTimeout> | undefined
  let keyboardNavTimer: ReturnType<typeof setTimeout> | undefined

  const isEnglish = computed(() => locale.value === LanguageEnum.EN)

  const tr = (
    key: string,
    zhFallback: string,
    enFallback: string,
    params?: Record<string, string>
  ) => {
    if (te(key)) {
      return params ? t(key, params) : t(key)
    }
    const template = isEnglish.value ? enFallback : zhFallback
    if (!params) return template
    return Object.entries(params).reduce((acc, [k, v]) => acc.replaceAll(`{${k}}`, v), template)
  }

  const deleteHistoryLabel = (title: string) =>
    tr('search.deleteHistoryAria', `删除历史记录：${title}`, `Remove history item: ${title}`, {
      title
    })

  const emptyStateText = computed(() =>
    tr('search.empty', '未找到与「{keyword}」匹配的结果', 'No results found for "{keyword}"', {
      keyword: searchVal.value.trim()
    })
  )

  const toggleLanguageAction = () => {
    const nextLang = locale.value === LanguageEnum.ZH ? LanguageEnum.EN : LanguageEnum.ZH
    locale.value = nextLang
    userStore.setLanguage(nextLang)
    setTimeout(() => {
      refresh()
    }, 50)
  }

  const allActions = computed<PaletteAction[]>(() => [
    {
      id: 'toggle-theme',
      icon: isDark.value ? 'ri:sun-fill' : 'ri:moon-line',
      title: isDark.value
        ? tr('search.action.toggleThemeLight', '切换为亮色主题', 'Switch to light theme')
        : tr('search.action.toggleThemeDark', '切换为暗色主题', 'Switch to dark theme'),
      keywords: [
        '主题',
        '亮色',
        '暗色',
        '深色',
        '浅色',
        '夜间',
        '日间',
        '切换主题',
        'theme',
        'dark',
        'light',
        'mode',
        'toggle theme'
      ],
      core: true,
      restoreFocusOnRun: true,
      run: () => themeAnimation(undefined)
    },
    {
      id: 'toggle-language',
      icon: 'ri:translate-2',
      title: tr('search.action.toggleLanguage', '切换语言为 English', 'Switch language to Chinese'),
      keywords: [
        '语言',
        '中文',
        '英文',
        '切换语言',
        '国际化',
        '简体中文',
        'language',
        'lang',
        'english',
        'chinese',
        'zh',
        'en',
        'i18n',
        'locale'
      ],
      core: false,
      run: toggleLanguageAction
    },
    {
      id: 'lock-screen',
      icon: 'ri:lock-line',
      title: tr('search.action.lockScreen', '锁定屏幕', 'Lock screen'),
      keywords: ['锁屏', '锁定', '锁定屏幕', '离开', 'lock', 'lock screen', 'lockscreen', 'screen'],
      core: true,
      run: () => mittBus.emit('openLockScreen')
    },
    {
      id: 'open-settings',
      icon: 'ri:settings-3-line',
      title: tr('search.action.openSettings', '打开系统设置', 'Open system settings'),
      keywords: [
        '设置',
        '系统设置',
        '偏好',
        '配置',
        '外观',
        '布局',
        'setting',
        'settings',
        'preferences',
        'config'
      ],
      core: true,
      run: () => mittBus.emit('openSetting')
    },
    {
      id: 'go-home',
      icon: 'ri:home-line',
      title: tr('search.action.goHome', '返回工作台', 'Back to workbench'),
      keywords: [
        '工作台',
        '首页',
        '主页',
        '仪表盘',
        '返回工作台',
        'home',
        'workbench',
        'dashboard',
        'console'
      ],
      core: true,
      run: () => {
        router.push(homePath.value || '/')
      }
    }
  ])

  const matchesActionQuery = (action: PaletteAction, rawQuery: string) => {
    const tokens = rawQuery.toLowerCase().trim().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) return action.core === true
    const haystack = [action.title, action.subtitle || '', ...action.keywords]
      .join(' ')
      .toLowerCase()
    return tokens.every((tok) => haystack.includes(tok))
  }

  const matchedActions = computed<PaletteAction[]>(() => {
    const query = searchVal.value.trim()
    if (!query) {
      return allActions.value.filter((a) => a.core)
    }
    return allActions.value.filter((a) => matchesActionQuery(a, query))
  })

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
    recent: tr('search.recentTitle', '最近访问', 'Recent tabs'),
    actions: tr('search.actionsTitle', '快捷操作', 'Quick actions'),
    history: t('search.historyTitle'),
    menus: tr('search.menusTitle', '页面导航', 'Pages'),
    data: t('search.dataTitle')
  }))

  // 统一扁平分组索引模型：所有分组共享单一线性 activeIndex (0..flatItems.length - 1)
  type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

  const flatItems = computed<PaletteItem[]>(() => {
    const items: PaletteItem[] = []
    const pushItem = (entry: DistributiveOmit<PaletteItem, 'id' | 'globalIndex'>) => {
      const globalIndex = items.length
      items.push({
        ...entry,
        id: `art-search-opt-${globalIndex}`,
        globalIndex
      } as PaletteItem)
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

      matchedActions.value.forEach((action) => {
        pushItem({
          group: 'actions',
          key: `action-${action.id}`,
          action
        })
      })

      historyResult.value.forEach((route, idx) => {
        pushItem({
          group: 'history',
          key: `history-${idx}-${route.path || String(route.meta?.link || '')}`,
          historyIndex: idx,
          route,
          title: formatMenuTitle(route.meta?.title || '')
        })
      })
    } else {
      matchedActions.value.forEach((action) => {
        pushItem({
          group: 'actions',
          key: `action-${action.id}`,
          action
        })
      })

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

  const showLoadingState = computed(() => Boolean(searchVal.value.trim()) && isSearching.value)
  const showEmptyState = computed(
    () =>
      Boolean(searchVal.value.trim()) &&
      !isSearching.value &&
      !failedSources.value.length &&
      flatItems.value.length === 0
  )
  const showPanelBody = computed(
    () =>
      flatItems.value.length > 0 ||
      showLoadingState.value ||
      showEmptyState.value ||
      failedSources.value.length > 0
  )
  const isListboxExpanded = computed(() => showSearchDialog.value && flatItems.value.length > 0)
  const activeOptionId = computed(() => {
    if (!showSearchDialog.value || flatItems.value.length === 0) return undefined
    return flatItems.value[activeIndex.value]?.id
  })

  watch(flatItems, (items) => {
    if (items.length === 0) {
      activeIndex.value = 0
    } else if (activeIndex.value >= items.length) {
      activeIndex.value = items.length - 1
    } else if (activeIndex.value < 0) {
      activeIndex.value = 0
    }
  })

  // 生命周期钩子
  onMounted(() => {
    mittBus.on('openSearchDialog', openSearchDialog)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    suggestSeq++
    mittBus.off('openSearchDialog', openSearchDialog)
    document.removeEventListener('keydown', handleKeydown)
    clearTimeout(focusTimer)
    clearTimeout(keyboardNavTimer)
  })

  // 键盘快捷键处理
  const handleKeydown = (event: KeyboardEvent) => {
    const isMac = /MAC/i.test(navigator.platform || navigator.userAgent)
    const isCommandKey = isMac ? event.metaKey : event.ctrlKey

    if (isCommandKey && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      if (!showSearchDialog.value) {
        openSearchDialog()
      } else {
        focusInput()
      }
      return
    }

    if (!showSearchDialog.value) return
    if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('button'))
      return

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      highlightPrevious()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      highlightNext()
    } else if (event.key === 'Enter') {
      if (event.isComposing) return
      event.preventDefault()
      selectHighlighted()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      showSearchDialog.value = false
    }
  }

  const focusInput = () => {
    clearTimeout(focusTimer)
    focusTimer = setTimeout(() => {
      searchInput.value?.focus()
    }, 100)
  }

  const scheduleKeyboardNavReset = () => {
    clearTimeout(keyboardNavTimer)
    keyboardNavTimer = setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  function searchMenus(keyword: string) {
    failed.value.menus = false
    try {
      searchResult.value = keyword ? flattenAndFilterMenuItems(menuList.value, keyword) : []
    } catch {
      searchResult.value = []
      failed.value.menus = true
    }
  }

  // 联想接口只返回一个聚合结果。菜单走本地索引，两路可各自重试。
  async function fetchBackendSuggest(keyword: string, seq: number) {
    const owns = () => seq === suggestSeq && searchVal.value.trim() === keyword
    if (!owns()) return
    try {
      const rows = await fetchSearchSuggest(keyword)
      if (!owns()) return
      if (
        !Array.isArray(rows) ||
        rows.some((row) => !row || typeof row.path !== 'string' || typeof row.title !== 'string')
      ) {
        failed.value.data = true
        return
      }
      dataResult.value = rows
    } catch {
      if (owns()) failed.value.data = true
    } finally {
      if (owns()) isSearching.value = false
    }
  }

  const scheduleSuggest = useDebounceFn(fetchBackendSuggest, 300)
  const search = (val: string) => {
    const keyword = val.trim()
    activeIndex.value = 0
    searchMenus(keyword)
    dataResult.value = []
    failed.value.data = false
    isSearching.value = !!keyword
    suggestSeq++
    if (keyword) void scheduleSuggest(keyword, suggestSeq)
  }

  function retrySource(source: SearchSource) {
    const keyword = searchVal.value.trim()
    if (!keyword || !failed.value[source]) return
    searchInput.value?.focus()
    if (source === 'menus') return searchMenus(keyword)
    failed.value.data = false
    isSearching.value = true
    void fetchBackendSuggest(keyword, ++suggestSeq)
  }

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

  // 统一线性索引高亮与滚动跟随
  const highlightPrevious = () => {
    const len = flatItems.value.length
    if (len === 0) {
      activeIndex.value = 0
      return
    }
    isKeyboardNavigating.value = true
    activeIndex.value = (activeIndex.value - 1 + len) % len
    scrollToActiveItem()
    scheduleKeyboardNavReset()
  }

  const highlightNext = () => {
    const len = flatItems.value.length
    if (len === 0) {
      activeIndex.value = 0
      return
    }
    isKeyboardNavigating.value = true
    activeIndex.value = (activeIndex.value + 1) % len
    scrollToActiveItem()
    scheduleKeyboardNavReset()
  }

  const scrollToActiveItem = () => {
    nextTick(() => {
      const active = flatItems.value[activeIndex.value]
      if (!active) return
      const el = document.getElementById(active.id)
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' })
      }
    })
  }

  const selectHighlighted = () => {
    const item = flatItems.value[activeIndex.value]
    if (!item) return
    executeItem(item)
  }

  const isHighlighted = (index: number) => activeIndex.value === index

  const highlightOnHover = (index: number) => {
    if (!isKeyboardNavigating.value && index >= 0 && index < flatItems.value.length) {
      activeIndex.value = index
    }
  }

  const executeItem = (item: PaletteItem) => {
    if (item.group === 'actions') {
      skipRestoreFocus = !item.action.restoreFocusOnRun
      showSearchDialog.value = false
      resetSearchState()
      item.action.run()
      return
    }

    if (item.group === 'recent') {
      goRecentTab(item.tab)
      return
    }

    if (item.group === 'data') {
      goDataPage(item.data)
      return
    }

    searchGoPage(item.route)
  }

  const resetSearchState = () => {
    suggestSeq++
    failed.value = { menus: false, data: false }
    searchVal.value = ''
    searchResult.value = []
    dataResult.value = []
    isSearching.value = false
    activeIndex.value = 0
  }

  // 联想数据项跳转对应模块
  const goDataPage = (item: SearchSuggestItem) => {
    skipRestoreFocus = true
    showSearchDialog.value = false
    router.push(item.path)
    resetSearchState()
  }

  // 最近页签跳转
  const goRecentTab = (tab: WorkTab) => {
    skipRestoreFocus = true
    showSearchDialog.value = false
    router.push({
      path: tab.path,
      query: tab.query as LocationQueryRaw | undefined
    })
    resetSearchState()
  }

  const searchGoPage = (item: AppRouteRecord) => {
    skipRestoreFocus = true
    showSearchDialog.value = false
    addHistory(item)
    handleMenuJump(item)
    resetSearchState()
  }

  // 历史记录管理
  const updateHistory = () => {
    if (Array.isArray(historyResult.value)) {
      userStore.setSearchHistory(historyResult.value)
    }
  }

  const addHistory = (item: AppRouteRecord) => {
    const itemKey = item.path || String(item.meta?.link || '')
    const hasItemIndex = historyResult.value.findIndex(
      (historyItem: AppRouteRecord) =>
        (historyItem.path || String(historyItem.meta?.link || '')) === itemKey
    )

    if (hasItemIndex !== -1) {
      historyResult.value.splice(hasItemIndex, 1)
    } else if (historyResult.value.length >= HISTORY_MAX_LENGTH) {
      historyResult.value.pop()
    }

    const cleanedItem: AppRouteRecord = {
      ...item,
      meta: { ...item.meta }
    }
    delete cleanedItem.children
    delete cleanedItem.meta.authList
    historyResult.value.unshift(cleanedItem)
    updateHistory()
  }

  const deleteHistory = (index: number) => {
    if (index < 0 || index >= historyResult.value.length) return
    historyResult.value.splice(index, 1)
    updateHistory()
  }

  // 对话框控制
  const openSearchDialog = () => {
    if (!showSearchDialog.value) {
      const activeEl = document.activeElement
      lastFocusedElement =
        activeEl instanceof HTMLElement && activeEl !== document.body ? activeEl : null
      skipRestoreFocus = false
    }
    showSearchDialog.value = true
    focusInput()
  }

  const closeSearchDialog = () => {
    resetSearchState()
    const targetToRestore = skipRestoreFocus ? null : lastFocusedElement
    lastFocusedElement = null
    skipRestoreFocus = false
    if (targetToRestore) {
      nextTick(() => {
        if (targetToRestore.isConnected && typeof targetToRestore.focus === 'function') {
          targetToRestore.focus()
        }
      })
    }
  }
</script>
<style lang="scss" scoped>
  .search-failure {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    margin-top: 8px;
    color: var(--el-text-color-primary);
    background: var(--el-color-warning-light-9);
    border-radius: 8px;
  }

  .layout-search {
    :deep(.search-modal) {
      background-color: rgb(15 23 42 / 36%);
    }

    :deep(.el-dialog) {
      background-color: var(--el-bg-color-overlay, var(--default-box-color));
      border: 1px solid var(--default-border);
    }

    :deep(.el-dialog__header) {
      display: none;
    }

    :deep(.el-dialog__body) {
      padding: 16px 18px 14px !important;
    }

    :deep(.el-dialog__footer) {
      justify-content: flex-start;
      padding: 10px 18px;
    }

    .search-input {
      :deep(.el-input__wrapper) {
        min-height: 44px;
        padding: 2px 12px;
        background-color: var(--art-surface-subtle);
        border: 1px solid var(--default-border);
        border-radius: var(--art-radius-md, 8px) !important;
        box-shadow: none;
        transition:
          border-color 0.15s ease,
          background-color 0.15s ease,
          box-shadow 0.15s ease;

        &:hover:not(.is-focus) {
          border-color: var(--el-border-color-hover);
        }

        &.is-focus {
          background-color: var(--el-bg-color-overlay, var(--default-box-color));
          border-color: var(--el-color-primary);
          box-shadow: var(--art-focus-ring);
        }
      }

      :deep(.el-input__inner) {
        font-size: 14px;
        color: var(--art-gray-900) !important;
      }

      :deep(.el-input__prefix) {
        font-size: 16px;
        color: var(--art-gray-500);
      }
    }
  }

  .search-enter-hint {
    height: 20px;
    padding: 0 6px;
    font-size: 12px;
    color: var(--art-gray-500);
    background-color: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: var(--art-radius-xs, 4px);
  }

  .search-section-title {
    margin: 0 0 6px 2px;
    font-size: 12px;
    font-weight: 500;
    color: var(--art-gray-500);
  }

  .search-result-item {
    gap: 10px;
    height: 44px;
    padding: 0 14px;
    font-size: 14px;
    color: var(--art-gray-800);
    background-color: var(--art-surface-subtle);
    border: 1px solid transparent;
    border-radius: var(--art-radius-sm, 6px);
    transition:
      background-color 0.14s ease,
      border-color 0.14s ease,
      color 0.14s ease;

    .search-item-icon {
      color: var(--art-gray-500);
      transition: color 0.14s ease;
    }

    .search-item-sub {
      color: var(--art-gray-500);
    }

    .search-item-arrow {
      color: var(--art-gray-400);
      transition: color 0.14s ease;
    }

    &:hover {
      color: var(--art-gray-900);
      background-color: var(--art-hover-color);
      border-color: var(--default-border);
    }

    &.is-highlighted {
      color: #fff;
      background-color: var(--el-color-primary);
      border-color: transparent;

      .search-item-icon,
      .search-item-sub,
      .search-item-arrow {
        color: rgb(255 255 255 / 88%);
      }

      .selected-icon {
        color: rgb(255 255 255 / 85%);

        &:hover {
          color: #fff;
          background-color: rgb(255 255 255 / 16%);
        }

        &:focus-visible {
          outline-color: rgb(255 255 255 / 90%);
        }
      }
    }
  }

  .search-data-item {
    .search-type-badge {
      padding: 2px 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--art-primary-text, var(--el-color-primary));
      background-color: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
      border-radius: var(--art-radius-xs, 4px);
    }

    &.is-highlighted {
      .search-type-badge {
        color: #fff;
        background-color: rgb(255 255 255 / 18%);
      }
    }
  }

  .selected-icon {
    color: var(--art-gray-500);
    transition:
      background-color 0.14s ease,
      color 0.14s ease;

    &:hover {
      color: var(--art-gray-900);
      background-color: var(--default-border);
    }
  }

  .history-delete-btn {
    width: 24px;
    min-width: 24px;
    height: 24px;
    min-height: 24px;
    padding: 0;
    background: transparent;
    border: 0;

    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 1px;
    }
  }

  .search-status-row {
    padding: 8px 12px;
    font-size: 12px;
    color: var(--art-gray-500);
    background-color: var(--art-surface-subtle);
    border-radius: var(--art-radius-sm, 6px);
  }

  .search-loading-spinner {
    animation: art-search-spin 0.9s linear infinite;
  }

  .search-empty-state {
    padding: 28px 16px;
    color: var(--art-gray-500);
  }

  .search-empty-icon {
    color: var(--art-gray-400);
  }

  .search-empty-text {
    margin: 0;
    font-size: 13px;
    color: var(--art-gray-500);
  }

  @keyframes art-search-spin {
    from {
      transform: rotate(0deg);
    }

    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .search-loading-spinner {
      animation: none;
    }
  }

  .keyboard {
    box-sizing: border-box;
    width: 22px;
    height: 20px;
    padding: 0 4px;
    margin-right: 8px;
    color: var(--art-gray-500);
    background-color: var(--art-surface-subtle);
    border: 1px solid var(--default-border-dashed);
    border-radius: var(--art-radius-xs, 4px);
    box-shadow: 0 1px 0 var(--default-border-dashed);

    &:last-of-type {
      margin-right: 6px;
    }

    &--esc {
      width: 32px;
    }
  }

  html.dark .layout-search {
    :deep(.search-modal) {
      background-color: rgb(11 13 18 / 72%);
    }

    :deep(.el-dialog) {
      background-color: var(--el-bg-color-overlay);
      border-color: rgb(255 255 255 / 10%);
    }

    .search-input :deep(.el-input__wrapper) {
      background-color: var(--art-gray-200);
      border-color: rgb(255 255 255 / 12%);

      &.is-focus {
        background-color: var(--art-surface-subtle);
        border-color: var(--el-color-primary);
      }
    }

    .search-result-item.is-highlighted {
      background-color: color-mix(in srgb, var(--el-color-primary) 90%, #fff);
    }
  }
</style>
