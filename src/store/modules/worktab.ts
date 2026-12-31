/**
 * 工作标签页状态管理模块
 *
 * 提供多标签页功能的完整状态管理
 *
 * ## 主要功能
 *
 * - 标签页打开和关闭
 * - 标签页固定和取消固定
 * - 批量关闭（左侧、右侧、其他、全部）
 * - 标签页缓存管理（KeepAlive）
 * - 标签页标题自定义
 * - 标签页路由验证
 * - 动态路由参数处理
 *
 * ## 使用场景
 *
 * - 多标签页导航
 * - 页面缓存控制
 * - 标签页右键菜单
 * - 固定常用页面
 * - 批量关闭标签
 *
 * ## 核心特性
 *
 * - 智能标签页复用（同路由名称复用）
 * - 固定标签页保护（不可关闭）
 * - KeepAlive 缓存排除管理
 * - 路由有效性验证
 * - 首页自动保留
 *
 * ## 持久化
 * - 使用 localStorage 存储
 * - 存储键：sys-v{version}-worktab
 * - 刷新页面保持标签状态
 *
 * @module store/modules/worktab
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { router } from '@/router'
import { LocationQueryRaw, Router } from 'vue-router'
import { WorkTab } from '@/types'
import { useCommon } from '@/hooks/core/useCommon'
import { hasGlobalDirtyForm } from '@/hooks/core/useFormDirtyGuard'
import { ElMessageBox } from 'element-plus'
import { $t } from '@/locales'
import { formatMenuTitle } from '@/utils/router'

interface WorktabState {
  current: Partial<WorkTab>
  opened: WorkTab[]
  keepAliveExclude: string[]
}

/**
 * 工作台标签页管理 Store
 */
export const useWorktabStore = defineStore(
  'worktabStore',
  () => {
    const current = ref<Partial<WorkTab>>({})
    const opened = ref<WorkTab[]>([])
    const keepAliveExclude = ref<string[]>([])

    const hasOpenedTabs = computed(() => opened.value.length > 0)
    const hasMultipleTabs = computed(() => opened.value.length > 1)
    const currentTabIndex = computed(() =>
      current.value.path ? opened.value.findIndex((tab) => tab.path === current.value.path) : -1
    )

    /**
     * 查找标签页索引
     */
    const findTabIndex = (path: string): number => {
      return opened.value.findIndex((tab) => tab.path === path)
    }

    /**
     * 获取标签页
     */
    const getTab = (path: string): WorkTab | undefined => {
      return opened.value.find((tab) => tab.path === path)
    }

    /**
     * 检查标签页是否可关闭
     */
    const isTabClosable = (tab: WorkTab): boolean => {
      return !tab.fixedTab
    }

    // beforeEach 也会调用 openTab。页签导航期间暂存目标，避免后续守卫取消时提前改动缓存。
    let pendingNavigation: { path: string; tab?: WorkTab } | undefined
    let operation: symbol | undefined

    // 同一毫秒内的快速切换也保持访问顺序，兼容持久化恢复的页签。
    const visit = (tab: WorkTab) => {
      tab.lastVisitedAt = opened.value.reduce(
        (latest, item) => Math.max(latest, (item.lastVisitedAt || 0) + 1),
        Date.now()
      )
      current.value = tab
    }

    const openTab = (tab: WorkTab): void => {
      if (pendingNavigation?.path === tab.path) {
        pendingNavigation.tab = tab
        return
      }
      if (!tab.path) {
        console.warn('尝试打开无效的标签页')
        return
      }

      if (tab.name) {
        removeKeepAliveExclude(tab.name)
      }

      // 先根据路由名称查找（应对动态路由参数导致的多开问题），找不到再根据路径查找
      let existingIndex = -1
      if (tab.name) {
        existingIndex = opened.value.findIndex((t) => t.name === tab.name)
      }
      if (existingIndex === -1) {
        existingIndex = findTabIndex(tab.path)
      }

      if (existingIndex === -1) {
        const insertIndex = tab.fixedTab ? findFixedTabInsertIndex() : opened.value.length
        const newTab = { ...tab }

        if (tab.fixedTab) {
          opened.value.splice(insertIndex, 0, newTab)
        } else {
          opened.value.push(newTab)
        }

        visit(newTab)
      } else {
        // 动态路由参数或查询变更时复用同一标签
        const existingTab = opened.value[existingIndex]

        opened.value[existingIndex] = {
          ...existingTab,
          path: tab.path,
          params: tab.params,
          query: tab.query,
          title: tab.title || existingTab.title,
          fixedTab: tab.fixedTab ?? existingTab.fixedTab,
          keepAlive: tab.keepAlive ?? existingTab.keepAlive,
          name: tab.name || existingTab.name,
          icon: tab.icon || existingTab.icon
        }

        visit(opened.value[existingIndex])
      }
    }

    /**
     * 查找固定标签页的插入位置
     */
    const findFixedTabInsertIndex = (): number => {
      let insertIndex = 0
      for (let i = 0; i < opened.value.length; i++) {
        if (opened.value[i].fixedTab) {
          insertIndex = i + 1
        } else {
          break
        }
      }
      return insertIndex
    }

    const confirmDiscard = async (tabs: WorkTab[]): Promise<boolean> => {
      if (!hasGlobalDirtyForm()) return true
      // 全局守卫只提供脏态，列出本次受影响的页面，避免误称某个页面一定有编辑。
      const pages = tabs.map((tab) => tab.customTitle || formatMenuTitle(tab.title) || tab.path)
      try {
        await ElMessageBox.confirm(
          $t('worktab.discardPages', { pages: pages.join(', ') }),
          $t('common.dirtyGuard.title'),
          {
            type: 'warning',
            closeOnClickModal: false,
            confirmButtonText: $t('common.dirtyGuard.discard'),
            cancelButtonText: $t('common.dirtyGuard.keepEditing')
          }
        )
        return true
      } catch {
        return false
      }
    }

    const transact = async (
      target: Partial<WorkTab>,
      closing: WorkTab[] = [],
      refresh = false
    ): Promise<boolean> => {
      if (operation || !target.path) return false
      const id = Symbol()
      operation = id
      const from = router.currentRoute.value
      const path = target.path
      const active = getTab(from.path)
      const leaving = path !== from.path
      // 当前布局刷新会重建整个 RouterView，包含后台 KeepAlive 缓存。
      const affected = refresh ? opened.value.filter((tab) => tab.keepAlive) : [...closing]
      if (active && (leaving || refresh) && !affected.includes(active)) affected.push(active)
      try {
        if (affected.length && !(await confirmDiscard(affected))) return false
        if (operation !== id || router.currentRoute.value !== from) return false
        if (refresh) {
          if (leaving) return false
          useCommon().refresh()
          return true
        }
        let activatedByGuard = false
        if (leaving) {
          const location = { path, query: target.query }
          const destination = router.resolve(location).fullPath
          const pending: { path: string; tab?: WorkTab } = { path }
          pendingNavigation = pending
          const failure = await router.push(location)
          if (failure || operation !== id || router.currentRoute.value.fullPath !== destination) {
            return false
          }
          pendingNavigation = undefined
          if (pending.tab) {
            openTab(pending.tab)
            activatedByGuard = true
          }
        }
        // 不覆盖导航过程中新增的页签，也不按旧索引删除已被替换的页面。
        const removed = closing.filter((tab) => getTab(tab.path) === tab && isTabClosable(tab))
        markTabsToRemove(removed)
        if (removed.length) opened.value = opened.value.filter((tab) => !removed.includes(tab))
        const activated = getTab(path)
        if (!activated) current.value = target
        else if (!activatedByGuard && (!closing.length || leaving)) visit(activated)
        else current.value = activated
        return true
      } catch {
        // 路由守卫抛错和返回 NavigationFailure 都不提交本次操作。
        return false
      } finally {
        if (operation === id) {
          operation = undefined
          pendingNavigation = undefined
        }
      }
    }

    const navigateTab = (tab: WorkTab) => transact(tab)
    const refreshTab = (path: string) => {
      const tab = getTab(path)
      return tab ? transact(tab, [], true) : Promise.resolve(false)
    }

    type CloseMode = 'current' | 'left' | 'right' | 'others' | 'all'

    const closeTabs = async (mode: CloseMode, path?: string): Promise<boolean> => {
      const tabs = opened.value
      const index = path ? findTabIndex(path) : -1
      if (mode !== 'all' && index < 0) return false
      const home = useCommon().homePath.value
      const hasFixed = tabs.some((tab) => tab.fixedTab)
      const closing = tabs.filter((tab, i) => {
        if (!isTabClosable(tab)) return false
        switch (mode) {
          case 'current':
            return i === index
          case 'left':
            return i < index
          case 'right':
            return i > index
          case 'others':
            return i !== index
          case 'all':
            return hasFixed || tab.path !== home
        }
      })
      if (!closing.length) return false
      const remaining = tabs.filter((tab) => !closing.includes(tab))
      const active = remaining.find((tab) => tab.path === router.currentRoute.value.path)
      let target = active
      if (mode === 'all') target = remaining.find((tab) => tab.path === home) ?? remaining[0]
      else if (mode === 'others') target = tabs[index]
      else if (!target)
        target = mode === 'current' ? (remaining[index] ?? remaining.at(-1)) : tabs[index]
      if (!target && router.currentRoute.value.path === home) return false
      return transact(target ?? { path: home }, closing)
    }

    const removeTab = (path: string) => closeTabs('current', path)
    const removeLeft = (path: string) => closeTabs('left', path)
    const removeRight = (path: string) => closeTabs('right', path)
    const removeOthers = (path: string) => closeTabs('others', path)
    const removeAll = () => closeTabs('all')

    /**
     * 将指定选项卡添加到 keepAlive 排除列表中
     */
    const addKeepAliveExclude = (tab: WorkTab): void => {
      if (!tab.keepAlive || !tab.name) return

      if (!keepAliveExclude.value.includes(tab.name)) {
        keepAliveExclude.value.push(tab.name)
      }
    }

    /**
     * 从 keepAlive 排除列表中移除指定组件名称
     */
    const removeKeepAliveExclude = (name: string): void => {
      if (!name) return

      keepAliveExclude.value = keepAliveExclude.value.filter((item) => item !== name)
    }

    /**
     * 将传入的一组选项卡的组件名称标记为排除缓存
     */
    const markTabsToRemove = (tabs: WorkTab[]): void => {
      tabs.forEach((tab) => {
        if (tab.name) {
          addKeepAliveExclude(tab)
        }
      })
    }

    /**
     * 切换指定标签页的固定状态
     */
    const toggleFixedTab = (path: string): void => {
      if (operation) return
      const targetIndex = findTabIndex(path)

      if (targetIndex === -1) {
        console.warn(`尝试切换不存在标签页的固定状态: ${path}`)
        return
      }

      const tab = { ...opened.value[targetIndex] }
      tab.fixedTab = !tab.fixedTab

      opened.value.splice(targetIndex, 1)

      if (tab.fixedTab) {
        const firstNonFixedIndex = opened.value.findIndex((t) => !t.fixedTab)
        const insertIndex = firstNonFixedIndex === -1 ? opened.value.length : firstNonFixedIndex
        opened.value.splice(insertIndex, 0, tab)
      } else {
        const fixedCount = opened.value.filter((t) => t.fixedTab).length
        opened.value.splice(fixedCount, 0, tab)
      }

      if (current.value.path === path) {
        current.value = tab
      }
    }

    /**
     * 验证工作台标签页的路由有效性
     */
    const validateWorktabs = (routerInstance: Router): void => {
      try {
        // 动态路由校验：优先使用路由 name 判断有效性；否则用 resolve 匹配参数化路径
        const isTabRouteValid = (tab: Partial<WorkTab>): boolean => {
          try {
            if (tab.name) {
              const routes = routerInstance.getRoutes()
              if (routes.some((r) => r.name === tab.name)) return true
            }
            if (tab.path) {
              const resolved = routerInstance.resolve({
                path: tab.path,
                query: (tab.query as LocationQueryRaw) || undefined
              })
              return resolved.matched.length > 0
            }
            return false
          } catch {
            return false
          }
        }

        const validTabs = opened.value.filter((tab) => isTabRouteValid(tab))

        if (validTabs.length !== opened.value.length) {
          console.warn('发现无效的标签页路由，已自动清理')
          opened.value = validTabs
        }

        const isCurrentValid = current.value && isTabRouteValid(current.value)

        if (!isCurrentValid && validTabs.length > 0) {
          console.warn('当前激活标签无效，已自动切换')
          visit(validTabs[0])
        } else if (!isCurrentValid) {
          current.value = {}
        }
      } catch (error) {
        console.error('验证工作台标签页失败:', error)
      }
    }

    /**
     * 清空所有状态（用于登出等场景）
     */
    const clearAll = (): void => {
      operation = undefined
      pendingNavigation = undefined
      current.value = {}
      opened.value = []
      keepAliveExclude.value = []
    }

    /**
     * 获取状态快照（用于持久化存储）
     */
    const getStateSnapshot = (): WorktabState => {
      return {
        current: { ...current.value },
        opened: [...opened.value],
        keepAliveExclude: [...keepAliveExclude.value]
      }
    }

    /**
     * 获取标签页标题
     */
    const getTabTitle = (path: string): WorkTab | undefined => {
      const tab = getTab(path)
      return tab
    }

    /**
     * 更新标签页标题
     */
    const updateTabTitle = (path: string, title: string): void => {
      const tab = getTab(path)
      if (tab) {
        tab.customTitle = title
      }
    }

    /**
     * 重置标签页标题
     */
    const resetTabTitle = (path: string): void => {
      const tab = getTab(path)
      if (tab) {
        tab.customTitle = ''
      }
    }

    return {
      // 状态
      current,
      opened,
      keepAliveExclude,

      // 计算属性
      hasOpenedTabs,
      hasMultipleTabs,
      currentTabIndex,

      // 方法
      openTab,
      navigateTab,
      refreshTab,
      removeTab,
      removeLeft,
      removeRight,
      removeOthers,
      removeAll,
      toggleFixedTab,
      validateWorktabs,
      clearAll,
      getStateSnapshot,

      // 工具方法
      findTabIndex,
      getTab,
      isTabClosable,
      addKeepAliveExclude,
      removeKeepAliveExclude,
      markTabsToRemove,
      getTabTitle,
      updateTabTitle,
      resetTabTitle
    }
  },
  {
    persist: {
      key: 'worktab',
      storage: localStorage
    }
  }
)
