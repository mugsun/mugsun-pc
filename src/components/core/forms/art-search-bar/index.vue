<!-- 表格搜索组件 -->
<!-- 支持常用表单组件、自定义组件、插槽、校验、隐藏表单项 -->
<!-- 写法同 ElementPlus 官方文档组件，把属性写在 props 里面就可以了 -->
<template>
  <section
    class="art-search-bar art-card-xs"
    :class="{ 'is-expanded': isExpanded }"
    @keydown.capture="rememberOpenPopup"
    @keydown="handleKeydown"
    @compositionstart="composing = true"
    @compositionend="composing = false"
  >
    <ElForm
      ref="formRef"
      :model="modelValue"
      :label-position="labelPosition"
      v-bind="{ ...$attrs }"
      @submit.prevent
    >
      <ElRow :gutter="gutter">
        <ElCol
          v-for="item in visibleFormItems"
          :key="item.key"
          :xs="getColSpan(item.span, 'xs')"
          :sm="getColSpan(item.span, 'sm')"
          :md="getColSpan(item.span, 'md')"
          :lg="getColSpan(item.span, 'lg')"
          :xl="getColSpan(item.span, 'xl')"
        >
          <ElFormItem
            :prop="item.key"
            :label-width="item.label ? item.labelWidth || labelWidth : undefined"
          >
            <template #label v-if="item.label">
              <component v-if="typeof item.label !== 'string'" :is="item.label" />
              <span v-else>{{ item.label }}</span>
            </template>
            <slot :name="item.key" :item="item" :modelValue="modelValue">
              <component
                :is="getComponent(item)"
                :model-value="getFieldValue(item.key)"
                @update:model-value="setFieldValue(item.key, $event)"
                v-bind="getProps(item)"
              >
                <!-- 下拉选择 -->
                <template v-if="item.type === 'select'">
                  <ElOption
                    v-for="(option, index) in getSelectOptions(item)"
                    v-bind="option"
                    :key="typeof option.value === 'object' ? index : String(option.value)"
                  />
                </template>

                <!-- 复选框组 -->
                <template v-if="item.type === 'checkboxgroup'">
                  <ElCheckbox
                    v-for="option in getOptions(item)"
                    v-bind="option"
                    :key="String(option.value)"
                  />
                </template>

                <!-- 单选框组 -->
                <template v-if="item.type === 'radiogroup'">
                  <ElRadio
                    v-for="option in getOptions(item)"
                    v-bind="option"
                    :key="String(option.value)"
                  />
                </template>

                <!-- 动态插槽支持 -->
                <template v-for="(slotFn, slotName) in getSlots(item)" :key="slotName" #[slotName]>
                  <component :is="slotFn" />
                </template>
              </component>
            </slot>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="24" :md="span" :lg="span" :xl="span" class="action-column">
          <div class="action-buttons-wrapper" :style="actionButtonsStyle">
            <div class="form-buttons">
              <ElButton
                v-if="showReset"
                data-gate-action="query"
                class="reset-button"
                @click="handleReset"
                v-ripple
              >
                {{ t('table.searchBar.reset') }}
              </ElButton>
              <ElButton
                v-if="showSearch"
                data-gate-action="query"
                type="primary"
                class="search-button"
                @click="handleSearch"
                v-ripple
                :disabled="disabledSearch"
              >
                {{ t('table.searchBar.search') }}
              </ElButton>
            </div>
            <button
              v-if="shouldShowExpandToggle"
              type="button"
              class="filter-toggle"
              data-gate-ignore="shell"
              :aria-expanded="isExpanded"
              @click="toggleExpand"
            >
              <span>{{ expandToggleText }}</span>
              <ArtSvgIcon icon="ri:arrow-down-s-line" class="icon-wrapper" aria-hidden="true" />
            </button>
          </div>
        </ElCol>
      </ElRow>
    </ElForm>
    <div
      v-if="showActiveChips"
      class="active-filter-chips"
      role="region"
      :aria-label="activeFiltersLabel"
    >
      <span class="active-filter-chips__label">
        {{ t('table.searchBar.activeFilters') }}
        <span class="active-filter-count">{{ activeFilterCount }}</span>
      </span>
      <span v-for="chip in activeChips" :key="chip.key" class="filter-chip">
        <span class="filter-chip__key" :title="chip.label">{{ chip.label }}</span>
        <span v-if="chip.displayValue" class="filter-chip__value" :title="chip.displayValue">
          {{ chip.displayValue }}
        </span>
        <button
          type="button"
          class="filter-chip__close"
          data-gate-action="query"
          :aria-label="t('c6CoreUi.searchBar.remove', { label: chip.label })"
          :disabled="disabledSearch"
          @click="removeChip(chip.key)"
        >
          <ArtSvgIcon icon="ri:close-line" />
        </button>
      </span>
      <ElButton
        link
        type="primary"
        size="small"
        data-gate-action="query"
        class="active-filter-chips__clear"
        @click="handleReset"
      >
        {{ t('table.searchBar.clearAll') }}
      </ElButton>
    </div>
  </section>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import type { Component, VNode, VNodeChild } from 'vue'
  import {
    ElCascader,
    ElCheckbox,
    ElCheckboxGroup,
    ElDatePicker,
    ElInput,
    ElInputTag,
    ElInputNumber,
    ElRadioGroup,
    ElRate,
    ElSelect,
    ElSlider,
    ElSwitch,
    ElTimePicker,
    ElTimeSelect,
    ElTreeSelect,
    type FormInstance
  } from 'element-plus'
  import { calculateResponsiveSpan, type ResponsiveBreakpoint } from '@/utils/form/responsive'
  import {
    buildFilterChips,
    clearFilterField,
    countActiveFilters,
    defaultSanitizeOptions,
    hasOpenSearchPopup,
    restoreSearchDefaults,
    sanitizeSearchOutput,
    shouldIgnoreSearchKey,
    type SanitizeOutputOptions,
    type SearchModel
  } from './searchBarUtils'

  defineOptions({ name: 'ArtSearchBar' })

  const componentMap = {
    input: ElInput, // 输入框
    inputTag: ElInputTag, // 标签输入框
    number: ElInputNumber, // 数字输入框
    select: ElSelect, // 选择器
    switch: ElSwitch, // 开关
    checkbox: ElCheckbox, // 复选框
    checkboxgroup: ElCheckboxGroup, // 复选框组
    radiogroup: ElRadioGroup, // 单选框组
    date: ElDatePicker, // 日期选择器
    daterange: ElDatePicker, // 日期范围选择器
    datetime: ElDatePicker, // 日期时间选择器
    datetimerange: ElDatePicker, // 日期时间范围选择器
    rate: ElRate, // 评分
    slider: ElSlider, // 滑块
    cascader: ElCascader, // 级联选择器
    timepicker: ElTimePicker, // 时间选择器
    timeselect: ElTimeSelect, // 时间选择
    treeselect: ElTreeSelect // 树选择器
  }

  const { width } = useWindowSize()
  const { t, locale } = useI18n()
  const isMobile = computed(() => width.value < 500)

  const formInstance = useTemplateRef<FormInstance>('formRef')

  // 表单项配置
  export interface SearchFormItem {
    /** 表单项的唯一标识 */
    key: string
    /** 表单项的标签文本或自定义渲染函数 */
    label: string | (() => VNode) | Component
    /** 表单项标签的宽度，会覆盖 Form 的 labelWidth */
    labelWidth?: string | number
    /** 表单项类型，支持预定义的组件类型 */
    type?: keyof typeof componentMap | string
    /** 自定义渲染函数或组件，用于渲染自定义组件（优先级高于 type） */
    render?: (() => VNode) | Component
    /** 是否隐藏该表单项 */
    hidden?: boolean
    /** 表单项占据的列宽，基于24格栅格系统 */
    span?: number
    /** 选项数据，用于 select、checkbox-group、radio-group 等 */
    options?: readonly unknown[] | Record<string, unknown>
    /** 传递给表单项组件的属性 */
    props?: Record<string, unknown>
    /** 表单项的插槽配置 */
    slots?: Record<string, (() => VNodeChild) | undefined>
    /** 表单项的占位符文本 */
    placeholder?: string
    /** 更多属性配置请参考 ElementPlus 官方文档 */
  }

  // 表单配置
  interface SearchBarProps {
    /** 表单数据 */
    items: SearchFormItem[]
    /** 每列的宽度（基于 24 格布局） */
    span?: number
    /** 表单控件间隙 */
    gutter?: number
    /** 展开/收起 */
    isExpand?: boolean
    /** 默认是否展开（仅在 showExpand 为 true 且 isExpand 为 false 时生效） */
    defaultExpanded?: boolean
    /** 表单域标签的位置 */
    labelPosition?: 'left' | 'right' | 'top'
    /** 文字宽度 */
    labelWidth?: string | number
    /** 是否需要展示，收起 */
    showExpand?: boolean
    /** 按钮靠左对齐限制（表单项小于等于该值时） */
    buttonLeftLimit?: number
    /** 是否显示重置按钮 */
    showReset?: boolean
    /** 是否显示搜索按钮 */
    showSearch?: boolean
    /** 是否禁用搜索按钮 */
    disabledSearch?: boolean
    /** 搜索时是否清洗空值 */
    sanitizeOutput?: Partial<SanitizeOutputOptions>
  }

  const props = withDefaults(defineProps<SearchBarProps>(), {
    items: () => [],
    span: 6,
    gutter: 12,
    isExpand: false,
    labelPosition: 'right',
    labelWidth: '70px',
    showExpand: true,
    defaultExpanded: false,
    buttonLeftLimit: 2,
    showReset: true,
    showSearch: true,
    disabledSearch: false,
    sanitizeOutput: () => ({})
  })

  interface SearchBarEmits {
    reset: []
    search: [SearchModel]
  }

  const emit = defineEmits<SearchBarEmits>()

  const modelValue = defineModel<SearchModel>({ default: () => ({}) })
  const initialModelValue = restoreSearchDefaults(modelValue.value)
  const isExpanded = ref(props.defaultExpanded)
  const composing = ref(false)

  const rootProps = ['label', 'labelWidth', 'key', 'type', 'hidden', 'span', 'slots']
  const getProps = (item: SearchFormItem): Record<string, unknown> => {
    if (item.props) return item.props
    const fields: Record<string, unknown> = { ...item }
    rootProps.forEach((key) => delete fields[key])
    return fields
  }

  interface FieldOption<Value = string | number | boolean> {
    value: Value
    label?: string | number
    disabled?: boolean
  }

  // ElSelect 支持通过 value-key 绑定对象，而单选与复选组使用标量选项。
  type SelectOption = FieldOption<FieldOption['value'] | object>
  const getSelectOptions = (item: SearchFormItem): SelectOption[] => {
    const options = item.props?.options ?? item.options
    if (!Array.isArray(options)) return []
    return options.filter((entry: unknown): entry is SelectOption => {
      if (!entry || typeof entry !== 'object' || !('value' in entry)) return false
      return (
        entry.value != null &&
        ['string', 'number', 'boolean', 'object'].includes(typeof entry.value)
      )
    })
  }

  const getOptions = (item: SearchFormItem): FieldOption[] =>
    getSelectOptions(item).filter((entry): entry is FieldOption => typeof entry.value !== 'object')

  const getSlots = (item: SearchFormItem) => {
    const slots: Record<string, () => VNodeChild> = {}
    for (const [key, slot] of Object.entries(item.slots ?? {})) {
      if (slot) slots[key] = slot
    }
    return slots
  }

  /**
   * 获取列宽 span 值
   * 根据屏幕尺寸智能降级，避免小屏幕上表单项被压缩过小
   */
  const getColSpan = (itemSpan: number | undefined, breakpoint: ResponsiveBreakpoint): number => {
    return calculateResponsiveSpan(itemSpan, span.value, breakpoint)
  }

  // 搜索表单清空输入时不保留空字符串，避免后续请求携带空字段。
  const normalizeFieldValue = (value: unknown) => {
    return value === '' ? undefined : value
  }

  const getFieldValue = (key: string) => modelValue.value[key]

  const setFieldValue = (key: string, value: unknown) => {
    const normalizedValue = normalizeFieldValue(value)

    if (normalizedValue === undefined) {
      delete modelValue.value[key]
      return
    }

    modelValue.value[key] = normalizedValue
  }

  const getSanitizedOutput = () =>
    sanitizeSearchOutput(modelValue.value, { ...defaultSanitizeOptions, ...props.sanitizeOutput })

  const getComponent = (item: SearchFormItem) => {
    if (item.render) {
      return item.render
    }
    const { type } = item
    return componentMap[type as keyof typeof componentMap] || componentMap['input']
  }

  /**
   * 可见的表单项
   */
  const visibleFormItems = computed(() => {
    const filteredItems = props.items.filter((item) => !item.hidden)
    const shouldShowLess = !props.isExpand && !isExpanded.value
    if (shouldShowLess) {
      const maxItemsPerRow = Math.floor(24 / props.span) - 1
      return filteredItems.slice(0, maxItemsPerRow)
    }
    return filteredItems
  })

  /**
   * 是否应该显示展开/收起按钮
   */
  const shouldShowExpandToggle = computed(() => {
    const filteredItems = props.items.filter((item) => !item.hidden)
    return (
      !props.isExpand && props.showExpand && filteredItems.length > Math.floor(24 / props.span) - 1
    )
  })

  /**
   * 展开/收起按钮文本
   */
  const expandToggleText = computed(() => {
    return isExpanded.value ? t('table.searchBar.collapse') : t('table.searchBar.expand')
  })

  const activeChips = computed(() =>
    buildFilterChips(props.items, getSanitizedOutput(), locale.value)
  )
  const activeFilterCount = computed(() => countActiveFilters(activeChips.value))
  const activeFiltersLabel = computed(() =>
    t('c6CoreUi.searchBar.count', { count: activeFilterCount.value })
  )
  const showActiveChips = computed(
    () => !props.isExpand && !isExpanded.value && activeFilterCount.value > 0
  )

  const removeChip = (key: string) => {
    if (props.disabledSearch) return
    const next = clearFilterField(modelValue.value, key)
    modelValue.value = next
    // 父组件的 v-model 在下一次渲染回传，当前这次查询直接使用新值。
    emit(
      'search',
      sanitizeSearchOutput(next, { ...defaultSanitizeOptions, ...props.sanitizeOutput })
    )
  }

  // 捕获时记录弹层状态，防止子组件先关闭下拉框，冒泡时同一按键又触发搜索或重置。
  const popupKeys = new WeakSet<KeyboardEvent>()
  const rememberOpenPopup = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    if (event.currentTarget instanceof Element && hasOpenSearchPopup(event.currentTarget)) {
      popupKeys.add(event)
    }
  }

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    if (composing.value || shouldIgnoreSearchKey(event, popupKeys.has(event))) return
    if (event.key === 'Enter' ? !props.showSearch || props.disabledSearch : !props.showReset) return
    event.preventDefault()
    if (event.key === 'Enter') handleSearch()
    else handleReset()
  }

  /**
   * 操作按钮样式
   */
  const actionButtonsStyle = computed(() => ({
    'justify-content': isMobile.value
      ? 'flex-end'
      : props.items.filter((item) => !item.hidden).length <= props.buttonLeftLimit
        ? 'flex-start'
        : 'flex-end'
  }))

  /**
   * 切换展开/收起状态
   */
  const toggleExpand = () => {
    isExpanded.value = !isExpanded.value
  }

  /**
   * 处理重置事件
   */
  const handleReset = () => {
    formInstance.value?.resetFields()

    // 恢复初始表单值，保留默认搜索条件而不是简单清空。
    Object.keys(modelValue.value).forEach((key) => {
      delete modelValue.value[key]
    })
    Object.assign(modelValue.value, restoreSearchDefaults(initialModelValue))

    emit('reset')
  }

  /**
   * 处理搜索事件
   */
  const handleSearch = () => {
    // 对外只抛出清洗后的查询参数，避免接口收到空数组/空字符串。
    if (!props.disabledSearch) emit('search', getSanitizedOutput())
  }

  defineExpose({
    ref: formInstance,
    validate: (...args: Parameters<FormInstance['validate']>) =>
      formInstance.value?.validate(...args),
    reset: handleReset,
    // 允许外部在手动组装请求前直接读取清洗后的参数。
    getOutput: getSanitizedOutput
  })

  // 解构 props 以便在模板中直接使用
  const { span, gutter, labelPosition, labelWidth } = toRefs(props)
</script>

<style lang="scss" scoped>
  .art-search-bar {
    padding: 14px 16px 2px;
    border-radius: var(--art-radius-md, 8px) !important;

    :deep(.el-form-item) {
      margin-bottom: 12px;
    }

    :deep(.el-form-item__label) {
      height: var(--art-control-height-md, 32px);
      font-size: 13px;
      font-weight: 500;
      line-height: var(--art-control-height-md, 32px);
      color: var(--art-gray-600);
    }

    .action-column {
      flex: 1;
      max-width: 100%;

      .action-buttons-wrapper {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        justify-content: flex-end;
        min-height: var(--art-control-height-md, 32px);
        margin-bottom: 12px;
      }

      .form-buttons {
        display: flex;
        gap: 8px;
        align-items: center;

        :deep(.el-button + .el-button) {
          margin-left: 0;
        }
      }

      .filter-toggle {
        display: inline-flex;
        gap: 4px;
        align-items: center;
        height: var(--art-control-height-md, 32px);
        padding: 0 6px;
        margin-left: 0;
        font-size: 13px;
        font-weight: 500;
        line-height: 1;
        color: var(--art-primary-text, var(--theme-color));
        cursor: pointer;
        background: transparent;
        border: 0;
        border-radius: var(--art-radius-sm, 6px);
        transition:
          background-color 0.15s ease,
          color 0.15s ease;

        &[aria-expanded='true'] .icon-wrapper {
          transform: rotate(180deg);
        }

        &:focus-visible {
          outline: 2px solid var(--el-color-primary);
        }

        &:hover {
          color: var(--el-color-primary);
          background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        }

        span {
          font-size: 13px;
          font-weight: 500;
          line-height: 1;
          user-select: none;
        }

        .icon-wrapper {
          display: flex;
          align-items: center;
          font-size: 12px;
          transition: transform 0.18s ease;
        }
      }
    }
  }

  html.dark .art-search-bar .action-column .filter-toggle:hover {
    background-color: color-mix(
      in srgb,
      var(--art-primary-text, var(--theme-color)) 16%,
      transparent
    );
  }

  .active-filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    align-items: center;
    padding: 0 0 10px;
    font-size: 12px;

    &__label {
      color: var(--art-gray-500);
      white-space: nowrap;
    }

    &__clear {
      height: 22px;
      padding: 0 4px;
      font-size: 12px;
    }
  }

  .active-filter-count {
    display: inline-block;
    min-width: 20px;
    padding: 0 5px;
    font-weight: 600;
    line-height: 20px;
    color: var(--el-color-primary);
    text-align: center;
    background-color: var(--el-color-primary-light-9);
    border-radius: 10px;
  }

  .filter-chip {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    max-width: min(100%, 280px);
    height: 24px;
    padding: 0 4px 0 8px;
    color: var(--art-gray-800);
    background-color: var(--el-fill-color-light);
    border: 1px solid var(--default-border);
    border-radius: 999px;

    &__key {
      max-width: 55%;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--art-gray-500);
      white-space: nowrap;
    }

    &__value {
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 500;
      white-space: nowrap;
    }

    &__close {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      padding: 0;
      font-size: 12px;
      color: var(--art-gray-500);
      cursor: pointer;
      background: transparent;
      border: 0;
      border-radius: 50%;
      transition:
        background-color 0.14s ease,
        color 0.14s ease;

      &:hover {
        color: var(--art-gray-900);
        background-color: var(--el-fill-color-darker);
      }

      &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 1px;
      }
    }
  }

  // 响应式优化
  @media (width <= 768px) {
    .art-search-bar {
      padding: 14px 14px 2px;

      .action-column {
        .action-buttons-wrapper {
          flex-direction: column;
          gap: 8px;
          align-items: stretch;

          .form-buttons {
            justify-content: center;
          }

          .filter-toggle {
            justify-content: center;
          }
        }
      }
    }
  }
</style>
