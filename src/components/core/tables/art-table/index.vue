<!-- 表格组件 -->
<!-- 支持：el-table 全部属性、事件、插槽，同官方文档写法 -->
<!-- 扩展功能：分页组件、渲染自定义列、loading、表格全局边框、斑马纹、表格尺寸、表头背景配置 -->
<!-- 获取 ref：默认暴露了 elTableRef 外部通过 ref.value.elTableRef 可以调用 el-table 方法 -->
<template>
  <div class="art-table" :class="{ 'is-empty': isEmpty }" :style="containerHeight">
    <ElTable
      ref="elTableRef"
      v-loading="!!loading && !isFirstLoading"
      v-bind="mergedTableProps"
      @header-dragend="handleHeaderDragend"
      @selection-change="syncSelection"
    >
      <template v-for="col in columns" :key="col.prop || col.type">
        <!-- 渲染全局序号列 -->
        <ElTableColumn v-if="col.type === 'globalIndex'" v-bind="cleanColumnProps(col)">
          <template #default="{ $index }">
            <span>{{ getGlobalIndex($index) }}</span>
          </template>
        </ElTableColumn>

        <!-- 渲染展开行 -->
        <ElTableColumn v-else-if="col.type === 'expand'" v-bind="cleanColumnProps(col)">
          <template #default="{ row }">
            <component :is="col.formatter ? col.formatter(row) : null" />
          </template>
        </ElTableColumn>

        <!-- 渲染普通列 -->
        <ElTableColumn v-else v-bind="cleanColumnProps(col)">
          <template v-if="col.useHeaderSlot && col.prop" #header="headerScope">
            <slot
              :name="col.headerSlotName || `${col.prop}-header`"
              v-bind="{ ...headerScope, prop: col.prop, label: col.label }"
            >
              {{ col.label }}
            </slot>
          </template>
          <template v-if="col.useSlot && col.prop" #default="slotScope">
            <slot
              v-if="shouldRenderSlotScope(slotScope)"
              :name="col.slotName || col.prop"
              v-bind="{
                ...slotScope,
                prop: col.prop,
                value: col.prop ? slotScope.row[col.prop] : undefined
              }"
            />
          </template>
        </ElTableColumn>
      </template>

      <template v-if="$slots.default" #default><slot /></template>

      <template #empty>
        <div
          v-if="isFirstLoading"
          class="art-table-skeleton"
          role="status"
          aria-busy="true"
          :aria-label="label('components.artTable.loading', '正在加载数据...')"
        >
          <div
            v-for="rowIdx in skeletonRowCount"
            :key="rowIdx"
            class="art-table-skeleton__row"
            :class="`is-${size || 'default'}`"
          >
            <span
              v-for="colIdx in skeletonColCount"
              :key="colIdx"
              class="art-table-skeleton__cell"
              :style="{ width: getSkeletonCellWidth(rowIdx, colIdx) }"
            />
          </div>
        </div>
        <div v-else-if="loading"></div>
        <ArtEmptyState
          v-else
          :error="!!errorMessage"
          :scene="!errorMessage && hasActiveFilters ? 'empty-search' : undefined"
          :description="errorMessage || resolvedEmptyText"
        >
          <template v-if="$slots['empty-actions']" #actions>
            <slot name="empty-actions" />
          </template>
          <template v-else-if="errorMessage" #actions>
            <ElButton type="primary" data-gate-action="query" @click="emit('retry')">
              <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
              {{ label('components.artTable.retry', '重新加载') }}
            </ElButton>
          </template>
          <template v-else-if="hasActiveFilters" #actions>
            <ElButton data-gate-action="query" @click="emit('reset-filters')">
              <ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />
              {{ label('components.artTable.resetFilters', '清空筛选') }}
            </ElButton>
          </template>
        </ArtEmptyState>
      </template>
    </ElTable>

    <div
      class="pagination custom-pagination"
      v-if="showPagination"
      :class="mergedPaginationOptions?.align"
      ref="paginationRef"
    >
      <ElPagination
        v-bind="mergedPaginationOptions"
        :total="pagination?.total"
        :disabled="loading"
        :page-size="pagination?.size"
        :current-page="pagination?.current"
        @size-change="handleSizeChange"
        @current-change="handleCurrentChange"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { ref, computed, inject, nextTick, watchEffect, getCurrentInstance, useAttrs } from 'vue'
  import { tableWorkbenchKey } from './workbench'
  import type { TableInstance, TableProps } from 'element-plus'
  import { ElButton } from 'element-plus'
  import { storeToRefs } from 'pinia'
  import { useI18n } from 'vue-i18n'
  import { ColumnOption } from '@/types'
  import { useTableStore } from '@/store/modules/table'
  import { useCommon } from '@/hooks/core/useCommon'
  import { useTableHeight } from '@/hooks/core/useTableHeight'
  import { useResizeObserver, useWindowSize } from '@vueuse/core'
  import { $t } from '@/locales'

  defineOptions({ name: 'ArtTable' })

  const { t, te } = useI18n()
  const label = (key: string, fallback: string) => (te(key) ? t(key) : fallback)

  const { width } = useWindowSize()
  const elTableRef = ref<TableInstance | null>(null)
  const paginationRef = ref<HTMLElement>()
  const tableHeaderRef = ref<HTMLElement>()
  const tableStore = useTableStore()
  const { isBorder, isZebra, tableSize, isFullScreen, isHeaderBackground } = storeToRefs(tableStore)

  /** 分页配置接口 */
  interface PaginationConfig {
    /** 当前页码 */
    current: number
    /** 每页显示条目个数 */
    size: number
    /** 总条目数 */
    total: number
  }

  /** 分页器配置选项接口 */
  interface PaginationOptions {
    /** 每页显示个数选择器的选项列表 */
    pageSizes?: number[]
    /** 分页器的对齐方式 */
    align?: 'left' | 'center' | 'right'
    /** 分页器的布局 */
    layout?: string
    /** 是否显示分页器背景 */
    background?: boolean
    /** 只有一页时是否隐藏分页器 */
    hideOnSinglePage?: boolean
    /** 分页器的大小 */
    size?: 'small' | 'default' | 'large'
    /** 分页器的页码数量 */
    pagerCount?: number
  }

  /** ArtTable 组件的 Props 接口 */
  interface ArtTableProps extends TableProps<Record<string, any>> {
    /** 加载状态 */
    loading?: boolean
    /** 列渲染配置 */
    columns?: ColumnOption[]
    /** 分页状态 */
    pagination?: PaginationConfig
    /** 分页配置 */
    paginationOptions?: PaginationOptions
    /** 空数据表格高度 */
    emptyHeight?: string
    /** 空数据时显示的文本 */
    emptyText?: string
    /** 请求失败时不要把表格画成空数据 */
    errorMessage?: string
    /** 当前是否存在激活的筛选条件（空数据时用于区分筛空与真正无数据并展示清空筛选按钮） */
    hasActiveFilters?: boolean
    /** 是否开启 ArtTableHeader，解决表格高度自适应问题 */
    showTableHeader?: boolean
  }

  const props = withDefaults(defineProps<ArtTableProps>(), {
    columns: () => [],
    fit: true,
    showHeader: true,
    stripe: undefined,
    border: undefined,
    size: undefined,
    emptyHeight: '100%',
    hasActiveFilters: false,
    showTableHeader: true
  })
  const resolvedEmptyText = computed(
    () =>
      props.emptyText ||
      (props.hasActiveFilters
        ? t('components.artTable.noMatches')
        : label('components.artTable.emptyText', '暂无数据'))
  )
  const instance = getCurrentInstance()
  const attrs = useAttrs()
  const workbench = inject(tableWorkbenchKey, null)
  const linked = computed(() => workbench?.ownsData(props.data))

  watchEffect((onCleanup) => {
    const table = elTableRef.value
    if (!workbench || !linked.value || !table) return
    workbench.selectionTable.value = table
    onCleanup(() => {
      if (workbench.selectionTable.value === table) workbench.selectionTable.value = undefined
    })
  })

  const syncSelection = (rows: Record<string, unknown>[]) => {
    if (linked.value && attrs.onSelectionChange !== workbench?.handleSelectionChange) {
      workbench?.handleSelectionChange(rows)
    }
  }

  const handleHeaderDragend = (
    newWidth: number,
    oldWidth: number,
    column: { property?: string },
    event: MouseEvent
  ) => {
    const persist = workbench?.onHeaderDragend
    if (linked.value && persist && instance?.vnode.props?.onHeaderDragend !== persist) {
      persist(newWidth, oldWidth, column)
    }
    emit('header-dragend', newWidth, oldWidth, column, event)
  }

  const LAYOUT = {
    MOBILE: 'prev, pager, next, sizes, jumper, total',
    IPAD: 'prev, pager, next, jumper, total',
    DESKTOP: 'total, prev, pager, next, sizes, jumper'
  }

  const layout = computed(() => {
    if (width.value < 768) {
      return LAYOUT.MOBILE
    } else if (width.value < 1024) {
      return LAYOUT.IPAD
    } else {
      return LAYOUT.DESKTOP
    }
  })

  // 合并分页配置（响应视口宽度切换，不再固化初始快照）
  const mergedPaginationOptions = computed<PaginationOptions>(() => ({
    pageSizes: [10, 20, 30, 50, 100],
    align: 'center',
    background: true,
    layout: layout.value,
    hideOnSinglePage: false,
    size: 'default',
    pagerCount: width.value > 1200 ? 7 : 5,
    ...props.paginationOptions
  }))

  // 边框优先级：props > store
  const border = computed(() => props.border ?? isBorder.value)
  const stripe = computed(() => props.stripe ?? isZebra.value)
  const size = computed(() => props.size ?? tableSize.value)
  const isEmpty = computed(() => !props.data || props.data.length === 0)
  const isFirstLoading = computed(() => !!props.loading && isEmpty.value)
  const skeletonRowCount = 6
  const skeletonColCount = computed(() => {
    const visibleCols = props.columns.filter(
      (c) => c.visible !== false && c.checked !== false
    ).length
    if (visibleCols <= 0) return 6
    return Math.max(4, Math.min(8, visibleCols))
  })
  const SKELETON_WIDTHS = ['58%', '76%', '44%', '68%', '52%', '84%', '62%', '48%']
  const getSkeletonCellWidth = (rowIdx: number, colIdx: number): string =>
    SKELETON_WIDTHS[(rowIdx + colIdx) % SKELETON_WIDTHS.length]

  const paginationHeight = ref(0)
  const tableHeaderHeight = ref(0)

  useResizeObserver(paginationRef, (entries) => {
    const entry = entries[0]
    if (entry) {
      // 使用 requestAnimationFrame 避免 ResizeObserver loop 警告
      requestAnimationFrame(() => {
        paginationHeight.value = entry.contentRect.height
      })
    }
  })

  useResizeObserver(tableHeaderRef, (entries) => {
    const entry = entries[0]
    if (entry) {
      requestAnimationFrame(() => {
        tableHeaderHeight.value = entry.contentRect.height
      })
    }
  })

  const PAGINATION_SPACING = computed(() => (props.showTableHeader ? 12 : 24))

  const { containerHeight } = useTableHeight({
    showTableHeader: computed(() => props.showTableHeader),
    paginationHeight,
    tableHeaderHeight,
    paginationSpacing: PAGINATION_SPACING
  })

  const height = computed(() => {
    if (isFullScreen.value) return '100%'
    if (isEmpty.value && !props.loading) return props.emptyHeight
    if (props.height) return props.height
    return '100%'
  })

  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value
      ? 'var(--art-table-header-bg)'
      : 'var(--default-box-color)',
    ...(props.headerCellStyle || {})
  }))

  // 只有显式传入时才覆盖 ElTable 的原生默认值，避免继承的 Boolean props 把官方默认值冲掉。
  const hasExplicitTableProp = (propName: string): boolean => {
    const rawProps = (instance?.vnode.props || {}) as Record<string, unknown>
    const kebabName = propName.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)
    return propName in rawProps || kebabName in rawProps
  }

  const mergedTableProps = computed(() => ({
    ...attrs,
    ...props,
    height: height.value,
    stripe: stripe.value,
    border: border.value,
    size: size.value,
    headerCellStyle: headerCellStyle.value,
    // Element Plus 默认值为 true，未显式传入时不应被 ArtTable 覆盖成 false。
    selectOnIndeterminate: hasExplicitTableProp('selectOnIndeterminate')
      ? props.selectOnIndeterminate
      : undefined
  }))

  const showPagination = computed(() => props.pagination && !isEmpty.value)

  // Element Plus 在部分场景会先用 $index = -1 进行预渲染。
  // 这对普通展示无影响，但会让 ElForm 错误注册出 lineList.-1.xxx 这类字段。
  const shouldRenderSlotScope = (slotScope: { $index?: number }) => {
    return slotScope.$index === undefined || slotScope.$index >= 0
  }

  const ACTION_PROP_RE = /^(?:operation|action|actions|operate)$/i
  const VISUAL_ONLY_PROP_RE = /^(?:icon|avatar)$/i
  const BADGE_OR_CONTROL_PROP_RE =
    /(?:^|[A-Z_])(?:status|state|enabled|disabled|visible|hidden|active|flag|top|method|level|category|sex|gender|icon|avatar|badge|tag|switch|scopeType|bizTable|hasError)$/i
  const VISUAL_FORMATTER_RE =
    /\b(?:ElTag|ArtDictTag|ArtStatusTag|ArtHttpMethodTag|ElSwitch|ArtSvgIcon|ArtButtonTable|ElButton|ElAvatar|ElImage|statusTag|enabledTag)\b/
  const TIMESTAMP_PROP_RE = /(?:^time$|^timestamp$|^expire$|Time|At|Date|Expire|Timestamp)$/
  const MONO_CODE_PROP_RE = /^(?:ip|uri|url|path|perm|perms|code|cron)$/i
  const MONO_CODE_SUFFIX_RE =
    /(?:Path|Uri|Url|Endpoint|Perm|Perms|Ip|IpAddr|IpAddress|Code|Key|TraceId|RequestId|Cron)$/

  const appendClassName = (base: string | undefined, extra: string): string => {
    if (!base) return extra
    return base.split(/\s+/).includes(extra) ? base : `${base} ${extra}`
  }

  /** 判断是否为操作列、插槽列或标签/开关/徽章/图标格式化列（禁止自动注入 showOverflowTooltip） */
  const isNonTooltipColumn = (col: ColumnOption): boolean => {
    const prop = String(col.prop || '')
    if (ACTION_PROP_RE.test(prop) || VISUAL_ONLY_PROP_RE.test(prop)) return true
    if (col.useSlot) return true
    if (col.formatter) {
      if (BADGE_OR_CONTROL_PROP_RE.test(prop)) return true
      const fnSrc = Function.prototype.toString.call(col.formatter)
      if (VISUAL_FORMATTER_RE.test(fnSrc)) return true
    }
    return false
  }

  // 清理列属性，移除插槽相关的自定义属性，确保它们不会被 ElTableColumn 错误解释
  // 同时统一 1366×768 企业表格基线：序号列 >= 64px、时间列 minWidth >= 176 + tabular-nums、
  // 路径/权限/IP/编码列自动 font-mono-code、标签/开关/操作列永不强注省略提示、窄屏取消 fixed
  const cleanColumnProps = (col: ColumnOption) => {
    const columnProps = { ...col }
    delete columnProps.useHeaderSlot
    delete columnProps.headerSlotName
    delete columnProps.useSlot
    delete columnProps.slotName

    if (columnProps.type === 'index' || columnProps.type === 'globalIndex') {
      const isGlobalIndex = columnProps.type === 'globalIndex'
      const numericWidth = Number(columnProps.width)
      if (!numericWidth || numericWidth < 64) {
        columnProps.width = 64
      }
      if (!columnProps.label || columnProps.label === '#') {
        columnProps.label = $t('table.column.index')
      }
      columnProps.className = appendClassName(columnProps.className, 'tabular-nums')
      if (isGlobalIndex) {
        delete columnProps.type
      }
    } else if (columnProps.prop) {
      const prop = String(columnProps.prop)
      const nonTooltip = isNonTooltipColumn(col)
      if (columnProps.showOverflowTooltip === undefined && !nonTooltip) {
        columnProps.showOverflowTooltip = true
      }
      if (TIMESTAMP_PROP_RE.test(prop)) {
        const numericWidth = Number(columnProps.width)
        const numericMinWidth = Number(columnProps.minWidth)
        if (numericWidth) {
          if (numericWidth >= 120 && numericWidth < 176) {
            columnProps.width = 176
          }
        } else if (!numericMinWidth || numericMinWidth < 176) {
          columnProps.minWidth = 176
        }
        columnProps.className = appendClassName(columnProps.className, 'tabular-nums')
      } else if (!nonTooltip && (MONO_CODE_PROP_RE.test(prop) || MONO_CODE_SUFFIX_RE.test(prop))) {
        columnProps.className = appendClassName(columnProps.className, 'font-mono-code')
      }
    }

    if (width.value < 768) {
      delete columnProps.fixed
    }
    return columnProps
  }

  const handleSizeChange = (val: number) => {
    emit('pagination:size-change', val)
  }

  const handleCurrentChange = (val: number) => {
    emit('pagination:current-change', val)
    scrollToTop()
  }

  const { scrollToTop: scrollPageToTop } = useCommon()

  const scrollToTop = () => {
    nextTick(() => {
      elTableRef.value?.setScrollTop(0)
      scrollPageToTop()
    })
  }

  const getGlobalIndex = (index: number) => {
    if (!props.pagination) return index + 1
    const { current, size } = props.pagination
    return (current - 1) * size + index + 1
  }

  const emit = defineEmits<{
    (e: 'pagination:size-change', val: number): void
    (e: 'pagination:current-change', val: number): void
    (e: 'header-dragend', newWidth: number, oldWidth: number, column: any, event: MouseEvent): void
    (e: 'retry'): void
    (e: 'reset-filters'): void
  }>()

  // 查找并绑定当前表格容器内的表格头部元素（避免多表格 / keep-alive 下全局 ID 冲突）
  const findTableHeader = () => {
    if (!props.showTableHeader) {
      tableHeaderRef.value = undefined
      return
    }

    const host = elTableRef.value?.$el?.closest?.('.el-card__body, .art-table-card, .page-content')
    const tableHeader =
      (host?.querySelector('.art-table-header, #art-table-header') as HTMLElement | null) ||
      document.getElementById('art-table-header')
    tableHeaderRef.value = tableHeader || undefined
  }

  watchEffect(
    () => {
      void props.data?.length
      const shouldShow = props.showTableHeader

      if (shouldShow) {
        nextTick(() => {
          findTableHeader()
        })
      } else {
        tableHeaderRef.value = undefined
      }
    },
    { flush: 'post' }
  )

  defineExpose({
    scrollToTop,
    elTableRef
  })
</script>

<style lang="scss" scoped>
  @use './style';
</style>
