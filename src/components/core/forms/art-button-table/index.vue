<!-- 表格行操作按钮（统一图标+文案精装交互态，消除图标方块与文字链接混搭割裂） -->
<template>
  <button
    type="button"
    :aria-label="resolvedAriaLabel"
    :title="resolvedAriaLabel"
    :data-gate-action="resolvedGateAction"
    class="art-table-action"
    :class="[variantClass, { 'is-icon-only': !displayText }, iconClass]"
    :style="customStyle"
    @click="handleClick"
  >
    <ArtSvgIcon v-if="iconContent" :icon="iconContent" class="art-table-action__icon" />
    <span v-if="displayText" class="art-table-action__label">{{ displayText }}</span>
  </button>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  defineOptions({ name: 'ArtButtonTable' })

  const { t } = useI18n()

  type GateAction =
    | 'query'
    | 'create'
    | 'edit'
    | 'delete'
    | 'toggle'
    | 'export'
    | 'import'
    | 'special'

  interface Props {
    /** 按钮类型 */
    type?: 'add' | 'edit' | 'delete' | 'more' | 'view'
    /** 显式按钮文案（默认按 type 派生短文案：编辑/删除/详情/新增） */
    text?: string
    /** 仅显示图标（极窄场景可选） */
    iconOnly?: boolean
    /** 按钮图标 */
    icon?: string
    /** 按钮样式类 */
    iconClass?: string
    /** icon 颜色 */
    iconColor?: string
    /** 按钮背景色 */
    buttonBgColor?: string
    /** 无障碍标签（读屏/门禁识别） */
    ariaLabel?: string
    /** 显式交互门禁原型（默认根据 type 推导） */
    gateAction?: GateAction
  }

  const props = withDefaults(defineProps<Props>(), {
    iconOnly: false
  })

  const emit = defineEmits<{
    (e: 'click'): void
  }>()

  const defaultButtons = {
    add: { icon: 'ri:add-line', variant: 'is-primary', action: 'create' as GateAction },
    edit: { icon: 'ri:edit-line', variant: 'is-primary', action: 'edit' as GateAction },
    delete: { icon: 'ri:delete-bin-line', variant: 'is-danger', action: 'delete' as GateAction },
    view: { icon: 'ri:eye-line', variant: 'is-primary', action: 'query' as GateAction },
    more: { icon: 'ri:more-2-fill', variant: 'is-neutral', action: 'query' as GateAction }
  } as const

  const iconContent = computed(() => {
    return props.icon || (props.type ? defaultButtons[props.type]?.icon : '') || ''
  })

  const variantClass = computed(() => {
    return props.type ? defaultButtons[props.type]?.variant : 'is-primary'
  })

  const resolvedGateAction = computed<GateAction>(() => {
    if (props.gateAction) return props.gateAction
    return props.type ? defaultButtons[props.type].action : 'query'
  })

  const shortTypeLabel = computed(() => {
    switch (props.type) {
      case 'add':
        return t('common.add')
      case 'edit':
        return t('common.edit')
      case 'delete':
        return t('common.delete')
      case 'view':
        return t('common.detail')
      case 'more':
        return t('common.more')
      default:
        return ''
    }
  })

  const displayText = computed(() => {
    if (props.iconOnly) return ''
    return props.text ?? shortTypeLabel.value
  })

  const resolvedAriaLabel = computed(() => {
    return props.ariaLabel || displayText.value || t('table.column.operation')
  })

  const customStyle = computed(() => {
    const s: Record<string, string> = {}
    if (props.buttonBgColor) s.backgroundColor = props.buttonBgColor
    if (props.iconColor) s.color = props.iconColor
    return s
  })

  const handleClick = () => {
    emit('click')
  }
</script>

<style lang="scss" scoped>
  .art-table-action {
    box-sizing: border-box;
    display: inline-flex;
    gap: 4px;
    align-items: center;
    justify-content: center;
    height: 26px;
    padding: 0 6px;
    margin: 0;
    font-size: 13px;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    vertical-align: middle;
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 5px;
    transition:
      background-color 0.15s cubic-bezier(0.16, 1, 0.3, 1),
      color 0.15s ease,
      transform 0.09s ease;

    &.is-icon-only {
      width: 26px;
      padding: 0;
    }

    & + .art-table-action {
      margin-left: 4px;
    }

    &__icon {
      flex-shrink: 0;
      font-size: 14px;
    }

    &__label {
      line-height: 1;
    }

    &:active {
      transform: translateY(1px);
    }

    &:focus-visible {
      outline: none;
      box-shadow: var(
        --art-focus-ring,
        0 0 0 2px color-mix(in srgb, var(--el-color-primary) 24%, transparent)
      );
    }

    &.is-primary {
      color: var(--art-primary-text, var(--el-color-primary));

      &:hover {
        background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
      }
    }

    &.is-danger {
      color: var(--el-color-danger);

      &:hover {
        background-color: color-mix(in srgb, var(--el-color-danger) 10%, transparent);
      }
    }

    &.is-neutral {
      color: var(--art-gray-600);

      &:hover {
        color: var(--art-gray-900);
        background-color: var(--art-hover-color);
      }
    }
  }

  [style*='gap'] > .art-table-action + .art-table-action,
  [class*='gap-'] > .art-table-action + .art-table-action {
    margin-left: 0;
  }

  html.dark .art-table-action {
    &.is-primary {
      color: var(--art-primary-text, var(--theme-color));

      &:hover {
        background-color: color-mix(
          in srgb,
          var(--art-primary-text, var(--theme-color)) 16%,
          transparent
        );
      }
    }

    &.is-danger {
      color: var(--el-color-danger, #f87171);

      &:hover {
        background-color: color-mix(in srgb, var(--el-color-danger, #f87171) 16%, transparent);
      }
    }
  }
</style>
