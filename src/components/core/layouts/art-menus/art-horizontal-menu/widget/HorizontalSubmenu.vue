<template>
  <ElSubMenu v-if="hasChildren" :index="item.path || item.meta.title" class="!p-0">
    <template #title>
      <span
        class="horizontal-menu-icon flex-cc mr-1"
        :class="{
          'horizontal-menu-icon--solid-badge': shouldUseActiveIconBadge(
            item.meta.icon,
            isSubMenuActive
          )
        }"
      >
        <ArtSvgIcon
          :icon="resolveMenuIcon(item.meta.icon, isSubMenuActive)"
          :color="theme?.iconColor"
          class="text-lg"
        />
      </span>
      <span class="text-md">{{ formatMenuTitle(item.meta.title) }}</span>
      <div v-if="item.meta.showBadge" class="art-badge art-badge-horizontal" />
      <div v-if="item.meta.showTextBadge" class="art-text-badge">
        {{ item.meta.showTextBadge }}
      </div>
    </template>

    <!-- 递归调用自身处理子菜单 -->
    <HorizontalSubmenu
      v-for="child in filteredChildren"
      :key="child.path"
      :item="child"
      :theme="theme"
      :is-mobile="isMobile"
      :level="level + 1"
      @close="closeMenu"
    />
  </ElSubMenu>

  <ElMenuItem
    v-else-if="isNavigableRoute"
    :index="item.path || item.meta.title"
    @click="goPage(item)"
  >
    <span
      class="horizontal-menu-icon flex-cc mr-1"
      :class="{
        'horizontal-menu-icon--solid-badge': shouldUseActiveIconBadge(item.meta.icon, isItemActive)
      }"
    >
      <ArtSvgIcon
        :icon="resolveMenuIcon(item.meta.icon, isItemActive)"
        :color="theme?.iconColor"
        class="text-lg"
        :style="{ color: theme.iconColor }"
      />
    </span>
    <span class="text-md">{{ formatMenuTitle(item.meta.title) }}</span>
    <div
      v-if="item.meta.showBadge"
      class="art-badge"
      :style="{ right: level === 0 ? '10px' : '20px' }"
    />
    <div v-if="item.meta.showTextBadge && level !== 0" class="art-text-badge">
      {{ item.meta.showTextBadge }}
    </div>
  </ElMenuItem>
</template>

<script lang="ts" setup>
  import { computed, type PropType } from 'vue'
  import { useRoute } from 'vue-router'
  import { AppRouteRecord } from '@/types/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { formatMenuTitle } from '@/utils/router'
  import { resolveMenuIcon, shouldUseActiveIconBadge } from '@/utils/icon'

  const props = defineProps({
    item: {
      type: Object as PropType<AppRouteRecord>,
      required: true
    },
    theme: {
      type: Object,
      default: () => ({})
    },
    isMobile: Boolean,
    level: {
      type: Number,
      default: 0
    }
  })

  const emit = defineEmits(['close'])
  const route = useRoute()

  const currentActivePath = computed(() => String(route.meta.activePath || route.path))

  const matchesActivePath = (record: AppRouteRecord): boolean => {
    const key = record.path || record.meta.title
    return !!key && key === currentActivePath.value
  }

  const containsActiveChild = (record: AppRouteRecord): boolean => {
    if (!record.children?.length) return matchesActivePath(record)
    return record.children.some((child) => containsActiveChild(child))
  }

  const isItemActive = computed(() => matchesActivePath(props.item))
  const isSubMenuActive = computed(() => containsActiveChild(props.item))

  // 过滤后的子菜单项（不包含隐藏的）
  const filteredChildren = computed(() => {
    return props.item.children?.filter((child) => !child.meta.isHide) || []
  })

  // 父菜单如果本身就是页面，则即使没有可见子菜单也应该保留为菜单项。
  const isNavigableRoute = computed(() => {
    return !!(
      !props.item.meta.isHide &&
      ((props.item.path && props.item.path.trim()) ||
        props.item.meta.link ||
        props.item.meta.isIframe === true) &&
      (props.item.component || props.item.meta.link || props.item.meta.isIframe === true)
    )
  })

  // 计算当前项是否有可见的子菜单
  const hasChildren = computed(() => {
    return filteredChildren.value.length > 0
  })

  const goPage = (item: AppRouteRecord) => {
    closeMenu()
    handleMenuJump(item)
  }

  const closeMenu = () => {
    emit('close')
  }
</script>

<style scoped>
  .horizontal-menu-icon {
    position: relative;
    flex-shrink: 0;
    width: 22px;
    height: 22px;
  }

  .horizontal-menu-icon--solid-badge::before {
    position: absolute;
    inset: 2px;
    content: '';
    background-color: var(--art-primary-text, var(--theme-color));
    border-radius: 5px;
  }

  .horizontal-menu-icon.horizontal-menu-icon--solid-badge :deep(.art-svg-icon) {
    position: relative;
    z-index: 1;
    font-size: 12px;
    color: #fff !important;
  }

  :global(html.dark) .horizontal-menu-icon.horizontal-menu-icon--solid-badge :deep(.art-svg-icon) {
    color: #0b0d12 !important;
  }

  :deep(.el-sub-menu__title .el-sub-menu__icon-arrow) {
    right: 10px !important;
  }
</style>
