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
        @wheel="handleWheelScroll"
        @touchstart.passive="handleTouchStart"
        @touchmove.passive="handleTouchMove"
        @touchend.passive="handleTouchEnd"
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
          :data-path="item.path"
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
            :aria-label="item.customTitle || formatMenuTitle(item.title)"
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
            @click.stop="
              closeWorktab('current', item.path, { restoreKeyboardFocus: $event.detail === 0 })
            "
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
  import { computed, nextTick, ref } from 'vue'
  import { useRouter } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import { storeToRefs } from 'pinia'
  import { useWorktabStore } from '@/store/modules/worktab'
  import { formatMenuTitle } from '@/utils/router'
  import { useSettingStore } from '@/store/modules/setting'
  import ArtMenuRight, { type MenuItemType } from '../../others/art-menu-right/index.vue'
  import type { WorkTab } from '@/types'
  import { useWorktabScroll } from './useWorktabScroll'
  import { useWorktabCloseGuard } from './useWorktabCloseGuard'

  defineOptions({ name: 'ArtWorkTab' })

  const { t } = useI18n()
  const store = useWorktabStore()
  const { currentRoute } = useRouter()
  const { tabStyle, showWorkTab } = storeToRefs(useSettingStore())
  const menuRef = ref<InstanceType<typeof ArtMenuRight>>()
  const clickedPath = ref('')

  const list = computed(() => store.opened)
  const activeTab = computed(() => currentRoute.value.path)
  const activeTabIndex = computed(() => list.value.findIndex((tab) => tab.path === activeTab.value))
  const tabOwnerIds = computed(() => list.value.map((_, index) => `worktab-tab-${index}`).join(' '))

  const scroll = useWorktabScroll(list, activeTabIndex)
  const {
    scrollRef,
    tabsRef,
    scrollState,
    canScrollLeft,
    canScrollRight,
    focusTabAt,
    ensureActiveTabVisible,
    scrollTabs,
    handleWheelScroll,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd
  } = scroll
  const { closeWorktab, candidates, isClosingTransaction } = useWorktabCloseGuard(
    activeTab,
    showWorkTab,
    scroll
  )

  const menuItems = computed(() => {
    const path = clickedPath.value
    const current = list.value.find((tab) => tab.path === path)
    const closing = isClosingTransaction.value
    return [
      {
        key: 'refresh',
        label: t('worktab.btn.refresh'),
        icon: 'ri:refresh-line',
        disabled: closing || path !== activeTab.value
      },
      {
        key: 'fixed',
        label: current?.fixedTab ? t('worktab.btn.unfixed') : t('worktab.btn.fixed'),
        icon: current?.fixedTab ? 'ri:unpin-line' : 'ri:pushpin-2-line',
        disabled: closing || !current,
        showLine: true
      },
      {
        key: 'left',
        label: t('worktab.btn.closeLeft'),
        icon: 'ri:arrow-left-s-line',
        disabled: closing || !candidates('left', path).length
      },
      {
        key: 'right',
        label: t('worktab.btn.closeRight'),
        icon: 'ri:arrow-right-s-line',
        disabled: closing || !candidates('right', path).length
      },
      {
        key: 'other',
        label: t('worktab.btn.closeOther'),
        icon: 'ri:close-line',
        disabled: closing || !candidates('other', path).length
      },
      {
        key: 'all',
        label: t('worktab.btn.closeAll'),
        icon: 'ri:close-large-fill',
        disabled: closing || !candidates('all', path).length
      }
    ]
  })

  async function clickTab(item: WorkTab) {
    if (isClosingTransaction.value || !(await store.navigateTab(item))) return
    await nextTick()
    ensureActiveTabVisible()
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

  function showMenu(e: MouseEvent, path: string) {
    clickedPath.value = path
    menuRef.value?.show(e)
    e.preventDefault()
    e.stopPropagation()
  }

  async function handleSelect({ key }: MenuItemType) {
    if (isClosingTransaction.value) return
    const path = clickedPath.value
    if (key === 'refresh') await store.refreshTab(path)
    else if (key === 'fixed') store.toggleFixedTab(path)
    else if (key === 'left' || key === 'right' || key === 'other' || key === 'all') {
      await closeWorktab(key, path)
    }
  }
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
