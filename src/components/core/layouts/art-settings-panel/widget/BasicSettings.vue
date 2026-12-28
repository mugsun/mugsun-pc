<template>
  <div>
    <SectionTitle :title="$t('setting.basics.title')" class="mt-10" />
    <template v-for="config in basicSettingsConfig" :key="config.key">
      <div
        v-if="config.key === 'watermarkVisible'"
        class="flex-cb mb-4 last:mb-2"
        :class="{ 'mobile-hide': config.mobileHide }"
      >
        <span class="text-sm">{{ config.label }}</span>
        <ElTooltip
          :disabled="!watermarkLocked"
          :content="$t('setting.basics.list.watermarkLockedTip')"
          placement="left"
        >
          <span class="inline-flex">
            <ElSwitch
              :model-value="watermarkVisible"
              :disabled="watermarkLocked"
              @change="handleSettingChange(config.handler, $event)"
            />
          </span>
        </ElTooltip>
      </div>
      <SettingItem
        v-else
        :config="config"
        :model-value="getSettingValue(config.key)"
        @change="handleSettingChange(config.handler, $event)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
  import SectionTitle from './SectionTitle.vue'
  import SettingItem from './SettingItem.vue'
  import { useSettingStore } from '@/store/modules/setting'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsHandlers } from '../composables/useSettingsHandlers'
  import { storeToRefs } from 'pinia'

  const settingStore = useSettingStore()
  const { basicSettingsConfig } = useSettingsConfig()
  const { basicHandlers } = useSettingsHandlers()

  // 获取store的响应式状态
  const {
    uniqueOpened,
    showMenuButton,
    showFastEnter,
    showRefreshButton,
    showCrumbs,
    showWorkTab,
    showLanguage,
    showNprogress,
    colorWeak,
    watermarkVisible,
    watermarkLocked,
    menuOpenWidth,
    tabStyle,
    pageTransition,
    customRadius
  } = storeToRefs(settingStore)

  // 创建设置值映射
  const settingValueMap = {
    uniqueOpened,
    showMenuButton,
    showFastEnter,
    showRefreshButton,
    showCrumbs,
    showWorkTab,
    showLanguage,
    showNprogress,
    colorWeak,
    watermarkVisible,
    watermarkLocked,
    menuOpenWidth,
    tabStyle,
    pageTransition,
    customRadius
  }

  // 获取设置值的方法
  const getSettingValue = (key: string) => {
    const settingRef = settingValueMap[key as keyof typeof settingValueMap]
    return settingRef?.value ?? null
  }

  // 统一的设置变更处理
  const handleSettingChange = (handlerName: string, value: any) => {
    const handler = (basicHandlers as any)[handlerName]
    if (typeof handler === 'function') {
      handler(value)
    } else {
      console.warn(`Handler "${handlerName}" not found in basicHandlers`)
    }
  }
</script>
