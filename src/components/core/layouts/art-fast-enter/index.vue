<!-- 顶部快速入口面板 -->
<template>
  <ElPopover
    ref="popoverRef"
    :width="496"
    :offset="8"
    :show-arrow="false"
    trigger="click"
    placement="bottom-start"
    popper-class="fast-enter-popover"
    :popper-style="{
      padding: '12px',
      border: '1px solid var(--default-border)',
      borderRadius: 'calc(var(--custom-radius) / 2 + 4px)'
    }"
  >
    <template #reference>
      <div class="flex-c gap-2">
        <slot />
      </div>
    </template>

    <div
      class="grid gap-3"
      :class="visibleQuickLinks.length ? 'grid-cols-[1.75fr_1fr]' : 'grid-cols-1'"
    >
      <div class="grid grid-cols-2 gap-1.5 content-start">
        <!-- 应用列表 -->
        <div
          v-for="application in visibleApplications"
          :key="application.name"
          role="button"
          tabindex="0"
          :title="application.description ? $t(application.description) : $t(application.name)"
          class="c-p flex-c gap-2.5 rounded-lg px-2 py-2 transition-colors duration-150 hover:bg-hover-color focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          @click="handleApplicationClick(application)"
          @keydown.enter.prevent="handleApplicationClick(application)"
          @keydown.space.prevent="handleApplicationClick(application)"
        >
          <div class="app-icon size-8 shrink-0 flex-cc rounded-lg bg-g-200/80 dark:bg-g-300/30">
            <ArtSvgIcon
              class="text-base"
              :icon="application.icon"
              :style="{ color: application.iconColor }"
            />
          </div>
          <span class="min-w-0 text-[13px] font-medium text-g-800 truncate">
            {{ $t(application.name) }}
          </span>
        </div>
      </div>

      <div v-if="visibleQuickLinks.length" class="border-l-d pl-3.5">
        <h3 class="mb-1.5 px-2 text-xs font-semibold text-g-500">
          {{ $t('components.fastEnter.quickLinksTitle') }}
        </h3>
        <ul class="space-y-0.5">
          <li
            v-for="quickLink in visibleQuickLinks"
            :key="quickLink.name"
            role="button"
            tabindex="0"
            class="c-p rounded-md px-2 py-1.5 text-[13px] text-g-700 truncate transition-colors duration-150 hover:bg-hover-color hover:text-theme focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="handleQuickLinkClick(quickLink)"
            @keydown.enter.prevent="handleQuickLinkClick(quickLink)"
            @keydown.space.prevent="handleQuickLinkClick(quickLink)"
          >
            {{ $t(quickLink.name) }}
          </li>
        </ul>
      </div>
    </div>
  </ElPopover>
</template>

<script setup lang="ts">
  import { useFastEnter } from '@/hooks/core/useFastEnter'
  import { useMenuStore } from '@/store/modules/menu'
  import type { FastEnterApplication, FastEnterQuickLink } from '@/types/config'

  defineOptions({ name: 'ArtFastEnter' })

  const router = useRouter()
  const menuStore = useMenuStore()
  const popoverRef = ref()

  // 使用快速入口配置
  const { enabledApplications, enabledQuickLinks } = useFastEnter()

  const isRouteAccessible = (routeName?: string, link?: string): boolean => {
    if (link) return true
    if (!routeName) return false
    return router.hasRoute(routeName)
  }

  // 随动态路由菜单加载响应式过滤，仅展示当前登录用户有权访问的入口
  const visibleApplications = computed(() => {
    void menuStore.menuList.length
    return enabledApplications.value.filter((app) => isRouteAccessible(app.routeName, app.link))
  })

  const visibleQuickLinks = computed(() => {
    void menuStore.menuList.length
    return enabledQuickLinks.value.filter((link) => isRouteAccessible(link.routeName, link.link))
  })

  /**
   * 处理导航跳转
   * @param routeName 路由名称
   * @param link 外部链接
   */
  const handleNavigate = (routeName?: string, link?: string): void => {
    const targetPath = routeName || link

    if (!targetPath) {
      console.warn('导航配置无效：缺少路由名称或链接')
      return
    }

    if (targetPath.startsWith('http')) {
      window.open(targetPath, '_blank', 'noopener,noreferrer')
    } else if (router.hasRoute(targetPath)) {
      router.push({ name: targetPath })
    }

    popoverRef.value?.hide()
  }

  /**
   * 处理应用项点击
   * @param application 应用配置对象
   */
  const handleApplicationClick = (application: FastEnterApplication): void => {
    handleNavigate(application.routeName, application.link)
  }

  /**
   * 处理快速链接点击
   * @param quickLink 快速链接配置对象
   */
  const handleQuickLinkClick = (quickLink: FastEnterQuickLink): void => {
    handleNavigate(quickLink.routeName, quickLink.link)
  }
</script>
