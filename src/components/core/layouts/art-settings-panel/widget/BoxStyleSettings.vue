<template>
  <div>
    <SectionTitle :title="$t('setting.box.title')" class="mt-8" />
    <div
      class="box-border grid grid-cols-2 gap-1 p-1 mt-4 rounded-lg bg-[var(--art-surface-subtle)] border border-[var(--default-border)]"
    >
      <button
        v-for="option in boxStyleOptions"
        :key="option.value"
        type="button"
        :aria-pressed="isActive(option.type)"
        class="h-8 flex-cc text-[13px] text-center c-p select-none rounded-md border-0 transition-all duration-150"
        :class="
          isActive(option.type)
            ? 'font-medium text-g-900 bg-[var(--default-box-color)] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-g-300 dark:!text-white dark:shadow-[0_1px_2px_rgba(0,0,0,0.35)]'
            : 'font-normal bg-transparent text-g-600 hover:text-g-900'
        "
        @click="boxStyleHandlers.setBoxMode(option.type)"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import SectionTitle from './SectionTitle.vue'
  import { useSettingStore } from '@/store/modules/setting'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsHandlers } from '../composables/useSettingsHandlers'
  import { storeToRefs } from 'pinia'

  const settingStore = useSettingStore()
  const { boxBorderMode } = storeToRefs(settingStore)
  const { boxStyleOptions } = useSettingsConfig()
  const { boxStyleHandlers } = useSettingsHandlers()

  // 判断当前选项是否激活
  const isActive = (type: 'border-mode' | 'shadow-mode') => {
    return type === 'border-mode' ? boxBorderMode.value : !boxBorderMode.value
  }
</script>
