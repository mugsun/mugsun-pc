<template>
  <template v-for="entry in displayEntries" :key="entry.key">
    <div
      v-if="entry.kind === 'group'"
      v-show="menuOpen"
      class="sidebar-domain-label"
      role="presentation"
    >
      {{ entry.label }}
    </div>
    <ElSubMenu
      v-else-if="hasChildren(entry.item)"
      :index="entry.item.path || entry.item.meta.title"
      :level="level"
    >
      <template #title>
        <div
          class="menu-icon flex-cc"
          :class="{
            'menu-icon--solid-badge': shouldUseActiveIconBadge(
              entry.item.meta.icon,
              isSubMenuActive(entry.item)
            )
          }"
        >
          <ArtSvgIcon :icon="resolveMenuIcon(entry.item.meta.icon, isSubMenuActive(entry.item))" />
        </div>
        <span class="menu-name">
          {{ formatMenuTitle(entry.item.meta.title) }}
        </span>
        <div v-if="entry.item.meta.showBadge" class="art-badge" style="right: 10px" />
      </template>

      <SidebarSubmenu
        :list="entry.item.children"
        :is-mobile="isMobile"
        :level="level + 1"
        :theme="theme"
        @close="closeMenu"
      />
    </ElSubMenu>

    <ElMenuItem
      v-else
      :index="isExternalLink(entry.item) ? undefined : entry.item.path || entry.item.meta.title"
      :level-item="level + 1"
      @click="goPage(entry.item)"
    >
      <div
        class="menu-icon flex-cc"
        :class="{
          'menu-icon--solid-badge': shouldUseActiveIconBadge(
            entry.item.meta.icon,
            isItemActive(entry.item)
          )
        }"
      >
        <ArtSvgIcon :icon="resolveMenuIcon(entry.item.meta.icon, isItemActive(entry.item))" />
      </div>
      <div
        v-show="entry.item.meta.showBadge && level === 0 && !menuOpen"
        class="art-badge"
        style="right: 5px"
      />

      <template #title>
        <span class="menu-name">
          {{ formatMenuTitle(entry.item.meta.title) }}
        </span>
        <div v-if="entry.item.meta.showBadge" class="art-badge" />
        <div v-if="entry.item.meta.showTextBadge && (level > 0 || menuOpen)" class="art-text-badge">
          {{ entry.item.meta.showTextBadge }}
        </div>
      </template>
    </ElMenuItem>
  </template>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useRoute } from 'vue-router'
  import { useI18n } from 'vue-i18n'
  import type { AppRouteRecord } from '@/types/router'
  import { formatMenuTitle } from '@/utils/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { resolveMenuIcon, shouldUseActiveIconBadge } from '@/utils/icon'
  import { useSettingStore } from '@/store/modules/setting'

  interface MenuTheme {
    iconColor?: string
  }

  interface Props {
    /** 菜单标题 */
    title?: string
    /** 菜单列表 */
    list?: AppRouteRecord[]
    /** 主题配置 */
    theme?: MenuTheme
    /** 是否为移动端模式 */
    isMobile?: boolean
    /** 菜单层级 */
    level?: number
  }

  interface Emits {
    /** 关闭菜单事件 */
    (e: 'close'): void
  }

  const props = withDefaults(defineProps<Props>(), {
    title: '',
    list: () => [],
    theme: () => ({}),
    isMobile: false,
    level: 0
  })

  const emit = defineEmits<Emits>()

  const route = useRoute()
  const settingStore = useSettingStore()
  const { locale } = useI18n()

  const { menuOpen } = storeToRefs(settingStore)

  const currentActivePath = computed(() => String(route.meta.activePath || route.path))

  const isItemActive = (item: AppRouteRecord): boolean => {
    const key = item.path || item.meta.title
    return !!key && key === currentActivePath.value
  }

  const isSubMenuActive = (item: AppRouteRecord): boolean => {
    if (!item.children?.length) return isItemActive(item)
    return item.children.some((child) => isSubMenuActive(child))
  }

  /**
   * 过滤后的菜单项列表
   * 只显示未隐藏的菜单项
   */
  const filteredMenuItems = computed(() => filterRoutes(props.list))

  type SidebarEntry =
    | { kind: 'group'; key: string; label: string }
    | { kind: 'item'; key: string; item: AppRouteRecord }

  const SYSTEM_DOMAIN_RULES: Array<{ id: string; zh: string; en: string; re: RegExp }> = [
    {
      id: 'org',
      zh: '组织与权限',
      en: 'Org & Access',
      re: /\/(user|role|menu|dept|post|tenant|data-scope|api-scope|client|user-center)\b/i
    },
    {
      id: 'flow',
      zh: '流程与表单',
      en: 'Workflow & Forms',
      re: /\/(flow-|form-|online-form|report)\b/i
    },
    {
      id: 'gen',
      zh: '低代码与代码生成',
      en: 'CodeGen & Modeling',
      re: /\/gen(-|$)/i
    },
    {
      id: 'msg',
      zh: '消息与存储',
      en: 'Messaging & Storage',
      re: /\/(notice|my-notice|message|mail|notify|sms|oss|attach)\b/i
    },
    {
      id: 'audit',
      zh: '日志与可观测',
      en: 'Logs & Observability',
      re: /\/(log|login-log|usual-log|api-log|error-log|data-audit|monitor|cache|online)\b/i
    },
    {
      id: 'ops',
      zh: '配置与安全工具',
      en: 'Config & Utilities',
      re: /.*/
    }
  ]

  /**
   * 当顶层菜单项为超长平铺列表（>= 20 项，如「系统管理」54 项）时，按业务域注入视觉分组标题，
   * 保持所有路由、权限与点击行为 100% 不变，显著降低扫描负担。
   */
  const displayEntries = computed<SidebarEntry[]>(() => {
    const items = filteredMenuItems.value
    const isLongFlatSystemList =
      props.level === 0 && items.length >= 20 && items.every((i) => !hasChildren(i))
    if (!isLongFlatSystemList) {
      return items.map((item, idx) => ({
        kind: 'item',
        key: getUniqueKey(item, idx),
        item
      }))
    }
    const isEn = String(locale.value || '').startsWith('en')
    const buckets = new Map<string, AppRouteRecord[]>()
    for (const rule of SYSTEM_DOMAIN_RULES) buckets.set(rule.id, [])
    for (const item of items) {
      const p = String(item.path || '')
      const rule = SYSTEM_DOMAIN_RULES.find((r) => r.re.test(p)) || SYSTEM_DOMAIN_RULES.at(-1)!
      buckets.get(rule.id)!.push(item)
    }
    const out: SidebarEntry[] = []
    for (const rule of SYSTEM_DOMAIN_RULES) {
      const list = buckets.get(rule.id)!
      if (!list.length) continue
      out.push({ kind: 'group', key: `grp-${rule.id}`, label: isEn ? rule.en : rule.zh })
      list.forEach((item, idx) => {
        out.push({ kind: 'item', key: getUniqueKey(item, idx), item })
      })
    }
    return out
  })

  /**
   * 跳转到指定页面
   * @param item 菜单项数据
   */
  const goPage = (item: AppRouteRecord): void => {
    closeMenu()
    handleMenuJump(item)
  }

  /**
   * 关闭菜单
   * 触发父组件的关闭事件
   */
  const closeMenu = (): void => {
    emit('close')
  }

  /**
   * 判断菜单项本身是否可以作为可点击页面保留在菜单中
   */
  const isNavigableRoute = (item: AppRouteRecord): boolean => {
    return !!(
      !item.meta.isHide &&
      ((item.path && item.path.trim()) || item.meta.link || item.meta.isIframe === true) &&
      (item.component || item.meta.link || item.meta.isIframe === true)
    )
  }

  /**
   * 递归过滤菜单路由，移除隐藏的菜单项
   * 但如果父菜单本身就是可访问页面，则即使子菜单都被隐藏也应该保留
   * @param items 菜单项数组
   * @returns 过滤后的菜单项数组
   */
  const filterRoutes = (items: AppRouteRecord[]): AppRouteRecord[] => {
    return items
      .filter((item) => {
        // 如果当前项被隐藏，直接过滤掉
        if (item.meta.isHide) {
          return false
        }

        // 如果有子菜单，递归过滤子菜单
        if (item.children && item.children.length > 0) {
          const filteredChildren = filterRoutes(item.children)
          // 目录菜单要求有可见子菜单；页面菜单则允许仅保留自身
          return filteredChildren.length > 0 || isNavigableRoute(item)
        }

        // 叶子节点且未被隐藏，保留
        return isNavigableRoute(item)
      })
      .map((item) => ({
        ...item,
        children: item.children ? filterRoutes(item.children) : undefined
      }))
  }

  /**
   * 判断菜单项是否包含可见的子菜单
   * @param item 菜单项数据
   * @returns 是否包含可见的子菜单
   */
  const hasChildren = (item: AppRouteRecord): boolean => {
    if (!item.children || item.children.length === 0) {
      return false
    }
    // 递归检查是否有可见的子菜单
    const filteredChildren = filterRoutes(item.children)
    return filteredChildren.length > 0
  }

  /**
   * 判断是否为外部链接
   * @param item 菜单项数据
   * @returns 是否为外部链接
   */
  const isExternalLink = (item: AppRouteRecord): boolean => {
    return !!(item.meta.link && !item.meta.isIframe)
  }

  /**
   * 生成唯一的 key
   * 使用 path、title 和 index 组合确保唯一性
   * @param item 菜单项数据
   * @param index 索引
   * @returns 唯一的 key
   */
  const getUniqueKey = (item: AppRouteRecord, index: number): string => {
    return `${item.path || item.meta.title || 'menu'}-${props.level}-${index}`
  }
</script>

<style lang="scss" scoped>
  .sidebar-domain-label {
    padding: 14px 16px 6px;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.25;
    color: var(--art-gray-500);
    letter-spacing: 0.02em;
    user-select: none;

    &:first-child {
      padding-top: 8px;
    }
  }
</style>
