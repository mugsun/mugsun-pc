<!-- 授权页右上角组件 -->
<template>
  <div
    class="absolute w-full flex-cb top-4.5 z-10 flex-c !justify-end max-[1180px]:!justify-between"
  >
    <div class="flex-cc !hidden max-[1180px]:!flex ml-2 max-sm:ml-6">
      <AuthBrandLogo class="icon" />
    </div>

    <div class="flex-cc gap-1.5 mr-2 max-sm:mr-5">
      <div
        class="color-picker-expandable relative flex-c max-sm:!hidden"
        :class="{ 'is-open': paletteOpen }"
        @keydown.escape="paletteOpen = false"
      >
        <button
          type="button"
          class="btn palette-btn relative z-[2] h-8 w-8 c-p flex-cc tad-300 border-0 bg-transparent p-0"
          :aria-label="$t('topBar.actions.switchThemeColor')"
          :aria-expanded="paletteOpen"
          @click="paletteOpen = !paletteOpen"
        >
          <ArtSvgIcon
            icon="ri:palette-line"
            class="text-xl text-g-800 transition-colors duration-300"
          />
        </button>
        <div
          class="color-dots absolute right-0 rounded-full flex-c gap-2 rounded-5 px-2.5 py-2 pr-9 pl-2.5 opacity-0"
        >
          <button
            v-for="(color, index) in mainColors"
            :key="color"
            type="button"
            class="color-dot relative size-5 c-p flex-cc rounded-full opacity-0 border-0 p-0"
            :class="{ active: color === systemThemeColor }"
            :style="{ background: color, '--index': index }"
            :tabindex="paletteOpen ? 0 : -1"
            :aria-label="color"
            :aria-pressed="color === systemThemeColor"
            @click="changeThemeColor(color)"
          >
            <ArtSvgIcon v-if="color === systemThemeColor" icon="ri:check-fill" class="text-white" />
          </button>
        </div>
      </div>
      <ElDropdown
        v-if="shouldShowLanguage"
        @command="changeLanguage"
        popper-class="langDropDownStyle"
      >
        <div
          class="btn language-btn h-8 w-8 c-p flex-cc tad-300"
          :aria-label="$t('topBar.actions.switchLanguage')"
        >
          <ArtSvgIcon
            icon="ri:translate-2"
            class="text-[19px] text-g-800 transition-colors duration-300"
          />
        </div>
        <template #dropdown>
          <ElDropdownMenu>
            <div v-for="lang in languageOptions" :key="lang.value" class="lang-btn-item">
              <ElDropdownItem
                :command="lang.value"
                :class="{ 'is-selected': locale === lang.value }"
              >
                <span class="menu-txt">{{ lang.label }}</span>
                <ArtSvgIcon icon="ri:check-fill" class="text-base" v-if="locale === lang.value" />
              </ElDropdownItem>
            </div>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <button
        v-if="shouldShowThemeToggle"
        type="button"
        class="btn theme-btn h-8 w-8 c-p flex-cc tad-300 border-0 bg-transparent p-0"
        :aria-label="$t('topBar.actions.switchTheme')"
        @click="themeAnimation"
      >
        <ArtSvgIcon
          :icon="isDark ? 'ri:sun-fill' : 'ri:moon-line'"
          class="text-xl text-g-800 transition-colors duration-300"
        />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
  import AuthBrandLogo from './AuthBrandLogo.vue'
  import { useI18n } from 'vue-i18n'
  import { useSettingStore } from '@/store/modules/setting'
  import { useUserStore } from '@/store/modules/user'
  import { useHeaderBar } from '@/hooks/core/useHeaderBar'
  import { themeAnimation } from '@/utils/ui/animation'
  import { languageOptions } from '@/locales'
  import { LanguageEnum } from '@/enums/appEnum'
  import AppConfig from '@/config'

  defineOptions({ name: 'AuthTopBar' })

  const settingStore = useSettingStore()
  const userStore = useUserStore()
  const { isDark, systemThemeColor } = storeToRefs(settingStore)
  const { shouldShowThemeToggle, shouldShowLanguage } = useHeaderBar()
  const { locale } = useI18n()

  const mainColors = AppConfig.systemMainColor
  const color = systemThemeColor // css v-bind 使用
  const paletteOpen = ref(false)

  const changeLanguage = (lang: LanguageEnum) => {
    if (locale.value === lang) return
    locale.value = lang
    userStore.setLanguage(lang)
  }

  const changeThemeColor = (color: string) => {
    paletteOpen.value = false
    if (systemThemeColor.value === color) return
    settingStore.setElementTheme(color)
    settingStore.reload()
  }
</script>

<style scoped>
  .color-dots {
    pointer-events: none;
    backdrop-filter: blur(10px);
    box-shadow: 0 2px 12px var(--art-gray-300);
    transition:
      opacity 0.3s ease,
      transform 0.3s ease;
    transform: translateX(10px);
  }

  .color-dot {
    box-shadow: 0 2px 4px rgb(0 0 0 / 15%);
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    transition-delay: calc(var(--index) * 0.05s);
    transform: translateX(20px) scale(0.8);
  }

  .color-dot:hover {
    box-shadow: 0 4px 8px rgb(0 0 0 / 20%);
    transform: translateX(0) scale(1.1);
  }

  .color-dot:focus-visible {
    outline: 2px solid var(--theme-color);
    outline-offset: 2px;
  }

  .color-picker-expandable:hover .color-dots,
  .color-picker-expandable.is-open .color-dots {
    pointer-events: auto;
    opacity: 1;
    transform: translateX(0);
  }

  .color-picker-expandable:hover .color-dot,
  .color-picker-expandable.is-open .color-dot {
    opacity: 1;
    transform: translateX(0) scale(1);
  }

  .dark .color-dots {
    background-color: var(--art-gray-200);
    box-shadow: none;
  }

  .color-picker-expandable:hover .palette-btn :deep(.art-svg-icon),
  .color-picker-expandable.is-open .palette-btn :deep(.art-svg-icon),
  .color-picker-expandable:focus-within .palette-btn :deep(.art-svg-icon) {
    color: v-bind(color);
  }
</style>
