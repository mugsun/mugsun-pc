<!-- 全局搜索组件 -->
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
        @input="search"
        @blur="searchBlur"
        ref="searchInput"
        :prefix-icon="Search"
        class="search-input h-11"
      >
        <template #suffix>
          <div class="search-enter-hint flex-cc">
            <ArtSvgIcon icon="ri:arrow-left-line" />
          </div>
        </template>
      </ElInput>
      <ElScrollbar
        v-show="hasListContent"
        class="mt-3.5"
        max-height="360px"
        ref="searchResultScrollbar"
        always
      >
        <div class="result w-full" v-show="searchResult.length">
          <div
            class="box !mt-0 c-p text-base leading-none"
            v-for="(item, index) in searchResult"
            :key="index"
          >
            <div
              class="search-result-item mt-1.5 flex-cb"
              :class="{ 'is-highlighted': isHighlighted(index) }"
              @click="searchGoPage(item)"
              @mouseenter="highlightOnHover(index)"
            >
              <span class="truncate">{{ formatMenuTitle(item.meta.title) }}</span>
              <ArtSvgIcon
                v-show="isHighlighted(index)"
                icon="ri:arrow-left-line"
                class="shrink-0"
              />
            </div>
          </div>
        </div>

        <!-- 后端业务数据联想（用户/部门/角色/通知） -->
        <div class="result w-full" v-show="dataResult.length">
          <p class="search-section-title mt-3">{{ $t('search.dataTitle') }}</p>
          <div
            class="box !mt-0 c-p text-base leading-none"
            v-for="(item, index) in dataResult"
            :key="'data-' + index"
          >
            <div
              class="search-result-item search-data-item mt-1.5 flex-cb"
              @click="goDataPage(item)"
            >
              <span class="flex min-w-0 items-center gap-2 truncate">
                <span class="search-type-badge shrink-0">
                  {{ item.typeName }}
                </span>
                <span class="truncate">{{ item.title }}</span>
                <span v-if="item.subtitle" class="search-item-sub shrink-0 text-xs">
                  {{ item.subtitle }}
                </span>
              </span>
              <ArtSvgIcon icon="ri:arrow-left-line" class="search-item-arrow shrink-0" />
            </div>
          </div>
        </div>

        <div
          v-show="!searchVal && searchResult.length === 0 && historyResult.length > 0"
          class="history-result"
        >
          <p class="search-section-title">{{ $t('search.historyTitle') }}</p>
          <div class="mt-1.5 w-full">
            <div
              class="box search-result-item mt-1.5 c-p flex-cb"
              v-for="(item, index) in historyResult"
              :key="index"
              :class="{ 'is-highlighted': historyHIndex === index }"
              @click="searchGoPage(item)"
              @mouseenter="highlightOnHoverHistory(index)"
            >
              <span class="truncate">{{ formatMenuTitle(item.meta.title) }}</span>
              <div
                class="selected-icon size-5 shrink-0 select-none rounded-full flex-cc c-p"
                @click.stop="deleteHistory(index)"
              >
                <ArtSvgIcon icon="ri:close-large-fill" class="text-xs" />
              </div>
            </div>
          </div>
        </div>
      </ElScrollbar>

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
  import { useUserStore } from '@/store/modules/user'
  import { AppRouteRecord } from '@/types/router'
  import { Search } from '@element-plus/icons-vue'
  import { mittBus } from '@/utils/sys'
  import { useMenuStore } from '@/store/modules/menu'
  import { formatMenuTitle } from '@/utils/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { type ScrollbarInstance } from 'element-plus'
  import { useDebounceFn } from '@vueuse/core'
  import { fetchSearchSuggest, type SearchSuggestItem } from '@/api/search'

  defineOptions({ name: 'ArtGlobalSearch' })

  const router = useRouter()
  const userStore = useUserStore()
  const { menuList } = storeToRefs(useMenuStore())

  const showSearchDialog = ref(false)
  const searchVal = ref('')
  const searchResult = ref<AppRouteRecord[]>([])
  const dataResult = ref<SearchSuggestItem[]>([])
  const historyMaxLength = 10

  const { searchHistory: historyResult } = storeToRefs(userStore)

  const hasListContent = computed(
    () =>
      searchResult.value.length > 0 ||
      dataResult.value.length > 0 ||
      (!searchVal.value && historyResult.value.length > 0)
  )

  const searchInput = ref<HTMLInputElement | null>(null)
  const highlightedIndex = ref(0)
  const historyHIndex = ref(0)
  const searchResultScrollbar = ref<ScrollbarInstance>()
  const isKeyboardNavigating = ref(false) // 新增状态：是否正在使用键盘导航

  // 生命周期钩子
  onMounted(() => {
    mittBus.on('openSearchDialog', openSearchDialog)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
    document.removeEventListener('keydown', handleKeydown)
  })

  // 键盘快捷键处理
  const handleKeydown = (event: KeyboardEvent) => {
    const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0
    const isCommandKey = isMac ? event.metaKey : event.ctrlKey

    if (isCommandKey && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      showSearchDialog.value = true
      focusInput()
    }

    // 当搜索对话框打开时，处理方向键和回车键
    if (showSearchDialog.value) {
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        highlightPrevious()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        highlightNext()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        selectHighlighted()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        showSearchDialog.value = false
      }
    }
  }

  const focusInput = () => {
    setTimeout(() => {
      searchInput.value?.focus()
    }, 100)
  }

  // 搜索逻辑
  const search = (val: string) => {
    if (val) {
      searchResult.value = flattenAndFilterMenuItems(menuList.value, val)
    } else {
      searchResult.value = []
    }
    // 输入变化立即清掉上一次的业务联想，避免显示与当前关键词无关的旧结果
    dataResult.value = []
    suggestSeq++
    fetchBackendSuggest(val, suggestSeq)
  }

  let suggestSeq = 0

  // 后端业务数据联想（防抖 + 序号防竞态，避免逐字符打接口与旧响应回写）
  const fetchBackendSuggest = useDebounceFn(async (val: string, seq: number) => {
    if (!val) {
      dataResult.value = []
      return
    }
    try {
      const rows = (await fetchSearchSuggest(val)) || []
      if (seq !== suggestSeq || searchVal.value.trim() !== val) return
      dataResult.value = rows
    } catch {
      if (seq === suggestSeq) dataResult.value = []
    }
  }, 300)

  // 联想数据项跳转对应模块
  const goDataPage = (item: SearchSuggestItem) => {
    showSearchDialog.value = false
    router.push(item.path)
    searchVal.value = ''
    searchResult.value = []
    dataResult.value = []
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

  // 高亮控制并实现滚动条跟随
  const highlightPrevious = () => {
    isKeyboardNavigating.value = true
    if (searchVal.value) {
      highlightedIndex.value =
        (highlightedIndex.value - 1 + searchResult.value.length) % searchResult.value.length
      scrollToHighlightedItem()
    } else {
      historyHIndex.value =
        (historyHIndex.value - 1 + historyResult.value.length) % historyResult.value.length
      scrollToHighlightedHistoryItem()
    }
    // 延迟重置键盘导航状态，防止立即被 hover 覆盖
    setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  const highlightNext = () => {
    isKeyboardNavigating.value = true
    if (searchVal.value) {
      highlightedIndex.value = (highlightedIndex.value + 1) % searchResult.value.length
      scrollToHighlightedItem()
    } else {
      historyHIndex.value = (historyHIndex.value + 1) % historyResult.value.length
      scrollToHighlightedHistoryItem()
    }
    setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  const scrollToHighlightedItem = () => {
    nextTick(() => {
      if (!searchResultScrollbar.value || !searchResult.value.length) return

      const scrollWrapper = searchResultScrollbar.value.wrapRef
      if (!scrollWrapper) return

      const highlightedElements = scrollWrapper.querySelectorAll('.result .box')
      if (!highlightedElements[highlightedIndex.value]) return

      const highlightedElement = highlightedElements[highlightedIndex.value] as HTMLElement
      const itemHeight = highlightedElement.offsetHeight
      const scrollTop = scrollWrapper.scrollTop
      const containerHeight = scrollWrapper.clientHeight
      const itemTop = highlightedElement.offsetTop
      const itemBottom = itemTop + itemHeight

      if (itemTop < scrollTop) {
        searchResultScrollbar.value.setScrollTop(itemTop)
      } else if (itemBottom > scrollTop + containerHeight) {
        searchResultScrollbar.value.setScrollTop(itemBottom - containerHeight)
      }
    })
  }

  const scrollToHighlightedHistoryItem = () => {
    nextTick(() => {
      if (!searchResultScrollbar.value || !historyResult.value.length) return

      const scrollWrapper = searchResultScrollbar.value.wrapRef
      if (!scrollWrapper) return

      const historyItems = scrollWrapper.querySelectorAll('.history-result .box')
      if (!historyItems[historyHIndex.value]) return

      const highlightedElement = historyItems[historyHIndex.value] as HTMLElement
      const itemHeight = highlightedElement.offsetHeight
      const scrollTop = scrollWrapper.scrollTop
      const containerHeight = scrollWrapper.clientHeight
      const itemTop = highlightedElement.offsetTop
      const itemBottom = itemTop + itemHeight

      if (itemTop < scrollTop) {
        searchResultScrollbar.value.setScrollTop(itemTop)
      } else if (itemBottom > scrollTop + containerHeight) {
        searchResultScrollbar.value.setScrollTop(itemBottom - containerHeight)
      }
    })
  }

  const selectHighlighted = () => {
    if (searchVal.value && searchResult.value.length) {
      searchGoPage(searchResult.value[highlightedIndex.value])
    } else if (!searchVal.value && historyResult.value.length) {
      searchGoPage(historyResult.value[historyHIndex.value])
    }
  }

  const isHighlighted = (index: number) => {
    return highlightedIndex.value === index
  }

  const searchBlur = () => {
    highlightedIndex.value = 0
  }

  const searchGoPage = (item: AppRouteRecord) => {
    showSearchDialog.value = false
    addHistory(item)
    handleMenuJump(item)
    searchVal.value = ''
    searchResult.value = []
  }

  // 历史记录管理
  const updateHistory = () => {
    if (Array.isArray(historyResult.value)) {
      userStore.setSearchHistory(historyResult.value)
    }
  }

  const addHistory = (item: AppRouteRecord) => {
    const itemKey = item.path || String(item.meta.link || '')
    const hasItemIndex = historyResult.value.findIndex(
      (historyItem: AppRouteRecord) =>
        (historyItem.path || String(historyItem.meta.link || '')) === itemKey
    )

    if (hasItemIndex !== -1) {
      historyResult.value.splice(hasItemIndex, 1)
    } else if (historyResult.value.length >= historyMaxLength) {
      historyResult.value.pop()
    }

    const cleanedItem = { ...item }
    delete cleanedItem.children
    delete cleanedItem.meta.authList
    historyResult.value.unshift(cleanedItem)
    updateHistory()
  }

  const deleteHistory = (index: number) => {
    historyResult.value.splice(index, 1)
    updateHistory()
  }

  // 对话框控制
  const openSearchDialog = () => {
    showSearchDialog.value = true
    focusInput()
  }

  const closeSearchDialog = () => {
    searchVal.value = ''
    searchResult.value = []
    dataResult.value = []
    highlightedIndex.value = 0
    historyHIndex.value = 0
  }

  // 修改 hover 高亮逻辑，只有在非键盘导航时才生效
  const highlightOnHover = (index: number) => {
    if (!isKeyboardNavigating.value && searchVal.value) {
      highlightedIndex.value = index
    }
  }

  const highlightOnHoverHistory = (index: number) => {
    if (!isKeyboardNavigating.value && !searchVal.value) {
      historyHIndex.value = index
    }
  }
</script>
<style lang="scss" scoped>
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

    &:hover {
      color: var(--art-gray-900);
      background-color: var(--art-hover-color);
      border-color: var(--default-border);
    }

    &.is-highlighted {
      color: #fff;
      background-color: var(--el-color-primary);
      border-color: transparent;

      .selected-icon {
        color: rgb(255 255 255 / 85%);

        &:hover {
          color: #fff;
          background-color: rgb(255 255 255 / 16%);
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

    .search-item-sub {
      color: var(--art-gray-500);
    }

    .search-item-arrow {
      color: var(--art-gray-400);
      transition: color 0.14s ease;
    }

    &:hover {
      color: #fff;
      background-color: var(--el-color-primary);
      border-color: transparent;

      .search-type-badge {
        color: #fff;
        background-color: rgb(255 255 255 / 18%);
      }

      .search-item-sub,
      .search-item-arrow {
        color: rgb(255 255 255 / 85%);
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

    .search-result-item.is-highlighted,
    .search-data-item:hover {
      background-color: color-mix(in srgb, var(--el-color-primary) 90%, #fff);
    }
  }
</style>
