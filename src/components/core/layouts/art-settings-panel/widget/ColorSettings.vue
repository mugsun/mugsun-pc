<template>
  <div>
    <SectionTitle :title="$t('setting.color.title')" class="mt-8" />
    <div class="grid grid-cols-4 gap-3 justify-items-center py-1">
      <button
        v-for="color in configOptions.mainColors"
        :key="color"
        type="button"
        :aria-label="color"
        :aria-pressed="color === systemThemeColor"
        class="color-swatch flex items-center justify-center size-7 cursor-pointer rounded-full border-0 p-0 transition-transform duration-150 hover:scale-105"
        :class="{ 'is-active': color === systemThemeColor }"
        :style="{
          backgroundColor: color,
          '--swatch-color': color
        }"
        @click="colorHandlers.selectColor(color)"
      >
        <ArtSvgIcon
          icon="ri:check-fill"
          class="text-[14px] !text-white"
          v-show="color === systemThemeColor"
        />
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
  const { systemThemeColor } = storeToRefs(settingStore)
  const { configOptions } = useSettingsConfig()
  const { colorHandlers } = useSettingsHandlers()
</script>

<style lang="scss" scoped>
  .color-swatch {
    box-shadow: inset 0 0 0 1px rgb(15 23 42 / 14%);

    &.is-active {
      box-shadow:
        0 0 0 2px var(--default-box-color),
        0 0 0 4px var(--swatch-color);
    }
  }
</style>
