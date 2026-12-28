<!-- 标签页 -->
<template>
  <div
    v-if="showWorkTab"
    class="worktab-bar box-border flex-cb w-full min-h-9 py-1 px-4 max-sm:px-3 select-none"
    :class="[
      tabStyle === 'tab-default' ? 'my-1' : '',
      tabStyle === 'tab-card' ? 'border-b border-[var(--default-border)] bg-box' : '',
      tabStyle === 'tab-google' ? '!pt-1 !pb-0 border-b border-[var(--default-border)] bg-box' : ''
    ]"
  >
    <div
      class="flex-1 min-w-0 overflow-hidden worktab-scroll-shell"
      :class="{
        'fade-left': canScrollLeft,
        'fade-right': canScrollRight
      }"
      ref="scrollRef"
    >
      <div
        v-if="list.length"
        role="tablist"
        :aria-label="t('worktab.ariaLabel')"
        :aria-owns="tabOwnerIds"
        class="sr-only"
      />
      <ul
        class="whitespace-nowrap !bg-transparent inline-flex items-center w-max"
        :class="[tabStyle === 'tab-google' ? 'pl-1' : '']"
        role="presentation"
        ref="tabsRef"
        :style="{
          transform: `translateX(${scrollState.translateX}px)`,
          transition: `${scrollState.transition}`
        }"
      >
        <li
          class="worktab-item inline-flex flex-cc h-7 mr-1.5 last:mr-0 text-[12.5px] leading-none c-p rounded-md group"
          :class="[
            item.path === activeTab ? 'activ-tab' : '',
            tabStyle === 'tab-google' ? 'google-tab relative !h-7 !leading-7 !border-none' : ''
          ]"
          :style="{
            padding: item.fixedTab ? '0 10px' : '0 3px 0 10px'
          }"
          v-for="(item, index) in list"
          :key="item.path"
          :ref="item.path"
          :id="`scroll-li-${index}`"
          role="presentation"
          @click="clickTab(item)"
          @contextmenu.prevent="(e: MouseEvent) => showMenu(e, item.path)"
        >
          <button
            type="button"
            role="tab"
            :id="`worktab-tab-${index}`"
            class="worktab-tab-trigger inline-flex items-center h-full bg-transparent border-0 p-0 text-inherit font-inherit cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--el-color-primary)]"
            :aria-selected="item.path === activeTab"
            :tabindex="item.path === activeTab || (activeTabIndex === -1 && index === 0) ? 0 : -1"
            @keydown="onTabKeydown($event, index, item)"
          >
            <ArtSvgIcon
              v-show="item.icon"
              :icon="item.icon"
              class="worktab-icon text-[14px] mr-1.5 shrink-0"
            />
            <span class="leading-none">{{ item.customTitle || formatMenuTitle(item.title) }}</span>
          </button>
          <button
            v-if="list.length > 1 && !item.fixedTab"
            type="button"
            class="worktab-close inline-flex flex-cc relative ml-0.5 size-6 bg-transparent border-0 p-0 rounded-full cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--el-color-primary)]"
            :aria-label="`${t('worktab.btn.closeCurrent')}: ${item.customTitle || formatMenuTitle(item.title)}`"
            :title="t('worktab.btn.closeCurrent')"
            @click.stop="closeWorktab('current', item.path)"
          >
            <span class="worktab-close__icon inline-flex flex-cc size-4.5 rounded-full">
              <ArtSvgIcon icon="ri:close-line" class="text-[12px]" />
            </span>
          </button>
          <div
            v-if="tabStyle === 'tab-google'"
            class="line absolute top-0 bottom-0 -left-[3px] w-px h-3.5 my-auto bg-[var(--default-border)] transition-opacity duration-150 pointer-events-none"
          />
        </li>
      </ul>
    </div>

    <div class="flex items-center gap-1 shrink-0 ml-2">
      <!-- 页签过多时提供显式左右滚动，避免只能滚轮且左侧页签被裁成半截 -->
      <button
        v-show="canScrollLeft"
        type="button"
        class="worktab-action-btn flex-cc relative size-7 p-0 text-center rounded-md c-p focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--el-color-primary)]"
        :title="t('worktab.btn.scrollLeft')"
        :aria-label="t('worktab.btn.scrollLeft')"
        @click="scrollTabs(-1)"
      >
        <ArtSvgIcon icon="ri:arrow-left-s-line" class="text-[15px]" />
      </button>
      <button
        v-show="canScrollRight"
        type="button"
        class="worktab-action-btn flex-cc relative size-7 p-0 text-center rounded-md c-p focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--el-color-primary)]"
        :title="t('worktab.btn.scrollRight')"
        :aria-label="t('worktab.btn.scrollRight')"
        @click="scrollTabs(1)"
      >
        <ArtSvgIcon icon="ri:arrow-right-s-line" class="text-[15px]" />
      </button>
      <button
        type="button"
        class="worktab-action-btn flex-cc relative size-7 p-0 text-center rounded-md c-p focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--el-color-primary)]"
        :style="{
          marginTop: tabStyle === 'tab-google' ? '-2px' : ''
        }"
        :title="t('topBar.actions.openWorktabMenu')"
        :aria-label="t('topBar.actions.openWorktabMenu')"
        @click="(e: MouseEvent) => showMenu(e, activeTab)"
      >
        <ArtSvgIcon icon="ri:arrow-down-wide-fill" class="text-[14px]" />
      </button>
    </div>

    <ArtMenuRight
      ref="menuRef"
      :menu-items="menuItems"
      :menu-width="140"
      :border-radius="8"
      @select="handleSelect"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref, watch, nextTick, onUnmounted } from 'vue'
  import { LocationQueryRaw, useRoute, useRouter } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import { storeToRefs } from 'pinia'
  import { useResizeObserver } from '@vueuse/core'

  import { useWorktabStore } from '@/store/modules/worktab'
  import { useUserStore } from '@/store/modules/user'
  import { formatMenuTitle } from '@/utils/router'
  import { useSettingStore } from '@/store/modules/setting'
  import { MenuItemType } from '../../others/art-menu-right/index.vue'
  import { useCommon } from '@/hooks/core/useCommon'
  import { WorkTab } from '@/types'

  defineOptions({ name: 'ArtWorkTab' })

  interface ScrollState {
    translateX: number
    transition: string
  }

  interface TouchState {
    startX: number
    currentX: number
  }

  type TabCloseType = 'current' | 'left' | 'right' | 'other' | 'all'

  const { t } = useI18n()
  const store = useWorktabStore()
  const userStore = useUserStore()
  const route = useRoute()
  const router = useRouter()
  const { currentRoute } = router
  const settingStore = useSettingStore()
  const { tabStyle, showWorkTab } = storeToRefs(settingStore)

  const scrollRef = ref<HTMLElement | null>(null)
  const tabsRef = ref<HTMLElement | null>(null)
  const menuRef = ref()
  const scrollViewportWidth = ref(0)
  const tabsContentWidth = ref(0)

  const syncScrollMetrics = () => {
    scrollViewportWidth.value = scrollRef.value?.offsetWidth ?? 0
    tabsContentWidth.value = tabsRef.value?.offsetWidth ?? 0
  }

  const scrollState = ref<ScrollState>({
    translateX: 0,
    transition: ''
  })

  const touchState = ref<TouchState>({
    startX: 0,
    currentX: 0
  })

  const clickedPath = ref('')

  const list = computed(() => store.opened)
  const activeTab = computed(() => currentRoute.value.path)
  const activeTabIndex = computed(() => list.value.findIndex((tab) => tab.path === activeTab.value))
  const tabOwnerIds = computed(() => list.value.map((_, index) => `worktab-tab-${index}`).join(' '))

  const useContextMenu = () => {
    const getClickedTabInfo = () => {
      const clickedIndex = list.value.findIndex((tab) => tab.path === clickedPath.value)
      const currentTab = list.value[clickedIndex]

      return {
        clickedIndex,
        currentTab,
        isLastTab: clickedIndex === list.value.length - 1,
        isOneTab: list.value.length === 1,
        isCurrentTab: clickedPath.value === activeTab.value
      }
    }

    const checkTabsFixedStatus = (clickedIndex: number) => {
      const leftTabs = list.value.slice(0, clickedIndex)
      const rightTabs = list.value.slice(clickedIndex + 1)
      const otherTabs = list.value.filter((_, index) => index !== clickedIndex)

      return {
        areAllLeftTabsFixed: leftTabs.length > 0 && leftTabs.every((tab) => tab.fixedTab),
        areAllRightTabsFixed: rightTabs.length > 0 && rightTabs.every((tab) => tab.fixedTab),
        areAllOtherTabsFixed: otherTabs.length > 0 && otherTabs.every((tab) => tab.fixedTab),
        areAllTabsFixed: list.value.every((tab) => tab.fixedTab)
      }
    }

    const menuItems = computed(() => {
      const { clickedIndex, currentTab, isLastTab, isOneTab, isCurrentTab } = getClickedTabInfo()
      const fixedStatus = checkTabsFixedStatus(clickedIndex)

      return [
        {
          key: 'refresh',
          label: t('worktab.btn.refresh'),
          icon: 'ri:refresh-line',
          disabled: !isCurrentTab
        },
        {
          key: 'fixed',
          label: currentTab?.fixedTab ? t('worktab.btn.unfixed') : t('worktab.btn.fixed'),
          icon: 'ri:pushpin-2-line',
          disabled: false,
          showLine: true
        },
        {
          key: 'left',
          label: t('worktab.btn.closeLeft'),
          icon: 'ri:arrow-left-s-line',
          disabled: clickedIndex === 0 || fixedStatus.areAllLeftTabsFixed
        },
        {
          key: 'right',
          label: t('worktab.btn.closeRight'),
          icon: 'ri:arrow-right-s-line',
          disabled: isLastTab || fixedStatus.areAllRightTabsFixed
        },
        {
          key: 'other',
          label: t('worktab.btn.closeOther'),
          icon: 'ri:close-fill',
          disabled: isOneTab || fixedStatus.areAllOtherTabsFixed
        },
        {
          key: 'all',
          label: t('worktab.btn.closeAll'),
          icon: 'ri:close-circle-line',
          disabled: isOneTab || fixedStatus.areAllTabsFixed
        }
      ]
    })

    return { menuItems }
  }

  // 滚动逻辑
  const useScrolling = () => {
    const setTransition = () => {
      scrollState.value.transition = 'transform 0.5s cubic-bezier(0.15, 0, 0.15, 1)'
      setTimeout(() => {
        scrollState.value.transition = ''
      }, 250)
    }

    const getScrollBounds = () => {
      if (!scrollRef.value || !tabsRef.value) return null
      const scrollWidth = scrollRef.value.offsetWidth || scrollViewportWidth.value
      const ulWidth = tabsRef.value.offsetWidth || tabsContentWidth.value
      const xMin = Math.min(0, scrollWidth - ulWidth)
      return { scrollWidth, ulWidth, xMin }
    }

    /**
     * 将 translateX 钳到合法区间，并避免左侧页签半截露出
     * @param rawTx 目标 translateX（<= 0）
     * @param snapMode 'nearest' 就近对齐整签；'forward' 仅向左推进，绝不把右侧激活签挤出视口
     * @param maxLeftEdge 可选左缘上限（激活签 offsetLeft），防止推进过头裁切激活签左缘
     */
    const clampAndSnapLeft = (
      rawTx: number,
      snapMode: 'nearest' | 'forward' = 'nearest',
      maxLeftEdge?: number
    ): number => {
      const bounds = getScrollBounds()
      if (!bounds || !tabsRef.value) return 0
      const { xMin } = bounds
      if (xMin >= 0) return 0

      let tx = Math.min(0, Math.max(rawTx, xMin))
      const leftEdge = -tx
      const children = Array.from(tabsRef.value.children) as HTMLElement[]
      for (let i = 0; i < children.length; i++) {
        const start = children[i].offsetLeft
        const end = start + children[i].offsetWidth
        const nextStart = children[i + 1]?.offsetLeft ?? end
        // 视口左缘落在页签内部或两签间距内 → 对齐整签起点，避免半截页签或孤立关闭钮探头
        if (leftEdge > start + 1 && leftEdge < nextStart - 1) {
          const snapTo =
            snapMode === 'forward'
              ? nextStart
              : leftEdge - start < end - leftEdge
                ? start
                : nextStart
          if (maxLeftEdge !== undefined && snapTo > maxLeftEdge) {
            break
          }
          const candidate = Math.min(0, Math.max(-snapTo, xMin))
          if (snapMode === 'forward' && candidate > tx) {
            break
          }
          tx = candidate
          break
        }
      }
      return tx
    }

    const getCurrentTabElement = (): HTMLElement | null => {
      return document.getElementById(`scroll-li-${activeTabIndex.value}`)
    }

    const calculateScrollPosition = () => {
      if (!scrollRef.value || !tabsRef.value) return

      const scrollWidth = scrollRef.value.offsetWidth
      const ulWidth = tabsRef.value.offsetWidth
      const curTabEl = getCurrentTabElement()

      if (!curTabEl) return

      const { offsetLeft, clientWidth } = curTabEl
      const curTabRight = offsetLeft + clientWidth
      const targetLeft = scrollWidth - curTabRight

      return {
        scrollWidth,
        ulWidth,
        offsetLeft,
        clientWidth,
        curTabRight,
        targetLeft
      }
    }

    const ensureActiveTabVisible = () => {
      const positions = calculateScrollPosition()
      if (!positions) return

      const { scrollWidth, ulWidth, offsetLeft, curTabRight } = positions
      const xMin = Math.min(0, scrollWidth - ulWidth)
      if (xMin >= 0) {
        scrollState.value.translateX = 0
        return
      }

      const currentTx = Math.min(0, Math.max(scrollState.value.translateX, xMin))
      const visibleLeft = -currentTx
      const visibleRight = visibleLeft + scrollWidth

      if (curTabRight > visibleRight) {
        const needsRightBuffer = curTabRight < ulWidth - 2
        const rawTx = Math.max(scrollWidth - curTabRight - (needsRightBuffer ? 8 : 0), xMin)
        let nextTx = clampAndSnapLeft(rawTx, 'forward', offsetLeft)
        // 硬不变量：激活页签右缘绝不得被裁切在 < > v 按钮之后
        if (-nextTx + scrollWidth < curTabRight) {
          nextTx = Math.max(scrollWidth - curTabRight, xMin)
        }
        scrollState.value.translateX = nextTx
        return
      }

      if (offsetLeft < visibleLeft) {
        scrollState.value.translateX = Math.min(0, Math.max(-offsetLeft, xMin))
        return
      }

      // 激活页签已在视口内时，仅当对齐不把激活签挤出视口才纠正左侧半截裁切
      const snapped = clampAndSnapLeft(currentTx, 'nearest', offsetLeft)
      if (-snapped <= offsetLeft && -snapped + scrollWidth >= curTabRight) {
        scrollState.value.translateX = snapped
      } else {
        scrollState.value.translateX = currentTx
      }
    }

    const autoPositionTab = () => {
      requestAnimationFrame(() => {
        syncScrollMetrics()
        ensureActiveTabVisible()
      })
    }

    const adjustPositionAfterClose = () => {
      requestAnimationFrame(() => {
        syncScrollMetrics()
        ensureActiveTabVisible()
      })
    }

    /** 按方向滚动到相邻页签，并保证左缘对齐整签 */
    const scrollTabs = (direction: -1 | 1) => {
      if (!scrollRef.value || !tabsRef.value) return
      const bounds = getScrollBounds()
      if (!bounds || bounds.xMin >= 0) return

      const leftEdge = -scrollState.value.translateX
      const children = Array.from(tabsRef.value.children) as HTMLElement[]
      let targetOffset = leftEdge

      if (direction > 0) {
        // 向右：把当前视口内下一签推到左缘，确保可滚至最右端
        const next = children.find((li) => li.offsetLeft > leftEdge + 2)
        targetOffset = next ? next.offsetLeft : -bounds.xMin
      } else {
        // 向左：对齐到当前左缘之前的一签
        for (let i = children.length - 1; i >= 0; i--) {
          if (children[i].offsetLeft < leftEdge - 2) {
            targetOffset = children[i].offsetLeft
            break
          }
        }
      }

      setTransition()
      scrollState.value.translateX = clampAndSnapLeft(
        -targetOffset,
        direction > 0 ? 'forward' : 'nearest'
      )
    }

    return {
      setTransition,
      autoPositionTab,
      ensureActiveTabVisible,
      adjustPositionAfterClose,
      clampAndSnapLeft,
      getScrollBounds,
      scrollTabs
    }
  }

  // 事件处理逻辑
  const useEventHandlers = () => {
    const { setTransition, adjustPositionAfterClose, clampAndSnapLeft } = useScrolling()

    const handleWheelScroll = (event: WheelEvent) => {
      if (!scrollRef.value || !tabsRef.value) return

      event.preventDefault()

      if (tabsRef.value.offsetWidth <= scrollRef.value.offsetWidth) return

      const xMax = 0
      const xMin = scrollRef.value.offsetWidth - tabsRef.value.offsetWidth
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY

      scrollState.value.translateX = Math.min(
        Math.max(scrollState.value.translateX - delta, xMin),
        xMax
      )
    }

    const handleTouchStart = (event: TouchEvent) => {
      touchState.value.startX = event.touches[0].clientX
    }

    const handleTouchMove = (event: TouchEvent) => {
      if (!scrollRef.value || !tabsRef.value) return

      touchState.value.currentX = event.touches[0].clientX
      const deltaX = touchState.value.currentX - touchState.value.startX
      const xMin = scrollRef.value.offsetWidth - tabsRef.value.offsetWidth

      scrollState.value.translateX = Math.min(
        Math.max(scrollState.value.translateX + deltaX, xMin),
        0
      )
      touchState.value.startX = touchState.value.currentX
    }

    const handleTouchEnd = () => {
      setTransition()
      scrollState.value.translateX = clampAndSnapLeft(scrollState.value.translateX)
    }

    const setupEventListeners = () => {
      if (tabsRef.value) {
        tabsRef.value.addEventListener('wheel', handleWheelScroll, { passive: false })
        tabsRef.value.addEventListener('touchstart', handleTouchStart, { passive: true })
        tabsRef.value.addEventListener('touchmove', handleTouchMove, { passive: true })
        tabsRef.value.addEventListener('touchend', handleTouchEnd, { passive: true })
      }
    }

    const cleanupEventListeners = () => {
      if (tabsRef.value) {
        tabsRef.value.removeEventListener('wheel', handleWheelScroll)
        tabsRef.value.removeEventListener('touchstart', handleTouchStart)
        tabsRef.value.removeEventListener('touchmove', handleTouchMove)
        tabsRef.value.removeEventListener('touchend', handleTouchEnd)
      }
    }

    return {
      setupEventListeners,
      cleanupEventListeners,
      adjustPositionAfterClose
    }
  }

  // 标签页操作逻辑
  const useTabOperations = (adjustPositionAfterClose: () => void) => {
    const clickTab = (item: WorkTab) => {
      router.push({
        path: item.path,
        query: item.query as LocationQueryRaw
      })
    }

    const focusTabAt = (index: number) => {
      const tabEls = tabsRef.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      tabEls?.[index]?.focus()
    }

    const onTabKeydown = (e: KeyboardEvent, index: number, item: WorkTab) => {
      const count = list.value.length
      if (!count) return
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        focusTabAt((index + 1) % count)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        focusTabAt((index - 1 + count) % count)
      } else if (e.key === 'Home') {
        e.preventDefault()
        focusTabAt(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        focusTabAt(count - 1)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        clickTab(item)
      }
    }

    const closeWorktab = (type: TabCloseType, tabPath: string) => {
      const path = typeof tabPath === 'string' ? tabPath : route.path

      const closeActions = {
        current: () => store.removeTab(path),
        left: () => store.removeLeft(path),
        right: () => store.removeRight(path),
        other: () => store.removeOthers(path),
        all: () => store.removeAll()
      }

      closeActions[type]?.()

      setTimeout(() => {
        adjustPositionAfterClose()
      }, 100)
    }

    const showMenu = (e: MouseEvent, path?: string) => {
      clickedPath.value = path || ''
      menuRef.value?.show(e)
      e.preventDefault()
      e.stopPropagation()
    }

    const handleSelect = (item: MenuItemType) => {
      const { key } = item

      if (key === 'refresh') {
        useCommon().refresh()
        return
      }

      if (key === 'fixed') {
        useWorktabStore().toggleFixedTab(clickedPath.value)
        return
      }

      const activeIndex = list.value.findIndex((tab) => tab.path === activeTab.value)
      const clickedIndex = list.value.findIndex((tab) => tab.path === clickedPath.value)

      const navigationRules = {
        left: activeIndex < clickedIndex,
        right: activeIndex > clickedIndex,
        other: true
      } as const

      const shouldNavigate = navigationRules[key as keyof typeof navigationRules]

      if (shouldNavigate) {
        router.push(clickedPath.value)
      }

      closeWorktab(key as TabCloseType, clickedPath.value)
    }

    return {
      clickTab,
      onTabKeydown,
      closeWorktab,
      showMenu,
      handleSelect
    }
  }

  const { menuItems } = useContextMenu()
  const { setTransition, autoPositionTab, ensureActiveTabVisible, scrollTabs, getScrollBounds } =
    useScrolling()
  const { setupEventListeners, cleanupEventListeners, adjustPositionAfterClose } =
    useEventHandlers()
  const { clickTab, onTabKeydown, closeWorktab, showMenu, handleSelect } =
    useTabOperations(adjustPositionAfterClose)

  const canScrollLeft = computed(() => scrollState.value.translateX < -1)
  const canScrollRight = computed(() => {
    // 读取响应式尺寸，确保新增/关闭页签或窗口缩放后立即同步右侧渐隐与滚动按钮状态
    void scrollViewportWidth.value
    void tabsContentWidth.value
    const bounds = getScrollBounds()
    if (!bounds || bounds.xMin >= 0) return false
    return scrollState.value.translateX > bounds.xMin + 1
  })

  useResizeObserver(scrollRef, () => {
    syncScrollMetrics()
    ensureActiveTabVisible()
  })

  useResizeObserver(tabsRef, () => {
    syncScrollMetrics()
    ensureActiveTabVisible()
  })

  onMounted(() => {
    setupEventListeners()
    syncScrollMetrics()
    autoPositionTab()
  })

  onUnmounted(() => {
    cleanupEventListeners()
  })

  watch(
    () => list.value.length,
    () => {
      nextTick(() => {
        syncScrollMetrics()
        autoPositionTab()
      })
    }
  )

  watch(
    () => currentRoute.value,
    () => {
      setTransition()
      nextTick(() => {
        syncScrollMetrics()
        autoPositionTab()
      })
    }
  )

  watch(
    () => userStore.language,
    () => {
      scrollState.value.translateX = 0
      nextTick(() => {
        autoPositionTab()
      })
    }
  )
</script>

<style lang="scss" scoped>
  .worktab-item {
    box-sizing: border-box;
    font-weight: 400;
    color: var(--art-gray-600);
    background: color-mix(in srgb, var(--default-box-color) 60%, transparent);
    border: 1px solid transparent;
    border-radius: var(--art-radius-sm, 6px);
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease;

    .worktab-icon {
      color: var(--art-gray-500);
      transition: color 0.15s ease;
    }

    .worktab-close {
      color: var(--art-gray-500);

      &__icon {
        transition:
          background-color 0.15s ease,
          color 0.15s ease;
      }

      &:hover .worktab-close__icon {
        color: var(--art-gray-900);
        background: var(--art-hover-color);
      }
    }

    &:not(.activ-tab, .google-tab):hover {
      color: var(--art-gray-900);
      background: var(--default-box-color);
      border-color: var(--default-border);

      .worktab-icon {
        color: var(--art-gray-700);
      }
    }

    &.activ-tab:not(.google-tab) {
      font-weight: 500;
      color: var(--theme-color);
      background: var(--default-box-color);
      border-color: color-mix(in srgb, var(--el-color-primary) 24%, var(--default-border));
      box-shadow: 0 1px 2px rgb(15 23 42 / 5%);

      .worktab-icon {
        color: var(--theme-color);
      }
    }
  }

  .dark .worktab-item {
    color: var(--art-gray-600);
    background: transparent;

    &:not(.activ-tab, .google-tab):hover {
      color: var(--art-gray-900);
      background: var(--art-hover-color);
      border-color: var(--default-border);

      .worktab-icon {
        color: var(--art-gray-800);
      }
    }

    &.activ-tab:not(.google-tab) {
      color: var(--art-dark-theme-text, var(--theme-color));
      background: var(--default-box-color);
      border-color: color-mix(in srgb, var(--el-color-primary) 34%, rgb(255 255 255 / 12%));
      box-shadow: 0 1px 2px rgb(0 0 0 / 28%);

      .worktab-icon {
        color: var(--art-dark-theme-text, var(--theme-color));
      }
    }
  }

  .worktab-action-btn {
    box-sizing: border-box;
    color: var(--art-gray-600);
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: var(--art-radius-sm, 6px);
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      color 0.15s ease;

    &:hover {
      color: var(--art-gray-900);
      background: var(--art-hover-color);
      border-color: var(--el-border-color-hover);
    }
  }

  .google-tab {
    background: transparent;
    border-radius: 6px 6px 0 0;
  }

  .google-tab.activ-tab {
    font-weight: 500;
    color: var(--theme-color) !important;
    background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent) !important;
    border-bottom: 0 !important;
    border-bottom-right-radius: 0 !important;
    border-bottom-left-radius: 0 !important;
  }

  .google-tab.activ-tab::before,
  .google-tab.activ-tab::after {
    position: absolute;
    bottom: 0;
    width: 20px;
    height: 20px;
    content: '';
    border-radius: 50%;
    box-shadow: 0 0 0 30px color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  }

  .google-tab.activ-tab::before {
    left: -20px;
    clip-path: inset(50% -10px 0 50%);
  }

  .google-tab.activ-tab::after {
    right: -20px;
    clip-path: inset(50% 50% 0 -10px);
  }

  .dark .google-tab.activ-tab {
    color: var(--art-dark-theme-text, var(--art-gray-800)) !important;
    background-color: var(--art-hover-color) !important;
  }

  .dark .google-tab.activ-tab::before,
  .dark .google-tab.activ-tab::after {
    box-shadow: 0 0 0 30px var(--art-hover-color);
  }

  .google-tab:not(.activ-tab):hover {
    box-sizing: border-box;
    color: var(--art-gray-800) !important;
    background-color: var(--art-hover-color) !important;
    border-bottom: 1px solid var(--default-box-color) !important;
    border-radius: 6px 6px 0 0 !important;
  }

  .dark .google-tab:not(.activ-tab):hover {
    background-color: var(--art-hover-color) !important;
  }

  .google-tab:hover .line,
  .google-tab.activ-tab .line,
  .google-tab:first-child .line {
    opacity: 0;
  }

  .google-tab:hover + .google-tab .line,
  .google-tab.activ-tab + .google-tab .line {
    opacity: 0;
  }

  .google-tab::before,
  .google-tab::after {
    position: absolute;
    bottom: 0;
    width: 20px;
    height: 20px;
    content: '';
    border-radius: 50%;
    box-shadow: 0 0 0 30px transparent;
  }

  .google-tab::before {
    left: -20px;
    clip-path: inset(50% -10px 0 50%);
  }

  .google-tab::after {
    right: -20px;
    clip-path: inset(50% 50% 0 -10px);
  }

  .worktab-scroll-shell.fade-left:not(.fade-right) {
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0,
      rgb(0 0 0 / 35%) 16px,
      #000 36px,
      #000 100%
    );
    mask-image: linear-gradient(
      to right,
      transparent 0,
      rgb(0 0 0 / 35%) 16px,
      #000 36px,
      #000 100%
    );
  }

  .worktab-scroll-shell.fade-right:not(.fade-left) {
    -webkit-mask-image: linear-gradient(
      to right,
      #000 0,
      #000 calc(100% - 44px),
      rgb(0 0 0 / 35%) calc(100% - 18px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to right,
      #000 0,
      #000 calc(100% - 44px),
      rgb(0 0 0 / 35%) calc(100% - 18px),
      transparent 100%
    );
  }

  .worktab-scroll-shell.fade-left.fade-right {
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0,
      rgb(0 0 0 / 35%) 16px,
      #000 36px,
      #000 calc(100% - 44px),
      rgb(0 0 0 / 35%) calc(100% - 18px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to right,
      transparent 0,
      rgb(0 0 0 / 35%) 16px,
      #000 36px,
      #000 calc(100% - 44px),
      rgb(0 0 0 / 35%) calc(100% - 18px),
      transparent 100%
    );
  }
</style>
