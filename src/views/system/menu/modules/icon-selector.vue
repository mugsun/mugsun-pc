<!-- 菜单图标选择器：常用 ri 图标网格 + 名称搜索 + 预览 -->
<!-- 值为 Iconify 图标名（如 ri:user-line），与路由 meta.icon、侧边栏渲染同体系 -->
<template>
  <ElPopover
    v-model:visible="visible"
    trigger="click"
    width="372"
    popper-class="icon-selector-popper"
  >
    <template #reference>
      <ElInput
        :model-value="modelValue"
        readonly
        :placeholder="$t('pages.system.menu.iconSelector.placeholder')"
        clearable
        @clear="handleClear"
      >
        <template #prefix>
          <ArtSvgIcon v-if="modelValue" :icon="modelValue" />
        </template>
      </ElInput>
    </template>
    <ElInput
      v-model="keyword"
      :placeholder="$t('pages.system.menu.iconSelector.search')"
      clearable
      class="icon-search"
    >
      <template #prefix>
        <ArtSvgIcon icon="ri:search-line" class="icon-search-prefix" />
      </template>
    </ElInput>
    <div class="icon-grid">
      <button
        v-for="icon in filteredIcons"
        :key="icon"
        type="button"
        data-gate-ignore="shell"
        class="icon-cell"
        :class="{ 'is-active': icon === modelValue }"
        :data-icon="icon"
        :title="icon"
        :aria-label="icon"
        @click="handleSelect(icon)"
      >
        <ArtSvgIcon :icon="icon" />
      </button>
      <div v-if="!filteredIcons.length" class="icon-empty">
        {{ $t('pages.system.menu.iconSelector.empty') }}
      </div>
    </div>
  </ElPopover>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'

  interface Props {
    modelValue?: string
  }

  interface Emits {
    (e: 'update:modelValue', value: string): void
  }

  defineProps<Props>()
  const emit = defineEmits<Emits>()

  const visible = ref(false)
  const keyword = ref('')

  // 常用图标集：项目路由在用的 ri 图标 + 后台管理高频图标（Iconify 按名渲染，不引新依赖）
  const ICONS: string[] = [
    'ri:dashboard-line',
    'ri:home-line',
    'ri:home-2-line',
    'ri:apps-2-line',
    'ri:menu-line',
    'ri:user-line',
    'ri:user-3-line',
    'ri:user-add-line',
    'ri:user-settings-line',
    'ri:team-line',
    'ri:group-line',
    'ri:contacts-book-line',
    'ri:organization-chart',
    'ri:building-line',
    'ri:community-line',
    'ri:shield-keyhole-line',
    'ri:lock-line',
    'ri:key-2-line',
    'ri:settings-3-line',
    'ri:mail-settings-line',
    'ri:tools-line',
    'ri:terminal-box-line',
    'ri:code-box-line',
    'ri:git-branch-line',
    'ri:database-2-line',
    'ri:node-tree',
    'ri:table-line',
    'ri:file-list-3-line',
    'ri:file-edit-line',
    'ri:folder-2-line',
    'ri:book-2-line',
    'ri:book-marked-line',
    'ri:question-line',
    'ri:mail-line',
    'ri:mail-open-line',
    'ri:message-2-line',
    'ri:notification-2-line',
    'ri:feedback-line',
    'ri:send-plane-line',
    'ri:cloud-line',
    'ri:inbox-archive-line',
    'ri:task-line',
    'ri:timer-line',
    'ri:history-line',
    'ri:calendar-line',
    'ri:bar-chart-2-line',
    'ri:line-chart-line',
    'ri:computer-line',
    'ri:device-line',
    'ri:map-pin-line',
    'ri:global-line',
    'ri:link',
    'ri:external-link-line',
    'ri:price-tag-3-line',
    'ri:star-line',
    'ri:flag-line',
    'ri:eye-line',
    'ri:search-line',
    'ri:add-line',
    'ri:edit-line',
    'ri:delete-bin-line',
    'ri:save-line',
    'ri:download-line',
    'ri:upload-line',
    'ri:printer-line',
    'ri:image-line',
    'ri:shopping-cart-line',
    'ri:bank-card-line',
    'ri:wallet-line',
    'ri:error-warning-line'
  ]

  const filteredIcons = computed(() => {
    const kw = keyword.value.trim().toLowerCase()
    if (!kw) return ICONS
    return ICONS.filter((icon) => icon.toLowerCase().includes(kw))
  })

  const handleSelect = (icon: string): void => {
    emit('update:modelValue', icon)
    visible.value = false
  }

  const handleClear = (): void => {
    emit('update:modelValue', '')
  }
</script>

<!-- popper 挂载在 body，scoped 够不到，统一以 popper-class 限定作用域防污染 -->
<style>
  .icon-selector-popper .icon-search {
    margin-bottom: 10px;
  }

  .icon-selector-popper .icon-search-prefix {
    font-size: 14px;
    color: var(--art-gray-500);
  }

  /* 精确行高倍率（5 行 × 38px + 4 × 4px 间距 + 4px 上下内边距 = 210px），杜绝底部半行裁切 */
  .icon-selector-popper .icon-grid {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    grid-auto-rows: 38px;
    gap: 4px;
    align-content: start;
    max-height: 210px;
    padding: 2px 4px 2px 2px;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .icon-selector-popper .icon-cell {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 38px;
    padding: 0;
    font-size: 19px;
    color: var(--art-gray-700);
    cursor: pointer;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--art-radius-sm, 6px);
    transition:
      background-color 0.14s ease,
      border-color 0.14s ease,
      color 0.14s ease;
  }

  .icon-selector-popper .icon-cell:hover {
    color: var(--art-gray-900);
    background-color: var(--art-hover-color);
    border-color: var(--el-border-color-hover);
  }

  .icon-selector-popper .icon-cell:focus-visible {
    border-color: var(--el-color-primary);
    outline: none;
    box-shadow: var(--art-focus-ring);
  }

  .icon-selector-popper .icon-cell.is-active {
    color: var(--art-primary-text, var(--el-color-primary));
    background-color: var(--art-el-active-color);
    border-color: color-mix(
      in srgb,
      var(--art-primary-text, var(--el-color-primary)) 45%,
      transparent
    );
  }

  .icon-selector-popper .icon-cell.is-active:hover {
    color: var(--art-primary-text, var(--el-color-primary));
    background-color: var(--art-el-active-color);
    border-color: var(--art-primary-text, var(--el-color-primary));
  }

  .icon-selector-popper .icon-empty {
    grid-column: 1 / -1;
    padding: 24px 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }
</style>
