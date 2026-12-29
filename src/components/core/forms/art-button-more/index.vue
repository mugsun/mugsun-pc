<!-- 更多按钮 -->
<template>
  <div v-if="hasAnyAuthItem" class="art-button-more">
    <ElDropdown trigger="click">
      <button
        type="button"
        class="art-button-more__trigger"
        :class="{ 'has-label': !!text }"
        :aria-label="text || t('common.more')"
        :title="text || t('common.more')"
        data-gate-ignore="shell"
      >
        <ArtSvgIcon icon="ri:more-2-fill" class="art-button-more__icon" />
        <span v-if="text" class="art-button-more__label">{{ text }}</span>
      </button>
      <template #dropdown>
        <ElDropdownMenu>
          <template v-for="item in list" :key="item.key">
            <ElDropdownItem
              v-if="!item.auth || hasAuth(item.auth)"
              :disabled="item.disabled"
              @click="handleClick(item)"
            >
              <div class="art-button-more__item" :style="{ color: item.color }">
                <ArtSvgIcon
                  v-if="item.icon"
                  :icon="item.icon"
                  class="art-button-more__item-icon"
                  :style="{ color: item.iconColor || item.color }"
                />
                <span>{{ item.label }}</span>
              </div>
            </ElDropdownItem>
          </template>
        </ElDropdownMenu>
      </template>
    </ElDropdown>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useAuth } from '@/hooks/core/useAuth'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  defineOptions({ name: 'ArtButtonMore' })

  const { t } = useI18n()
  const { hasAuth } = useAuth()

  export interface ButtonMoreItem {
    /** 按钮标识，可用于点击事件 */
    key: string | number
    /** 按钮文本 */
    label: string
    /** 是否禁用 */
    disabled?: boolean
    /** 权限标识 */
    auth?: string
    /** 图标组件 */
    icon?: string
    /** 文本颜色 */
    color?: string
    /** 图标颜色（优先级高于 color） */
    iconColor?: string
  }

  interface Props {
    /** 下拉项列表 */
    list: ButtonMoreItem[]
    /** 整体权限控制 */
    auth?: string
    /** 可选文案（传入后展示与行操作按钮一致的图标+文案形态） */
    text?: string
  }

  const props = withDefaults(defineProps<Props>(), {
    text: ''
  })

  // 检查是否有任何有权限的 item
  const hasAnyAuthItem = computed(() => {
    return props.list.some((item) => !item.auth || hasAuth(item.auth))
  })

  const emit = defineEmits<{
    (e: 'click', item: ButtonMoreItem): void
  }>()

  const handleClick = (item: ButtonMoreItem) => {
    emit('click', item)
  }
</script>

<style lang="scss" scoped>
  .art-button-more {
    display: inline-flex;
    align-items: center;
    vertical-align: middle;

    &__trigger {
      box-sizing: border-box;
      display: inline-flex;
      gap: 4px;
      align-items: center;
      justify-content: center;
      min-width: 26px;
      height: 26px;
      padding: 0 6px;
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
      vertical-align: middle;
      color: var(--art-gray-600);
      white-space: nowrap;
      cursor: pointer;
      background: transparent;
      border: none;
      border-radius: 5px;
      transition:
        background-color 0.15s cubic-bezier(0.16, 1, 0.3, 1),
        color 0.15s ease,
        transform 0.09s ease;

      &:hover {
        color: var(--art-gray-900);
        background-color: var(--art-hover-color);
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

      &.has-label {
        color: var(--art-primary-text, var(--el-color-primary));

        &:hover {
          color: var(--art-primary-text, var(--el-color-primary));
          background-color: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
        }
      }
    }

    &__icon {
      flex-shrink: 0;
      font-size: 14px;
    }

    &__label {
      line-height: 1;
    }

    &__item {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      font-size: 13px;
    }

    &__item-icon {
      flex-shrink: 0;
      font-size: 14px;
    }
  }

  html.dark .art-button-more__trigger.has-label {
    color: var(--art-primary-text, var(--theme-color));

    &:hover {
      color: var(--art-primary-text, var(--theme-color));
      background-color: color-mix(
        in srgb,
        var(--art-primary-text, var(--theme-color)) 16%,
        transparent
      );
    }
  }
</style>
