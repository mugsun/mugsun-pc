<template>
  <div>
    <SectionTitle :title="$t('setting.container.title')" class="mt-12.5" />
    <div class="flex gap-2.5">
      <div
        v-for="option in displayContainerWidthOptions"
        :key="option.value"
        class="flex-cc flex-1 h-16 mt-5 mb-3.5 px-1.5 cursor-pointer !border-2 rounded-lg !text-g-800 whitespace-nowrap"
        :class="{
          'border-theme [&_i]:!text-theme': containerWidth === option.value,
          'border-full-d': containerWidth !== option.value
        }"
        @click="containerHandlers.setWidth(option.value)"
      >
        <ArtSvgIcon :icon="option.icon" class="mr-1.5 text-lg shrink-0" />
        <span class="text-xs sm:text-sm">{{ option.label }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { storeToRefs } from 'pinia'
  import SectionTitle from './SectionTitle.vue'
  import { ContainerWidthEnum } from '@/enums/appEnum'
  import { useSettingStore } from '@/store/modules/setting'
  import { useSettingsConfig } from '../composables/useSettingsConfig'
  import { useSettingsHandlers } from '../composables/useSettingsHandlers'

  const { t, te, locale } = useI18n()
  const settingStore = useSettingStore()
  const { containerWidth } = storeToRefs(settingStore)
  const { containerWidthOptions } = useSettingsConfig()
  const { containerHandlers } = useSettingsHandlers()

  // 在不修改 useSettingsConfig.ts 的前提下补充超宽屏 1600px 黄金内容档
  const displayContainerWidthOptions = computed(() => {
    const base = containerWidthOptions.value
    if (base.some((item) => item.value === ContainerWidthEnum.WIDE)) {
      return base
    }
    const wideOption = {
      value: ContainerWidthEnum.WIDE,
      label: te('setting.container.wide')
        ? t('setting.container.wide')
        : locale.value.startsWith('en')
          ? '1600px'
          : '宽屏 1600',
      icon: 'ri:computer-line'
    }
    const boxedIndex = base.findIndex((item) => item.value === ContainerWidthEnum.BOXED)
    if (boxedIndex === -1) {
      return [...base, wideOption]
    }
    return [...base.slice(0, boxedIndex), wideOption, ...base.slice(boxedIndex)]
  })
</script>
