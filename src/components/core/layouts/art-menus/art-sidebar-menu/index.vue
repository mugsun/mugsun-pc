<!-- 左侧菜单 或 双列菜单 -->
<template>
  <nav
    class="layout-sidebar"
    :aria-label="$t('topBar.actions.mainNav')"
    v-if="showLeftMenu || isDualMenu"
    :class="{ 'no-border': menuList.length === 0 }"
  >
    <!-- 双列菜单（左侧） -->
    <div
      v-if="isDualMenu"
      class="dual-menu-left"
      :class="{ 'dual-menu-left--dark': getMenuTheme.theme === MenuThemeEnum.DARK }"
      :style="{ width: dualMenuShowText ? '84px' : '64px', background: getMenuTheme.background }"
    >
      <div class="dual-menu-header" @click="navigateToHome">
        <ArtLogo class="logo" :size="32" :on-dark="getMenuTheme.theme === MenuThemeEnum.DARK" />
      </div>

      <ElScrollbar style="height: calc(100% - 112px)">
        <ul>
          <li
            v-for="menu in firstLevelMenus"
            :key="menu.path"
            @click="handleMenuJump(menu, true)"
            @mouseenter="updateDualLabelTruncation($event, menu.path)"
          >
            <ElTooltip
              class="box-item"
              effect="dark"
              :content="$t(menu.meta.title)"
              placement="right"
              :offset="15"
              :hide-after="0"
              :disabled="dualMenuShowText && !truncatedDualMenus[menu.path]"
            >
              <div
                :class="{
                  'is-show-text': dualMenuShowText,
                  'is-active': menu.meta.isFirstLevel
                    ? menu.path === route.path
                    : menu.path === firstLevelMenuPath
                }"
                :style="{
                  height: dualMenuShowText ? 'auto' : '46px'
                }"
              >
                <ArtSvgIcon
                  class="menu-icon text-g-600 dark:text-g-700"
                  :icon="
                    resolveMenuIcon(
                      menu.meta.icon,
                      menu.meta.isFirstLevel
                        ? menu.path === route.path
                        : menu.path === firstLevelMenuPath
                    )
                  "
                  :style="{
                    marginBottom: dualMenuShowText ? '4px' : '0'
                  }"
                />
                <span v-if="dualMenuShowText" class="dual-menu-label text-g-700">
                  {{ $t(menu.meta.title) }}
                </span>
                <div v-if="menu.meta.showBadge" class="art-badge art-badge-dual" />
              </div>
            </ElTooltip>
          </li>
        </ul>
      </ElScrollbar>

      <ElTooltip
        effect="dark"
        :content="dualMenuToggleTooltip"
        placement="right"
        :offset="12"
        :hide-after="0"
      >
        <ArtIconButton
          class="switch-btn size-10"
          icon="ri:arrow-left-right-fill"
          :aria-label="dualMenuToggleTooltip"
          @click="toggleDualMenuMode"
        />
      </ElTooltip>
    </div>

    <!-- 左侧菜单 || 双列菜单（右侧） -->
    <div
      v-show="menuList.length > 0"
      class="menu-left"
      :class="`menu-left-${getMenuTheme.theme} menu-left-${!menuOpen ? 'close' : 'open'}`"
      :style="{
        background: getMenuTheme.background,
        width: isDualMenuCollapsed ? MENU_CLOSE_WIDTH : undefined
      }"
    >
      <!-- Logo、系统名称 -->
      <div
        class="header"
        @click="navigateToHome"
        :style="{
          background: getMenuTheme.background
        }"
      >
        <ArtLogo
          v-if="!isDualMenu"
          class="logo"
          :size="32"
          :wordmark="menuOpen"
          :word-size="18"
          :word-color="getMenuTheme.systemNameColor"
          :on-dark="getMenuTheme.theme === MenuThemeEnum.DARK"
        />

        <ArtLogo
          v-else
          class="logo"
          :mark="false"
          :wordmark="menuOpen"
          :word-size="18"
          :word-color="getMenuTheme.systemNameColor"
        />
      </div>
      <ElScrollbar ref="menuScrollbarRef" :style="scrollbarStyle">
        <ElMenu
          :class="'el-menu-' + getMenuTheme.theme"
          :collapse="!menuOpen"
          :default-active="routerPath"
          :text-color="getMenuTheme.textColor"
          :unique-opened="uniqueOpened"
          :background-color="getMenuTheme.background"
          :default-openeds="defaultOpenedMenus"
          :popper-class="`menu-left-popper menu-left-${getMenuTheme.theme}-popper`"
          :show-timeout="50"
          :hide-timeout="50"
        >
          <SidebarSubmenu
            :list="menuList"
            :isMobile="isMobileMode"
            :theme="getMenuTheme"
            @close="handleMenuClose"
          />
        </ElMenu>
      </ElScrollbar>

      <!-- 双列菜单右侧折叠按钮 -->
      <div class="dual-menu-collapse-btn" v-if="isDualMenu" @click="toggleMenuVisibility">
        <ArtSvgIcon
          class="text-g-500/70"
          :icon="menuOpen ? 'ri:arrow-left-wide-fill' : 'ri:arrow-right-wide-fill'"
        />
      </div>

      <div
        class="menu-model"
        @click="toggleMenuVisibility"
        :style="{
          opacity: !menuOpen ? 0 : 1,
          transform: showMobileModal ? 'scale(1)' : 'scale(0)'
        }"
      />
    </div>
  </nav>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { useSettingStore } from '@/store/modules/setting'
  import { MenuThemeEnum, MenuTypeEnum, MenuWidth } from '@/enums/appEnum'
  import { useMenuStore } from '@/store/modules/menu'
  import { useTopMenuStore } from '@/store/modules/topMenu'
  import { filterMenusByScheme } from '@/utils/topMenuFilter'
  import { isIframe } from '@/utils/navigation'
  import { handleMenuJump } from '@/utils/navigation'
  import { resolveMenuIcon } from '@/utils/icon'
  import SidebarSubmenu from './widget/SidebarSubmenu.vue'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useWindowSize, useTimeoutFn } from '@vueuse/core'

  defineOptions({ name: 'ArtSidebarMenu' })

  const MOBILE_BREAKPOINT = 800
  const ANIMATION_DELAY = 350
  const MENU_CLOSE_WIDTH = MenuWidth.CLOSE

  const route = useRoute()
  const router = useRouter()
  const { locale } = useI18n()
  const settingStore = useSettingStore()

  const { getMenuOpenWidth, menuType, uniqueOpened, dualMenuShowText, menuOpen, getMenuTheme } =
    storeToRefs(settingStore)

  const truncatedDualMenus = ref<Record<string, boolean>>({})

  const dualMenuToggleTooltip = computed(() => {
    if (locale.value === 'en') {
      return dualMenuShowText.value ? 'Hide rail labels' : 'Show rail labels'
    }
    return dualMenuShowText.value ? '隐藏文字标签' : '显示文字标签'
  })

  const updateDualLabelTruncation = (e: MouseEvent, path: string): void => {
    if (!dualMenuShowText.value) return
    const labelEl = (e.currentTarget as HTMLElement | null)?.querySelector(
      '.dual-menu-label'
    ) as HTMLElement | null
    if (!labelEl) return
    truncatedDualMenus.value[path] =
      labelEl.scrollHeight > labelEl.clientHeight + 1 ||
      labelEl.scrollWidth > labelEl.clientWidth + 1
  }

  watch([dualMenuShowText, locale], () => {
    truncatedDualMenus.value = {}
  })

  const defaultOpenedMenus = ref<string[]>([])
  const isMobileMode = ref(false)
  const showMobileModal = ref(false)

  const { width } = useWindowSize()

  const menuopenwidth = computed(() => getMenuOpenWidth.value)
  const menuclosewidth = computed(() => MENU_CLOSE_WIDTH)

  const isTopLeftMenu = computed(() => menuType.value === MenuTypeEnum.TOP_LEFT)
  const showLeftMenu = computed(
    () => menuType.value === MenuTypeEnum.LEFT || menuType.value === MenuTypeEnum.TOP_LEFT
  )
  const isDualMenu = computed(() => menuType.value === MenuTypeEnum.DUAL_MENU)
  const isDualMenuCollapsed = computed(() => isDualMenu.value && !menuOpen.value)

  const isMobileScreen = computed(() => width.value < MOBILE_BREAKPOINT)

  const firstLevelMenuPath = computed(() => route.matched[0]?.path)
  const routerPath = computed(() => String(route.meta.activePath || route.path))

  const schemeMenus = () => {
    const menuStore = useMenuStore()
    const current = useTopMenuStore().active
    if (!current) return menuStore.menuList
    return filterMenusByScheme(menuStore.menuList, current.menuIds)
  }

  const firstLevelMenus = computed(() => {
    return schemeMenus().filter((menu) => !menu.meta.isHide)
  })

  const menuList = computed(() => {
    const allMenus = schemeMenus()

    if (!isTopLeftMenu.value && !isDualMenu.value) {
      return allMenus
    }

    if (isIframe(route.path)) {
      return findIframeMenuList(route.path, allMenus)
    }

    if (route.meta.isFirstLevel) {
      return []
    }

    const currentTopPath = `/${route.path.split('/')[1]}`
    const currentMenu = allMenus.find((menu) => menu.path === currentTopPath)
    return currentMenu?.children ?? []
  })

  // 双列菜单收起时的滚动条样式
  const scrollbarStyle = computed(() => {
    if (isDualMenuCollapsed.value) {
      return {
        position: 'absolute',
        top: '60px',
        right: 0,
        left: 0,
        height: 'calc(100% - 10px)',
        transform: 'translateY(-50px)',
        transition: 'transform 0.3s ease'
      }
    }

    return {
      transform: 'translateY(0)',
      height: 'calc(100% - 48px)',
      transition: 'transform 0.3s ease'
    }
  })

  /**
   * 延迟隐藏移动端模态框（使用 VueUse 的 useTimeoutFn）
   */
  const { start: delayHideMobileModal } = useTimeoutFn(
    () => {
      showMobileModal.value = false
    },
    ANIMATION_DELAY,
    { immediate: false }
  )

  /**
   * 查找 iframe 对应的二级菜单列表
   */
  const findIframeMenuList = (
    currentPath: string,
    menuList: import('@/types/router').AppRouteRecord[]
  ) => {
    // 递归查找包含当前路径的菜单项
    const hasPath = (items: typeof menuList): boolean => {
      for (const item of items) {
        if (item.path === currentPath) {
          return true
        }
        if (item.children && hasPath(item.children)) {
          return true
        }
      }
      return false
    }

    // 遍历一级菜单查找匹配的子菜单
    for (const menu of menuList) {
      if (menu.children && hasPath(menu.children)) {
        return menu.children
      }
    }
    return []
  }

  const { homePath } = useCommon()

  /**
   * 导航到首页
   */
  const navigateToHome = (): void => {
    router.push(homePath.value)
  }

  /**
   * 切换菜单显示/隐藏
   */
  const toggleMenuVisibility = (): void => {
    settingStore.setMenuOpen(!menuOpen.value)

    if (isMobileScreen.value) {
      if (!menuOpen.value) {
        showMobileModal.value = true
      } else {
        delayHideMobileModal()
      }
    }
  }

  /**
   * 处理菜单关闭（来自子组件）
   */
  const handleMenuClose = (): void => {
    if (isMobileScreen.value) {
      settingStore.setMenuOpen(false)
      delayHideMobileModal()
    }
  }

  /**
   * 切换双列菜单模式
   */
  const toggleDualMenuMode = (): void => {
    settingStore.setDualMenuShowText(!dualMenuShowText.value)
  }

  const menuScrollbarRef = ref<import('element-plus').ScrollbarInstance>()

  watch(
    routerPath,
    () => {
      nextTick(() => {
        const activeEl = menuScrollbarRef.value?.wrapRef?.querySelector(
          '.el-menu-item.is-active'
        ) as HTMLElement | null
        activeEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    },
    { immediate: true }
  )

  /**
   * 监听窗口尺寸变化，自动处理移动端菜单
   */
  watch(width, (newWidth) => {
    if (newWidth < MOBILE_BREAKPOINT) {
      settingStore.setMenuOpen(false)
      if (!menuOpen.value) {
        showMobileModal.value = false
      }
    } else {
      showMobileModal.value = false
    }
  })

  /**
   * 监听菜单开关状态变化
   */
  watch(menuOpen, (isMenuOpen: boolean) => {
    if (!isMobileScreen.value) {
      showMobileModal.value = false
    } else if (isMenuOpen) {
      showMobileModal.value = true
    } else {
      delayHideMobileModal()
    }
  })
</script>

<style lang="scss" scoped>
  @use './style';

  .layout-sidebar {
    .dual-menu-left {
      z-index: 1;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      height: 100%;
      border-right: 1px solid var(--default-border) !important;

      .dual-menu-header {
        box-sizing: border-box;
        display: flex;
        flex-shrink: 0;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 48px;
        cursor: pointer;
        border-bottom: 1px solid var(--default-border);

        .logo {
          margin: 0;
        }
      }

      ul li > div {
        box-sizing: border-box;
        padding: 4px;
        margin: 6px;

        &.is-show-text {
          height: auto !important;
          min-height: 58px;
          padding: 7px 4px;
        }

        .dual-menu-label {
          display: -webkit-box;
          width: 100%;
          padding: 0 2px;
          overflow: hidden;
          text-overflow: ellipsis;
          -webkit-line-clamp: 2;
          line-clamp: 2;
          font-size: 11px;
          line-height: 1.25;
          overflow-wrap: break-word;
          -webkit-box-orient: vertical;
        }
      }

      .switch-btn {
        bottom: 12px;
      }

      &.dual-menu-left--dark {
        border-right-color: rgb(255 255 255 / 8%) !important;

        .dual-menu-header {
          border-bottom-color: rgb(255 255 255 / 8%);
        }

        ul li > div {
          .art-svg-icon,
          .dual-menu-label {
            color: #cbd5e1;
          }

          &:not(.is-active):hover {
            background: rgb(255 255 255 / 6%);
          }

          &.is-active {
            background: rgb(255 255 255 / 10%);

            .art-svg-icon,
            .dual-menu-label {
              color: #93c5fd !important;
            }
          }
        }
      }
    }
  }
</style>

<style lang="scss">
  @use './theme';

  .layout-sidebar {
    // 展开的宽度
    .el-menu:not(.el-menu--collapse) {
      width: v-bind(menuopenwidth);
    }

    // 折叠后宽度
    .el-menu--collapse {
      width: v-bind(menuclosewidth);
    }
  }
</style>
