<!-- 顶部栏 -->
<template>
  <div
    class="w-full bg-[var(--default-bg-color)]"
    :class="[
      tabStyle === 'tab-card' || tabStyle === 'tab-google' ? 'mb-2.5 max-sm:mb-2 !bg-box' : ''
    ]"
  >
    <div
      class="relative box-border flex-cb h-12 px-3 bg-box border-b border-[var(--default-border)] select-none"
    >
      <div class="flex-c flex-1 min-w-0 h-full gap-1">
        <!-- 系统信息  -->
        <div class="flex-c c-p mr-2 shrink-0" @click="toHome" v-if="isTopMenu">
          <ArtLogo
            class="pl-0.5"
            :size="28"
            wordmark
            :word-size="16"
            :word-color="getBrandTextColor"
            :on-dark="isDark"
          />
        </div>

        <ArtLogo
          class="!hidden pl-1 overflow-hidden align-[-0.15em] fill-current"
          @click="toHome"
        />

        <!-- 菜单按钮 -->
        <ArtIconButton
          v-if="isLeftMenu && shouldShowMenuButton"
          icon="ri:menu-2-fill"
          :aria-label="$t('topBar.actions.toggleMenu')"
          :title="$t('topBar.actions.toggleMenu')"
          :aria-expanded="menuOpen"
          @click="visibleMenu"
        />

        <!-- 刷新按钮 -->
        <ArtIconButton
          v-if="shouldShowRefreshButton"
          icon="ri:refresh-line"
          class="refresh-btn max-sm:!hidden"
          :aria-label="$t('common.refresh')"
          :title="$t('common.refresh')"
          @click="reload"
        />

        <!-- 快速入口 -->
        <ArtFastEnter v-if="shouldShowFastEnter && width >= headerBarFastEnterMinWidth">
          <ArtIconButton
            icon="ri:function-line"
            :aria-label="$t('pages.dashboard.console.shortcuts')"
            :title="$t('pages.dashboard.console.shortcuts')"
          />
        </ArtFastEnter>

        <!-- 面包屑 -->
        <ArtBreadcrumb
          v-if="(shouldShowBreadcrumb && isLeftMenu) || (shouldShowBreadcrumb && isDualMenu)"
          class="ml-1"
        />

        <!-- 顶部菜单方案：有方案时才出现，用来切换侧栏 -->
        <div v-if="topSchemes.length" class="top-schemes">
          <button
            v-for="item in topSchemes"
            :key="item.id"
            type="button"
            class="top-scheme"
            :class="{ 'is-active': topActiveId === item.id }"
            :title="item.name"
            @click="chooseScheme(item)"
          >
            <ArtSvgIcon v-if="item.icon" :icon="item.icon" class="top-scheme__icon" />
            <span class="top-scheme__label">{{ item.name }}</span>
          </button>
        </div>

        <!-- 顶部菜单 -->
        <ArtHorizontalMenu v-if="isTopMenu" :list="displayMenuList" />

        <!-- 混合菜单-顶部 -->
        <ArtMixedMenu v-if="isTopLeftMenu" class="mr-2" :list="displayMenuList" />
      </div>

      <div class="flex-c shrink-0 gap-0.5">
        <!-- 常驻租户标识（只读） -->
        <ArtTenantBadge class="max-lg:!hidden mr-1.5" />

        <!-- 搜索 -->
        <div
          v-if="shouldShowGlobalSearch"
          role="button"
          tabindex="0"
          class="header-search-trigger max-md:!hidden"
          @click="openSearchDialog"
          @keydown.enter.prevent="openSearchDialog"
          @keydown.space.prevent="openSearchDialog"
        >
          <div class="flex-c gap-1.5 min-w-0">
            <ArtSvgIcon icon="ri:search-line" class="text-[14px] text-g-500 shrink-0" />
            <span class="text-xs font-normal text-g-500 whitespace-nowrap">{{
              $t('topBar.search.title')
            }}</span>
          </div>
          <kbd class="header-search-kbd">
            <ArtSvgIcon v-if="isMac" icon="ri:command-fill" class="text-[11px]" />
            <span v-else>Ctrl</span>
            <span>K</span>
          </kbd>
        </div>

        <!-- AI 助手入口插槽（由 modules/ai 通过 Teleport 无耦合挂载，保持权限与焦点语义） -->
        <span id="art-header-ai-slot" class="contents" />

        <!-- 在线帮助按钮（替代右缘悬浮钮，彻底消除宽表/分页遮挡） -->
        <ArtIconButton
          v-if="shouldShowHelp"
          icon="ri:question-line"
          class="help-btn"
          :title="$t('components.helpDrawer.title')"
          :aria-label="$t('components.helpDrawer.title')"
          @click="openHelp"
        />

        <!-- 全屏按钮 -->
        <ArtIconButton
          v-if="shouldShowFullscreen"
          :icon="isFullscreen ? 'ri:fullscreen-exit-line' : 'ri:fullscreen-fill'"
          :class="!isFullscreen ? 'full-screen-btn' : 'exit-full-screen-btn'"
          class="max-md:!hidden"
          :aria-label="
            isFullscreen
              ? $t('topBar.actions.exitFullscreen')
              : $t('topBar.actions.enterFullscreen')
          "
          :title="
            isFullscreen
              ? $t('topBar.actions.exitFullscreen')
              : $t('topBar.actions.enterFullscreen')
          "
          @click="toggleFullScreen"
        />

        <!-- 国际化按钮 -->
        <ElDropdown
          @command="changeLanguage"
          popper-class="langDropDownStyle"
          v-if="shouldShowLanguage"
        >
          <ArtIconButton
            icon="ri:translate-2"
            class="language-btn"
            :aria-label="$t('topBar.actions.switchLanguage')"
            :title="$t('topBar.actions.switchLanguage')"
          />
          <template #dropdown>
            <ElDropdownMenu>
              <div v-for="item in languageOptions" :key="item.value" class="lang-btn-item">
                <ElDropdownItem
                  :command="item.value"
                  :class="{ 'is-selected': locale === item.value }"
                >
                  <span class="menu-txt">{{ item.label }}</span>
                  <ArtSvgIcon icon="ri:check-fill" v-if="locale === item.value" />
                </ElDropdownItem>
              </div>
            </ElDropdownMenu>
          </template>
        </ElDropdown>

        <!-- 站内信通知铃铛（未读角标 + 下拉） -->
        <ArtMessageBell v-if="shouldShowNotification" />

        <!-- 聊天按钮 -->
        <ArtIconButton
          v-if="shouldShowChat"
          icon="ri:message-3-line"
          class="chat-button relative"
          :aria-label="$t('menus.template.chat')"
          :title="$t('menus.template.chat')"
          @click="openChat"
        >
          <span
            class="breathing-dot absolute top-1.5 right-1.5 size-1.5 !bg-success rounded-full"
            aria-hidden="true"
          ></span>
        </ArtIconButton>

        <!-- 设置按钮 -->
        <div v-if="shouldShowSettings" class="flex-cc">
          <ElPopover
            :visible="guideVisible"
            placement="bottom-end"
            :width="200"
            :offset="10"
            popper-class="setting-guide-popper"
          >
            <template #reference>
              <div class="flex-cc">
                <ArtIconButton
                  icon="ri:settings-line"
                  class="setting-btn"
                  :aria-label="$t('config.component.settingsPanel')"
                  :title="$t('config.component.settingsPanel')"
                  @click="openSetting"
                />
              </div>
            </template>
            <template #default>
              <!-- 整句一个 key + 具名插槽，避免模板里拼接文案和写死中文顿号 -->
              <i18n-t keypath="topBar.guide.text" tag="p" scope="global">
                <template #theme>
                  <span :style="{ color: systemThemeColor }">{{ $t('topBar.guide.theme') }}</span>
                </template>
                <template #menu>
                  <span :style="{ color: systemThemeColor }">{{ $t('topBar.guide.menu') }}</span>
                </template>
              </i18n-t>
              <!-- 受控 visible 时点空白不关；提供显式关闭，避免气泡常驻挡视线 -->
              <div class="mt-2 flex justify-end">
                <ElButton link type="primary" size="small" @click="dismissSettingGuide">
                  {{ $t('topBar.guide.gotIt') }}
                </ElButton>
              </div>
            </template>
          </ElPopover>
        </div>

        <!-- 主题切换按钮 -->
        <ArtIconButton
          v-if="shouldShowThemeToggle"
          data-testid="theme-toggle"
          :aria-label="$t('topBar.actions.switchTheme')"
          :title="$t('topBar.actions.switchTheme')"
          @click="toggleTheme"
          :icon="isDark ? 'ri:sun-fill' : 'ri:moon-line'"
        />

        <!-- 图标区与用户头像之间的轻分割线 -->
        <span class="h-4 w-px bg-[var(--default-border)] mx-1" aria-hidden="true" />

        <!-- 用户头像、菜单 -->
        <ArtUserMenu />
      </div>
    </div>

    <!-- 标签页 -->
    <ArtWorkTab />
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { useRouter } from 'vue-router'
  import { useFullscreen, useMediaQuery, useWindowSize } from '@vueuse/core'
  import { LanguageEnum, MenuTypeEnum, SystemThemeEnum } from '@/enums/appEnum'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useMenuStore } from '@/store/modules/menu'
  import { useTopMenuStore } from '@/store/modules/topMenu'
  import { filterMenusByScheme } from '@/utils/topMenuFilter'
  import { languageOptions } from '@/locales'
  import { switchAppLanguage } from '@/locales/switchLocale'
  import { mittBus } from '@/utils/sys'
  import { themeAnimation } from '@/utils/ui/animation'
  import { useTheme } from '@/hooks/core/useTheme'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useHeaderBar } from '@/hooks/core/useHeaderBar'
  import ArtUserMenu from './widget/ArtUserMenu.vue'
  import ArtMessageBell from './widget/ArtMessageBell.vue'
  import ArtTenantBadge from './widget/ArtTenantBadge.vue'

  defineOptions({ name: 'ArtHeaderBar' })

  // 仅 macOS/iOS 显示 ⌘，Windows 与 Linux 均显示 Ctrl
  const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent)

  const router = useRouter()
  const { locale } = useI18n()
  const { width } = useWindowSize()

  const settingStore = useSettingStore()
  const userStore = useUserStore()
  const menuStore = useMenuStore()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  const toggleTheme = (event: MouseEvent) => {
    if (!reducedMotion.value) return themeAnimation(event)
    // 跳过视图过渡，保留相同的主题切换和持久化逻辑。
    const { LIGHT, DARK } = SystemThemeEnum
    useTheme().switchThemeStyles(settingStore.systemThemeType === LIGHT ? DARK : LIGHT)
  }

  // 顶部栏功能配置
  const {
    shouldShowMenuButton,
    shouldShowRefreshButton,
    shouldShowFastEnter,
    shouldShowBreadcrumb,
    shouldShowGlobalSearch,
    shouldShowFullscreen,
    shouldShowNotification,
    shouldShowChat,
    shouldShowLanguage,
    shouldShowHelp,
    shouldShowSettings,
    shouldShowThemeToggle,
    fastEnterMinWidth: headerBarFastEnterMinWidth
  } = useHeaderBar()

  const {
    menuOpen,
    systemThemeColor,
    showSettingGuide,
    menuType,
    isDark,
    tabStyle,
    getBrandTextColor
  } = storeToRefs(settingStore)

  const { menuList } = storeToRefs(menuStore)
  const topMenuStore = useTopMenuStore()
  const { schemes: topSchemes, activeId: topActiveId } = storeToRefs(topMenuStore)
  const displayMenuList = computed(() => {
    const current = topMenuStore.active
    if (!current) return menuList.value
    return filterMenusByScheme(menuList.value, current.menuIds)
  })

  const chooseScheme = (item: { id: string; path?: string }) => {
    topMenuStore.select(item.id)
    if (item.path) {
      router.push(item.path)
    }
  }

  // 菜单类型判断
  const isLeftMenu = computed(() => menuType.value === MenuTypeEnum.LEFT)
  const isDualMenu = computed(() => menuType.value === MenuTypeEnum.DUAL_MENU)
  const isTopMenu = computed(() => menuType.value === MenuTypeEnum.TOP)
  const isTopLeftMenu = computed(() => menuType.value === MenuTypeEnum.TOP_LEFT)

  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()

  /**
   * 引导气泡：窄屏不弹（顶栏图标挤在一起，气泡必然压住）；
   * 宽屏右对齐设置图标、与顶栏留 10px，不再压住通知/设置；无人理会 8 秒后自动收起并记住。
   */
  const GUIDE_AUTO_HIDE_MS = 8000
  // 强制改密期间不弹顶栏新手引导（避免挡改密）
  const guideVisible = computed(
    () => showSettingGuide.value && width.value > 640 && !userStore.getUserInfo?.needChangePassword
  )
  let guideTimer: ReturnType<typeof setTimeout> | undefined
  watch(
    guideVisible,
    (v) => {
      clearTimeout(guideTimer)
      if (v) guideTimer = setTimeout(() => settingStore.hideSettingGuide(), GUIDE_AUTO_HIDE_MS)
    },
    { immediate: true }
  )

  onMounted(() => {
    document.addEventListener('pointerdown', dismissGuideOnInteraction, true)
    topMenuStore.load()
    mittBus.emit('headerAiSlotChange')
  })

  onBeforeUnmount(() => {
    clearTimeout(guideTimer)
    document.removeEventListener('pointerdown', dismissGuideOnInteraction, true)
    mittBus.emit('headerAiSlotChange')
  })

  /**
   * 用户一开始操作页面就收起引导气泡。
   * 气泡是受控 visible，点空白不会自动关，常驻时会盖住下方页面的查询等按钮。
   */
  const dismissGuideOnInteraction = (e: PointerEvent): void => {
    if (!showSettingGuide.value) return
    if ((e.target as HTMLElement | null)?.closest('.el-popover')) return
    settingStore.hideSettingGuide()
  }

  /**
   * 切换全屏状态
   */
  const toggleFullScreen = (): void => {
    toggleFullscreen()
  }

  /**
   * 切换菜单显示/隐藏状态
   */
  const visibleMenu = (): void => {
    settingStore.setMenuOpen(!menuOpen.value)
  }

  const { homePath } = useCommon()
  const { refresh } = useCommon()

  /**
   * 跳转到首页
   */
  const toHome = (): void => {
    router.push(homePath.value)
  }

  /**
   * 刷新页面
   * @param {number} time - 延迟时间，默认为0毫秒
   */
  const reload = (time: number = 0): void => {
    setTimeout(() => {
      refresh()
    }, time)
  }

  /**
   * 切换系统语言
   * @param {LanguageEnum} lang - 目标语言类型
   */
  const changeLanguage = async (lang: LanguageEnum): Promise<void> => {
    await switchAppLanguage(lang, { refresh })
  }

  /**
   * 打开设置面板
   */
  const openSetting = (): void => {
    mittBus.emit('openSetting')

    // 隐藏设置引导提示
    if (showSettingGuide.value) {
      settingStore.hideSettingGuide()
    }
  }

  /** 仅关闭引导气泡（不打开设置面板），并持久化到 localStorage */
  const dismissSettingGuide = (): void => {
    settingStore.hideSettingGuide()
  }

  /**
   * 打开全局搜索对话框
   */
  const openSearchDialog = (): void => {
    mittBus.emit('openSearchDialog')
  }

  /**
   * 打开聊天窗口
   */
  const openChat = (): void => {
    mittBus.emit('openChat')
  }

  /**
   * 打开在线帮助抽屉
   */
  const openHelp = (): void => {
    mittBus.emit('openHelp')
  }
</script>

<style lang="scss" scoped>
  .header-search-trigger {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    width: auto;
    min-width: 112px;
    height: 32px;
    padding: 0 8px;
    margin-right: 2px;
    cursor: pointer;
    background: var(--art-surface-subtle);
    border: 1px solid var(--el-border-color);
    border-radius: var(--art-radius-sm, 6px);
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease,
      box-shadow 0.15s ease;

    &:hover {
      background: var(--default-box-color);
      border-color: var(--el-border-color-hover);
      box-shadow: 0 1px 2px rgb(15 23 42 / 5%);
    }

    &:focus-visible {
      outline: none;
      border-color: var(--el-color-primary);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 14%, transparent);
    }
  }

  .header-search-kbd {
    display: inline-flex;
    flex-shrink: 0;
    gap: 2px;
    align-items: center;
    height: 20px;
    padding: 0 5px;
    font-family: var(--art-font-mono, ui-monospace, 'SFMono-Regular', monospace);
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
    color: var(--el-text-color-secondary);
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 4px;
  }

  .dark .header-search-trigger {
    background: var(--art-control-bg, rgb(255 255 255 / 4.5%));
    border-color: var(--el-border-color);

    &:hover {
      background: var(--art-hover-color);
      border-color: var(--el-border-color-hover);
      box-shadow: none;
    }
  }

  .dark .header-search-kbd {
    background: var(--default-box-color);
    border-color: var(--default-border);
  }

  .top-schemes {
    display: flex;
    flex: 0 0 auto;
    gap: 4px;
    align-items: center;
    min-width: 0;
    max-width: 45%;
    margin-right: 8px;
    margin-left: 8px;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .top-schemes::-webkit-scrollbar {
    display: none;
  }

  .top-scheme {
    display: inline-flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
    max-width: 220px;
    height: 28px;
    padding: 0 10px;
    font-size: 13px;
    line-height: 28px;
    color: var(--el-text-color-regular);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 6px;
  }

  @media (width <= 768px) {
    .top-schemes {
      flex: 0 1 auto;
      max-width: 100%;
    }

    .top-scheme {
      flex-shrink: 1;
      min-width: 0;
      max-width: 100%;
    }
  }

  .top-scheme__icon {
    flex-shrink: 0;
    font-size: 14px;
  }

  .top-scheme__label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .top-scheme.is-active {
    color: var(--theme-color, var(--el-color-primary));
    background: var(--el-color-primary-light-9);
  }

  /* Custom animations */
  @keyframes rotate180 {
    0% {
      transform: rotate(0);
    }

    100% {
      transform: rotate(180deg);
    }
  }

  @keyframes shake {
    0% {
      transform: rotate(0);
    }

    25% {
      transform: rotate(-5deg);
    }

    50% {
      transform: rotate(5deg);
    }

    75% {
      transform: rotate(-5deg);
    }

    100% {
      transform: rotate(0);
    }
  }

  @keyframes expand {
    0% {
      transform: scale(1);
    }

    50% {
      transform: scale(1.1);
    }

    100% {
      transform: scale(1);
    }
  }

  @keyframes shrink {
    0% {
      transform: scale(1);
    }

    50% {
      transform: scale(0.9);
    }

    100% {
      transform: scale(1);
    }
  }

  @keyframes moveUp {
    0% {
      transform: translateY(0);
    }

    50% {
      transform: translateY(-3px);
    }

    100% {
      transform: translateY(0);
    }
  }

  @keyframes breathing {
    0% {
      opacity: 0.4;
      transform: scale(0.9);
    }

    50% {
      opacity: 1;
      transform: scale(1.1);
    }

    100% {
      opacity: 0.4;
      transform: scale(0.9);
    }
  }

  /* Hover animation classes */
  .refresh-btn:hover :deep(.art-svg-icon) {
    animation: rotate180 0.5s;
  }

  .language-btn:hover :deep(.art-svg-icon) {
    animation: moveUp 0.4s;
  }

  .setting-btn:hover :deep(.art-svg-icon) {
    animation: rotate180 0.5s;
  }

  .full-screen-btn:hover :deep(.art-svg-icon) {
    animation: expand 0.6s forwards;
  }

  .exit-full-screen-btn:hover :deep(.art-svg-icon) {
    animation: shrink 0.6s forwards;
  }

  .chat-button:hover :deep(.art-svg-icon) {
    animation: shake 0.5s ease-in-out;
  }

  /* Breathing animation for chat dot */
  .breathing-dot {
    animation: breathing 1.5s ease-in-out infinite;
  }

  @media (prefers-reduced-motion: reduce) {
    .header-search-trigger,
    .breathing-dot,
    :deep(.art-svg-icon) {
      transition: none !important;
      animation: none !important;
    }
  }

  /* iPad breakpoint adjustments */
  @media screen and (width <= 768px) {
    .logo2 {
      display: block !important;
    }
  }

  @media screen and (width <= 640px) {
    .btn-box {
      width: 40px;
    }
  }
</style>

<style lang="scss">
  /* 引导气泡是受控常驻的，若吃掉指针事件会盖住下方页面的查询等按钮：整体穿透，只留「知道了」可点 */
  .setting-guide-popper {
    pointer-events: none;

    .el-button {
      pointer-events: auto;
    }
  }
</style>
