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
        :model-value="searchVal"
        :placeholder="$t('search.placeholder')"
        :aria-label="$t('search.placeholder')"
        container-role="combobox"
        aria-autocomplete="list"
        :aria-expanded="isListboxExpanded"
        :aria-controls="listboxId"
        :aria-activedescendant="activeOptionId"
        @update:model-value="search"
        ref="searchInput"
        :prefix-icon="Search"
        class="search-input h-11"
      >
        <template #suffix>
          <span v-if="commandMode" role="status" class="search-command-mode">
            {{ t('c5ShellUx.search.commandMode') }}
          </span>
          <div v-else class="search-enter-hint flex-cc" aria-hidden="true">
            <ArtSvgIcon icon="ri:arrow-left-line" />
          </div>
        </template>
      </ElInput>

      <div
        class="search-panel-body mt-3.5"
        :data-menus-status="sourceStatus.menus"
        :data-data-status="sourceStatus.data"
        :data-command-mode="commandMode"
      >
        <ElScrollbar v-show="flatItems.length > 0" max-height="360px" always>
          <div
            :id="listboxId"
            role="listbox"
            :aria-label="t('search.listboxLabel')"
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
                  :data-action="item.group === 'actions' ? item.action.id : undefined"
                  class="search-result-item mt-1.5 flex-cb"
                  :class="{
                    'is-highlighted': isHighlighted(item.globalIndex),
                    'search-data-item': item.group === 'data'
                  }"
                  @click="executeItem(item)"
                  @mouseenter="highlightOnHover(item.globalIndex)"
                >
                  <span class="flex min-w-0 items-center gap-2">
                    <span v-if="item.group === 'data'" class="search-type-badge shrink-0">
                      {{ item.data.typeName }}
                    </span>
                    <ArtSvgIcon
                      v-else-if="item.group !== 'history'"
                      :icon="
                        item.group === 'actions'
                          ? item.action.icon
                          : item.group === 'recent'
                            ? item.tab.icon || 'ri:history-line'
                            : item.route.meta?.icon || 'ri:menu-line'
                      "
                      class="search-item-icon shrink-0 text-[15px]"
                    />
                    <span class="truncate" :title="itemTitle(item)">
                      <template
                        v-for="(segment, i) in splitHighlightSegments(itemTitle(item), query)"
                        :key="i"
                      >
                        <mark v-if="segment.match" class="search-match-highlight">{{
                          segment.text
                        }}</mark>
                        <template v-else>{{ segment.text }}</template>
                      </template>
                    </span>
                    <span
                      v-if="item.group === 'data' && item.data.subtitle"
                      :title="item.data.subtitle"
                      class="search-item-sub truncate text-xs"
                    >
                      <template
                        v-for="(segment, i) in splitHighlightSegments(item.data.subtitle, query)"
                        :key="i"
                      >
                        <mark v-if="segment.match" class="search-match-highlight">{{
                          segment.text
                        }}</mark>
                        <template v-else>{{ segment.text }}</template>
                      </template>
                    </span>
                  </span>
                  <button
                    v-if="item.group === 'history'"
                    type="button"
                    class="selected-icon history-delete-btn shrink-0 select-none rounded-full flex-cc c-p"
                    :aria-label="t('search.deleteHistoryAria', { title: item.title })"
                    @click.stop="deleteHistory(item.historyIndex)"
                  >
                    <ArtSvgIcon icon="ri:close-large-fill" class="text-xs" aria-hidden="true" />
                  </button>
                  <ArtSvgIcon
                    v-else-if="item.group === 'data' || isHighlighted(item.globalIndex)"
                    icon="ri:arrow-left-line"
                    class="search-item-arrow shrink-0"
                  />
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
          data-source-status="error"
          class="search-failure"
        >
          <span>{{ t(source === 'menus' ? 'search.menusFailed' : 'search.dataFailed') }}</span>
          <ElButton data-gate-action="query" size="small" @click="retryAndFocus(source)">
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
          <span>{{ t('search.loading') }}</span>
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
          <p class="search-empty-text">{{ t('search.empty', { keyword: query }) }}</p>
        </div>
      </div>

      <template #footer>
        <div class="search-footer flex w-full flex-wrap items-center gap-y-2">
          <div class="flex-cc">
            <ArtSvgIcon icon="ri:arrow-left-line" class="keyboard" />
            <span class="mr-3.5 text-xs text-g-600">{{ $t('search.selectKeydown') }}</span>
          </div>
          <div class="flex-c">
            <kbd class="keyboard keyboard--esc flex-cc">Tab</kbd>
            <span class="mr-3.5 text-xs text-g-600">{{ t('c5ShellUx.search.groups') }}</span>
          </div>
          <div class="flex-c">
            <kbd class="keyboard flex-cc">&gt;</kbd>
            <span class="mr-3.5 text-xs text-g-600">{{ t('c5ShellUx.search.commands') }}</span>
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
  import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
  import { useRouter, type LocationQueryRaw } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import { ElButton, ElDialog, ElInput, ElScrollbar, type InputInstance } from 'element-plus'
  import { Search } from '@element-plus/icons-vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useUserStore } from '@/store/modules/user'
  import { useCommon } from '@/hooks/core/useCommon'
  import { switchAppLanguage } from '@/locales/switchLocale'
  import { LanguageEnum } from '@/enums/appEnum'
  import { mittBus } from '@/utils/sys'
  import { handleMenuJump } from '@/utils/navigation'
  import type { AppRouteRecord } from '@/types/router'
  import { useGlobalSearchActions } from './useGlobalSearchActions'
  import {
    useGlobalSearchState,
    splitHighlightSegments,
    type PaletteItem
  } from './useGlobalSearchState'

  defineOptions({ name: 'ArtGlobalSearch' })
  const { t, locale } = useI18n()
  const { homePath, refresh } = useCommon()
  const userStore = useUserStore()
  const router = useRouter()
  const matchActions = useGlobalSearchActions(homePath, () => {
    const nextLang = locale.value === LanguageEnum.ZH ? LanguageEnum.EN : LanguageEnum.ZH
    void switchAppLanguage(nextLang, { refresh })
  })
  const {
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
  } = useGlobalSearchState(matchActions)

  const HISTORY_MAX_LENGTH = 10
  const listboxId = 'art-global-search-listbox'
  const showSearchDialog = ref(false)
  const searchInput = ref<InputInstance>()

  function retryAndFocus(source: 'menus' | 'data') {
    searchInput.value?.focus()
    retrySource(source)
  }

  const isKeyboardNavigating = ref(false)
  let lastFocusedElement: HTMLElement | null = null
  let skipRestoreFocus = false
  let focusTimer: ReturnType<typeof setTimeout> | undefined
  let keyboardNavTimer: ReturnType<typeof setTimeout> | undefined

  const isListboxExpanded = computed(() => showSearchDialog.value && flatItems.value.length > 0)
  const activeOptionId = computed(() =>
    isListboxExpanded.value ? flatItems.value[activeIndex.value]?.id : undefined
  )
  const itemTitle = (item: PaletteItem) =>
    item.group === 'actions'
      ? item.action.title
      : item.group === 'data'
        ? item.data.title
        : item.title

  // 生命周期钩子
  onMounted(() => {
    mittBus.on('openSearchDialog', openSearchDialog)
    document.addEventListener('keydown', handleKeydown)
  })

  onUnmounted(() => {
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

    if (!showSearchDialog.value || event.isComposing) return
    if (event.key === 'Enter' && event.target instanceof Element && event.target.closest('button'))
      return

    if (event.key === 'Tab' && groupedSections.value.length > 1) {
      const sections = groupedSections.value
      const current = sections.findIndex(
        (section) => section.group === flatItems.value[activeIndex.value]?.group
      )
      const next = (current + (event.shiftKey ? -1 : 1) + sections.length) % sections.length
      event.preventDefault()
      highlight(sections[next].items[0].globalIndex)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const count = flatItems.value.length
      if (count) highlight((activeIndex.value + (event.key === 'ArrowUp' ? -1 : 1) + count) % count)
    } else if (event.key === 'Enter') {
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

  function highlight(index: number) {
    isKeyboardNavigating.value = true
    activeIndex.value = index
    scrollToActiveItem()
    clearTimeout(keyboardNavTimer)
    keyboardNavTimer = setTimeout(() => {
      isKeyboardNavigating.value = false
    }, 100)
  }

  const scrollToActiveItem = () => {
    const request = suggestSeq.value
    nextTick(() => {
      // 输入已变化时，旧的键盘导航不能滚动新结果。
      if (request !== suggestSeq.value || !showSearchDialog.value) return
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

  function executeItem(item: PaletteItem) {
    skipRestoreFocus = item.group !== 'actions' || !item.action.restoreFocusOnRun
    showSearchDialog.value = false
    clearTimeout(focusTimer)
    search('')
    if (item.group === 'actions') item.action.run()
    else if (item.group === 'data') void router.push(item.data.path)
    else if (item.group === 'recent') {
      void router.push({
        path: item.tab.path,
        query: item.tab.query as LocationQueryRaw | undefined
      })
    } else {
      addHistory(item.route)
      handleMenuJump(item.route)
    }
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
    clearTimeout(focusTimer)
    search('')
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
  .search-command-mode {
    font-size: 12px;
    color: var(--el-color-primary);
    white-space: nowrap;
  }

  .search-match-highlight {
    font-weight: 700;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    background-color: color-mix(in srgb, currentcolor 14%, transparent);
    border-radius: 2px;
  }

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
