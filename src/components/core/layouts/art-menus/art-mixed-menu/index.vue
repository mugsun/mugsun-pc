<!-- 混合菜单 -->
<template>
  <div
    ref="containerRef"
    class="relative box-border flex-c flex-1 min-w-0 w-full gap-1 overflow-hidden"
  >
    <!-- 左侧滚动按钮 -->
    <button
      v-show="showLeftArrow"
      type="button"
      class="button-arrow"
      :aria-label="t('worktab.btn.scrollLeft')"
      @click="scroll('left')"
    >
      <ArtSvgIcon icon="ri:arrow-left-s-line" class="text-base" />
    </button>

    <!-- 滚动容器 -->
    <ElScrollbar
      ref="scrollbarRef"
      class="mixed-menu-scrollbar flex-1 min-w-0"
      :class="{
        'fade-left': showLeftArrow,
        'fade-right': showRightArrow
      }"
      wrap-class="scrollbar-wrapper"
      :horizontal="true"
      @scroll="handleScroll"
      @wheel="handleWheel"
    >
      <div
        ref="contentRef"
        class="box-border flex-c flex-shrink-0 flex-nowrap gap-1 h-12 w-max whitespace-nowrap"
      >
        <template v-for="item in processedMenuList" :key="item.meta.title">
          <div
            v-if="!item.meta.isHide"
            role="button"
            tabindex="0"
            :aria-current="item.isActive ? 'page' : undefined"
            class="menu-item relative flex-shrink-0 h-8 px-2.5 text-[13px] flex-c c-p rounded-md transition-colors duration-150"
            :class="
              item.isActive
                ? 'menu-item-active font-medium text-theme'
                : 'font-normal text-g-700 hover:bg-hover-color hover:text-g-900'
            "
            @click="handleMenuJump(item, true)"
            @keydown.enter.prevent="handleMenuJump(item, true)"
            @keydown.space.prevent="handleMenuJump(item, true)"
          >
            <ArtSvgIcon
              :icon="resolveMenuIcon(item.meta.icon, item.isActive)"
              class="text-[15px] mr-1.5 shrink-0 transition-colors duration-150"
              :class="item.isActive ? '!text-theme' : 'text-g-500'"
            />
            <span
              class="text-[13px] leading-none"
              :class="item.isActive ? '!text-theme font-medium' : 'text-g-700'"
            >
              {{ item.formattedTitle }}
            </span>
            <div v-if="item.meta.showBadge" class="art-badge art-badge-mixed" />
          </div>
        </template>
      </div>
    </ElScrollbar>

    <!-- 右侧滚动按钮 -->
    <button
      v-show="showRightArrow"
      type="button"
      class="button-arrow"
      :aria-label="t('worktab.btn.scrollRight')"
      @click="scroll('right')"
    >
      <ArtSvgIcon icon="ri:arrow-right-s-line" class="text-base" />
    </button>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, onMounted, nextTick, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useResizeObserver, useThrottleFn } from '@vueuse/core'
  import { formatMenuTitle } from '@/utils/router'
  import { handleMenuJump } from '@/utils/navigation'
  import { resolveMenuIcon } from '@/utils/icon'
  import type { AppRouteRecord } from '@/types/router'

  defineOptions({ name: 'ArtMixedMenu' })

  interface Props {
    /** 菜单列表数据 */
    list: AppRouteRecord[]
  }

  interface ProcessedMenuItem extends AppRouteRecord {
    isActive: boolean
    formattedTitle: string
  }

  type ScrollDirection = 'left' | 'right'

  const route = useRoute()
  const { t, locale } = useI18n()

  const props = withDefaults(defineProps<Props>(), {
    list: () => []
  })

  const containerRef = ref<HTMLElement | null>(null)
  const contentRef = ref<HTMLElement | null>(null)
  const scrollbarRef = ref<import('element-plus').ScrollbarInstance>()
  const showLeftArrow = ref(false)
  const showRightArrow = ref(false)

  /** 滚动配置 */
  const SCROLL_CONFIG = {
    /** 点击按钮时的滚动距离 */
    BUTTON_SCROLL_DISTANCE: 200,
    /** 鼠标滚轮快速滚动时的步长 */
    WHEEL_FAST_STEP: 35,
    /** 鼠标滚轮慢速滚动时的步长 */
    WHEEL_SLOW_STEP: 30,
    /** 区分快慢滚动的阈值 */
    WHEEL_FAST_THRESHOLD: 100
  }

  /**
   * 获取当前激活路径
   * 使用computed缓存，避免重复计算
   */
  const currentActivePath = computed(() => {
    return String(route.meta.activePath || route.path)
  })

  /**
   * 判断菜单项是否为激活状态
   * 递归检查子菜单中是否包含当前路径
   * @param item 菜单项数据
   * @returns 是否为激活状态
   */
  const isMenuItemActive = (item: AppRouteRecord): boolean => {
    const activePath = currentActivePath.value

    // 如果有子菜单，递归检查子菜单
    if (item.children?.length) {
      return item.children.some((child) => {
        if (child.children?.length) {
          return isMenuItemActive(child)
        }
        return child.path === activePath
      })
    }

    // 直接比较路径
    return item.path === activePath
  }

  /**
   * 预处理菜单列表
   * 缓存每个菜单项的激活状态和格式化标题
   */
  const processedMenuList = computed<ProcessedMenuItem[]>(() => {
    // 显式依赖 locale，确保语言切换后标题与溢出检测即时刷新
    void locale.value
    return props.list.map((item) => ({
      ...item,
      isActive: isMenuItemActive(item),
      formattedTitle: formatMenuTitle(item.meta.title)
    }))
  })

  /**
   * 处理滚动事件的核心逻辑
   * 根据滚动位置显示/隐藏滚动按钮
   */
  const handleScrollCore = (): void => {
    const wrap = scrollbarRef.value?.wrapRef
    if (!wrap) return

    const { scrollLeft, scrollWidth, clientWidth } = wrap

    // 1px 容差兼容高分屏小数像素舍入
    showLeftArrow.value = scrollLeft > 1
    showRightArrow.value = scrollLeft + clientWidth < scrollWidth - 1
  }

  /**
   * 节流后的滚动事件处理函数
   * 调整节流间隔为16ms，约等于60fps
   */
  const handleScroll = useThrottleFn(handleScrollCore, 16)

  /**
   * 滚动菜单容器
   * @param direction 滚动方向，left 或 right
   */
  const scroll = (direction: ScrollDirection): void => {
    if (!scrollbarRef.value?.wrapRef) return

    const currentScroll = scrollbarRef.value.wrapRef.scrollLeft
    const targetScroll =
      direction === 'left'
        ? currentScroll - SCROLL_CONFIG.BUTTON_SCROLL_DISTANCE
        : currentScroll + SCROLL_CONFIG.BUTTON_SCROLL_DISTANCE

    // 平滑滚动到目标位置
    scrollbarRef.value.wrapRef.scrollTo({
      left: targetScroll,
      behavior: 'smooth'
    })
  }

  /**
   * 处理鼠标滚轮事件
   * 优化滚轮响应性能
   * @param event 滚轮事件
   */
  const handleWheel = (event: WheelEvent): void => {
    // 立即阻止默认滚动行为和事件冒泡，避免页面滚动
    event.preventDefault()
    event.stopPropagation()

    // 直接处理滚动，提升响应性
    if (!scrollbarRef.value?.wrapRef) return

    const { wrapRef } = scrollbarRef.value
    const { scrollLeft, scrollWidth, clientWidth } = wrapRef

    // 使用更小的滚动步长，让滚动更平滑
    const scrollStep =
      Math.abs(event.deltaY) > SCROLL_CONFIG.WHEEL_FAST_THRESHOLD
        ? SCROLL_CONFIG.WHEEL_FAST_STEP
        : SCROLL_CONFIG.WHEEL_SLOW_STEP
    const scrollDelta = event.deltaY > 0 ? scrollStep : -scrollStep
    const targetScroll = Math.max(0, Math.min(scrollLeft + scrollDelta, scrollWidth - clientWidth))

    // 立即滚动，无动画
    wrapRef.scrollLeft = targetScroll

    // 更新滚动按钮状态
    handleScrollCore()
  }

  const scrollActiveIntoView = (): void => {
    nextTick(() => {
      const activeEl = scrollbarRef.value?.wrapRef?.querySelector(
        '.menu-item-active'
      ) as HTMLElement | null
      activeEl?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
      handleScrollCore()
    })
  }

  const syncOverflow = (): void => {
    nextTick(() => {
      scrollbarRef.value?.update?.()
      handleScrollCore()
    })
  }

  useResizeObserver(containerRef, syncOverflow)
  useResizeObserver(contentRef, syncOverflow)

  watch(currentActivePath, scrollActiveIntoView)
  watch([() => props.list, locale], syncOverflow)
  onMounted(() => {
    scrollActiveIntoView()
    syncOverflow()
  })
</script>

<style scoped>
  @reference '@styles/core/tailwind.css';

  .button-arrow {
    @apply shrink-0
    flex
    items-center
    justify-center
    size-7
    p-0
    text-g-600
    bg-box
    border
    border-[var(--default-border)]
    cursor-pointer
    rounded-md
    outline-none
    transition-colors
    duration-150
    hover:text-g-900
    hover:bg-hover-color
    focus:outline-none
    focus-visible:ring-2
    focus-visible:ring-primary/40;
  }
</style>

<style lang="scss" scoped>
  :deep(.el-scrollbar__bar.is-horizontal) {
    bottom: 4px;
    display: none;
    height: 2px;
  }

  :deep(.scrollbar-wrapper) {
    flex: 1;
    min-width: 0;
  }

  .mixed-menu-scrollbar.fade-left:not(.fade-right) {
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%);
    mask-image: linear-gradient(to right, transparent 0, #000 18px, #000 100%);
  }

  .mixed-menu-scrollbar.fade-right:not(.fade-left) {
    -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 20px), transparent 100%);
    mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 20px), transparent 100%);
  }

  .mixed-menu-scrollbar.fade-left.fade-right {
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0,
      #000 18px,
      #000 calc(100% - 20px),
      transparent 100%
    );
    mask-image: linear-gradient(
      to right,
      transparent 0,
      #000 18px,
      #000 calc(100% - 20px),
      transparent 100%
    );
  }

  .menu-item-active {
    background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  }

  .dark .menu-item-active {
    background-color: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
  }
</style>
