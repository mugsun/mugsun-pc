<!-- 表格头部，包含表格大小、刷新、全屏、列设置、其他设置 -->
<template>
  <div
    class="art-table-header flex-cb max-md:!block"
    :class="{ 'is-empty-left': !hasLeftSlot }"
    id="art-table-header"
  >
    <div
      class="art-table-header__left flex flex-wrap items-center gap-2 [&_.el-button+.el-button]:!ml-0"
    >
      <slot name="left"></slot>
    </div>

    <div class="art-table-header__right flex-c gap-1.5 md:justify-end max-md:mt-3 max-sm:!hidden">
      <div
        v-if="showSearchBar != null"
        class="button"
        role="button"
        tabindex="0"
        :aria-label="t('common.search')"
        @click="search"
        @keydown.enter.prevent="search"
        @keydown.space.prevent="search"
        :class="{ active: showSearchBar }"
      >
        <ArtSvgIcon icon="ri:search-line" />
      </div>
      <div
        v-if="shouldShow('refresh')"
        class="button"
        role="button"
        tabindex="0"
        :aria-label="t('common.refresh')"
        @click="refresh"
        @keydown.enter.prevent="refresh"
        @keydown.space.prevent="refresh"
        :class="{ loading: loading && isManualRefresh }"
      >
        <ArtSvgIcon
          icon="ri:refresh-line"
          :class="{ 'animate-spin': loading && isManualRefresh }"
        />
      </div>

      <ElDropdown v-if="shouldShow('size')" @command="handleTableSizeChange">
        <div
          class="button"
          role="button"
          tabindex="0"
          :aria-label="t('table.size')"
          @keydown.enter.prevent="($event.currentTarget as HTMLElement)?.click()"
          @keydown.space.prevent="($event.currentTarget as HTMLElement)?.click()"
        >
          <ArtSvgIcon icon="ri:arrow-up-down-fill" />
        </div>
        <template #dropdown>
          <ElDropdownMenu>
            <div
              v-for="item in tableSizeOptions"
              :key="item.value"
              class="table-size-btn-item [&_.el-dropdown-menu__item]:!mb-[3px] last:[&_.el-dropdown-menu__item]:!mb-0"
            >
              <ElDropdownItem
                :key="item.value"
                :command="item.value"
                :class="
                  tableSize === item.value ? '!bg-el-active-color !text-theme font-medium' : ''
                "
              >
                {{ item.label }}
              </ElDropdownItem>
            </div>
          </ElDropdownMenu>
        </template>
      </ElDropdown>

      <div
        v-if="shouldShow('fullscreen')"
        class="button"
        role="button"
        tabindex="0"
        :aria-label="t('table.fullscreen')"
        :class="{ active: isFullScreen }"
        @click="toggleFullScreen"
        @keydown.enter.prevent="toggleFullScreen"
        @keydown.space.prevent="toggleFullScreen"
      >
        <ArtSvgIcon :icon="isFullScreen ? 'ri:fullscreen-exit-line' : 'ri:fullscreen-line'" />
      </div>

      <!-- 列设置 -->
      <ElPopover
        v-if="shouldShow('columns')"
        placement="bottom-end"
        trigger="click"
        :width="224"
        popper-class="art-table-columns-popover"
      >
        <template #reference>
          <div
            class="button"
            role="button"
            tabindex="0"
            :aria-label="t('table.columns')"
            @keydown.enter.prevent="($event.currentTarget as HTMLElement)?.click()"
            @keydown.space.prevent="($event.currentTarget as HTMLElement)?.click()"
          >
            <ArtSvgIcon icon="ri:align-right" />
          </div>
        </template>
        <div class="column-popover">
          <div class="column-popover__header">
            <span class="column-popover__title">{{ t('table.columns') }}</span>
            <span class="column-popover__count">
              {{ visibleColumnCount }} / {{ columns.length }}
            </span>
          </div>
          <ElScrollbar max-height="384px">
            <VueDraggable
              v-model="columns"
              :disabled="false"
              filter=".fixed-column"
              :prevent-on-filter="false"
              @move="checkColumnMove"
            >
              <div
                v-for="item in columns"
                :key="item.prop || item.type"
                class="column-option"
                :class="{ 'fixed-column': item.fixed }"
              >
                <div class="drag-icon" :class="item.fixed ? 'is-fixed' : 'is-draggable'">
                  <ArtSvgIcon
                    :icon="item.fixed ? 'ri:unpin-line' : 'ri:drag-move-2-fill'"
                    class="text-sm"
                  />
                </div>
                <ElCheckbox
                  :model-value="getColumnVisibility(item)"
                  @update:model-value="(val) => updateColumnVisibility(item, val)"
                  :disabled="item.disabled"
                  class="flex-1 min-w-0 [&_.el-checkbox__label]:overflow-hidden [&_.el-checkbox__label]:text-ellipsis [&_.el-checkbox__label]:whitespace-nowrap"
                  >{{
                    item.label ||
                    (item.type === 'selection'
                      ? t('table.selection')
                      : item.type === 'index' || item.type === 'globalIndex'
                        ? t('table.column.index')
                        : '')
                  }}</ElCheckbox
                >
              </div>
            </VueDraggable>
          </ElScrollbar>
          <div v-if="columns.length > 0 && showResetColumns" class="column-popover__footer">
            <ElButton
              link
              type="primary"
              size="small"
              data-gate-action="query"
              :loading="resettingColumns"
              @click="handleResetColumns"
            >
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
              {{ resetColumnsLabel }}
            </ElButton>
          </div>
        </div>
      </ElPopover>
      <!-- 其他设置 -->
      <ElPopover v-if="shouldShow('settings')" placement="bottom-end" trigger="click" :width="180">
        <template #reference>
          <div
            class="button"
            role="button"
            tabindex="0"
            :aria-label="t('table.settings')"
            @keydown.enter.prevent="($event.currentTarget as HTMLElement)?.click()"
            @keydown.space.prevent="($event.currentTarget as HTMLElement)?.click()"
          >
            <ArtSvgIcon icon="ri:settings-line" />
          </div>
        </template>
        <div class="column-popover">
          <div class="column-popover__header">
            <span class="column-popover__title">{{ t('table.settings') }}</span>
          </div>
          <div class="settings-popover-list">
            <div v-if="showZebra" class="column-option">
              <ElCheckbox v-model="isZebra" :value="true" class="flex-1">{{
                t('table.zebra')
              }}</ElCheckbox>
            </div>
            <div v-if="showBorder" class="column-option">
              <ElCheckbox v-model="isBorder" :value="true" class="flex-1">{{
                t('table.border')
              }}</ElCheckbox>
            </div>
            <div v-if="showHeaderBackground" class="column-option">
              <ElCheckbox v-model="isHeaderBackground" :value="true" class="flex-1">{{
                t('table.headerBackground')
              }}</ElCheckbox>
            </div>
          </div>
        </div>
      </ElPopover>
      <slot name="right"></slot>
    </div>
  </div>
</template>

<script lang="ts" setup>
  import {
    Comment,
    Fragment,
    Text,
    computed,
    getCurrentInstance,
    ref,
    onMounted,
    onUnmounted,
    useSlots,
    type VNode
  } from 'vue'
  import { storeToRefs } from 'pinia'
  import { TableSizeEnum } from '@/enums/formEnum'
  import { useTableStore } from '@/store/modules/table'
  import { VueDraggable } from 'vue-draggable-plus'
  import { useI18n } from 'vue-i18n'
  import type { ColumnOption } from '@/types/component'
  import { ElButton, ElScrollbar } from 'element-plus'
  import { fetchResetTableColumn } from '@/api/table-column'

  defineOptions({ name: 'ArtTableHeader' })

  const { t, te } = useI18n()
  const instance = getCurrentInstance()
  const slots = useSlots()

  const hasRenderableVNodes = (nodes: VNode[] | undefined): boolean => {
    if (!nodes?.length) return false
    return nodes.some((node) => {
      if (node.type === Comment) return false
      if (node.type === Text) return String(node.children ?? '').trim().length > 0
      if (node.type === Fragment) {
        return Array.isArray(node.children) && hasRenderableVNodes(node.children as VNode[])
      }
      return true
    })
  }

  const hasLeftSlot = computed(() => hasRenderableVNodes(slots.left?.()))

  const resetColumnsLabel = computed(() =>
    te('table.resetColumns') ? t('table.resetColumns') : '恢复默认'
  )

  interface Props {
    /** 斑马纹 */
    showZebra?: boolean
    /** 边框 */
    showBorder?: boolean
    /** 表头背景 */
    showHeaderBackground?: boolean
    /** 全屏 class */
    fullClass?: string
    /** 组件布局，子组件名用逗号分隔 */
    layout?: string
    /** 加载中 */
    loading?: boolean
    /** 搜索栏显示状态 */
    showSearchBar?: boolean
    /** 表格列持久化唯一标识（传入时可在无外部监听时直接调用重置接口） */
    tableKey?: string
    /** 是否在列设置弹窗底部展示恢复默认按钮 */
    showResetColumns?: boolean
  }

  const props = withDefaults(defineProps<Props>(), {
    showZebra: true,
    showBorder: true,
    showHeaderBackground: true,
    fullClass: 'art-page-view',
    layout: 'search,refresh,size,fullscreen,columns,settings',
    showSearchBar: undefined,
    tableKey: undefined,
    showResetColumns: true
  })

  const columns = defineModel<ColumnOption[]>('columns', {
    required: false,
    default: () => []
  })

  const emit = defineEmits<{
    (e: 'refresh'): void
    (e: 'search'): void
    (e: 'update:showSearchBar', value: boolean): void
    (e: 'reset-columns'): void
  }>()

  const resettingColumns = ref(false)
  const hasResetColumnsListener = computed(() => {
    const rawProps = instance?.vnode.props as Record<string, unknown> | undefined
    return Boolean(rawProps?.onResetColumns || rawProps?.['onReset-columns'])
  })

  const handleResetColumns = async (): Promise<void> => {
    if (resettingColumns.value) return
    if (!hasResetColumnsListener.value && props.tableKey) {
      resettingColumns.value = true
      try {
        await fetchResetTableColumn(props.tableKey)
      } catch (err) {
        console.warn('[表格列配置] 重置失败', err)
      } finally {
        resettingColumns.value = false
      }
    }
    emit('reset-columns')
  }

  /**
   * 获取列的显示状态
   * 优先使用 visible 字段，如果不存在则使用 checked 字段
   */
  const getColumnVisibility = (col: ColumnOption): boolean => {
    if (col.visible !== undefined) {
      return col.visible
    }
    return col.checked ?? true
  }

  /** 当前已勾选显示列数量 */
  const visibleColumnCount = computed(
    () => columns.value.filter((col) => getColumnVisibility(col)).length
  )

  /**
   * 更新列的显示状态
   * 同时更新 checked 和 visible 字段以保持兼容性
   */
  const updateColumnVisibility = (col: ColumnOption, value: boolean | string | number): void => {
    const boolValue = !!value
    col.checked = boolValue
    col.visible = boolValue
  }

  /** 表格大小选项配置 */
  const tableSizeOptions = [
    { value: TableSizeEnum.SMALL, label: t('table.sizeOptions.small') },
    { value: TableSizeEnum.DEFAULT, label: t('table.sizeOptions.default') },
    { value: TableSizeEnum.LARGE, label: t('table.sizeOptions.large') }
  ]

  const tableStore = useTableStore()
  const { tableSize, isZebra, isBorder, isHeaderBackground } = storeToRefs(tableStore)

  /** 解析 layout 属性，转换为数组 */
  const layoutItems = computed(() => {
    return props.layout.split(',').map((item) => item.trim())
  })

  /**
   * 检查组件是否应该显示
   * @param componentName 组件名称
   * @returns 是否显示
   */
  const shouldShow = (componentName: string) => {
    return layoutItems.value.includes(componentName)
  }

  /**
   * 拖拽移动事件处理 - 防止固定列位置改变
   * @param evt move事件对象
   * @returns 是否允许移动
   */
  const checkColumnMove = (event: any) => {
    // 拖拽进入的目标 DOM 元素
    const toElement = event.related as HTMLElement
    // 如果目标位置是 fixed 列，则不允许移动
    if (toElement && toElement.classList.contains('fixed-column')) {
      return false
    }
    return true
  }

  /** 搜索事件处理 */
  const search = () => {
    // 切换搜索栏显示状态
    emit('update:showSearchBar', !props.showSearchBar)
    emit('search')
  }

  /** 刷新事件处理 */
  const refresh = () => {
    isManualRefresh.value = true
    emit('refresh')
  }

  /**
   * 表格大小变化处理
   * @param command 表格大小枚举值
   */
  const handleTableSizeChange = (command: TableSizeEnum) => {
    useTableStore().setTableSize(command)
  }

  /** 是否手动点击刷新 */
  const isManualRefresh = ref(false)

  /** 加载中 */
  const isFullScreen = ref(false)

  /** 保存原始的 overflow 样式，用于退出全屏时恢复 */
  const originalOverflow = ref('')

  /**
   * 切换全屏状态
   * 进入全屏时会隐藏页面滚动条，退出时恢复原状态
   */
  const toggleFullScreen = () => {
    const el = document.querySelector(`.${props.fullClass}`)
    if (!el) return

    isFullScreen.value = !isFullScreen.value

    if (isFullScreen.value) {
      // 进入全屏：保存原始样式并隐藏滚动条
      originalOverflow.value = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      el.classList.add('el-full-screen')
      tableStore.setIsFullScreen(true)
    } else {
      // 退出全屏：恢复原始样式
      document.body.style.overflow = originalOverflow.value
      el.classList.remove('el-full-screen')
      tableStore.setIsFullScreen(false)
    }
  }

  /**
   * ESC键退出全屏的事件处理器
   * 需要保存引用以便在组件卸载时正确移除监听器
   */
  const handleEscapeKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && isFullScreen.value) {
      toggleFullScreen()
    }
  }

  /** 组件挂载时注册全局事件监听器 */
  onMounted(() => {
    document.addEventListener('keydown', handleEscapeKey)
  })

  /** 组件卸载时清理资源 */
  onUnmounted(() => {
    // 移除事件监听器
    document.removeEventListener('keydown', handleEscapeKey)

    // 如果组件在全屏状态下被卸载，恢复页面滚动状态
    if (isFullScreen.value) {
      document.body.style.overflow = originalOverflow.value
      const el = document.querySelector(`.${props.fullClass}`)
      if (el) {
        el.classList.remove('el-full-screen')
      }
    }
  })
</script>

<style lang="scss" scoped>
  .art-table-header {
    gap: 12px;
    min-height: 32px;

    &__left {
      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }

    &__right {
      flex-shrink: 0;
    }
  }

  @media (width < 640px) {
    .art-table-header.is-empty-left {
      display: none !important;
      min-height: 0;
      margin: 0;
    }
  }

  .button {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    font-size: 16px;
    color: var(--art-gray-700);
    cursor: pointer;
    background-color: var(--art-control-bg, var(--default-box-color));
    border: 1px solid var(--el-border-color);
    border-radius: var(--art-radius-sm, 6px);
    box-shadow: var(--art-shadow-xs, 0 1px 2px 0 rgb(15 23 42 / 5%));
    transition:
      background-color 0.15s cubic-bezier(0.16, 1, 0.3, 1),
      border-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease,
      transform 0.09s ease;

    &:hover {
      color: var(--art-gray-900);
      background-color: var(--art-hover-color);
      border-color: var(--el-border-color-hover);
    }

    &:active {
      transform: translateY(1px);
    }

    &:focus-visible {
      outline: none;
      border-color: var(--el-color-primary);
      box-shadow: var(
        --art-focus-ring,
        0 0 0 3px color-mix(in srgb, var(--el-color-primary) 14%, transparent)
      );
    }

    &.active {
      color: var(--art-primary-text, var(--el-color-primary));
      background-color: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
      border-color: color-mix(in srgb, var(--el-color-primary) 42%, transparent);
      box-shadow: none;

      &:hover {
        color: var(--art-primary-text, var(--el-color-primary));
        background-color: color-mix(in srgb, var(--el-color-primary) 18%, transparent);
        border-color: color-mix(in srgb, var(--el-color-primary) 56%, transparent);
      }
    }
  }

  html.dark .button.active {
    color: var(--art-primary-text, var(--theme-color));
    background-color: color-mix(in srgb, var(--el-color-primary) 16%, transparent);
    border-color: color-mix(
      in srgb,
      var(--art-primary-text, var(--el-color-primary)) 45%,
      transparent
    );

    &:hover {
      color: var(--art-primary-text, var(--theme-color));
      background-color: color-mix(in srgb, var(--el-color-primary) 24%, transparent);
      border-color: color-mix(
        in srgb,
        var(--art-primary-text, var(--el-color-primary)) 60%,
        transparent
      );
    }
  }

  .column-popover {
    &__header {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px 8px;
      margin-bottom: 6px;
      border-bottom: 1px solid var(--default-border);
    }

    &__title {
      font-size: 13px;
      font-weight: 600;
      color: var(--art-gray-900);
    }

    &__count {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--art-gray-500);
    }

    &__footer {
      display: flex;
      justify-content: flex-end;
      padding: 8px 4px 2px;
      margin-top: 6px;
      border-top: 1px solid var(--default-border);
    }
  }

  .column-option {
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 6px;
    border-radius: var(--art-radius-sm, 6px);
    transition: background-color 0.14s ease;

    &:hover {
      background-color: var(--art-hover-color);

      .drag-icon.is-draggable {
        color: var(--art-gray-700);
      }
    }

    .drag-icon {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      margin-right: 6px;
      color: var(--art-gray-400);
      transition: color 0.14s ease;

      &.is-draggable {
        cursor: grab;

        &:active {
          cursor: grabbing;
        }
      }

      &.is-fixed {
        cursor: default;
        opacity: 0.6;
      }
    }

    :deep(.el-checkbox) {
      --el-checkbox-checked-text-color: var(--art-gray-900);

      height: 32px;
      margin-right: 0;

      .el-checkbox__label {
        font-size: 13px;
        font-weight: 400;
        color: var(--art-gray-700);
      }

      &.is-checked .el-checkbox__label {
        color: var(--art-gray-900);
      }
    }
  }

  .settings-popover-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
</style>
