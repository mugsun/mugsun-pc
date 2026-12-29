<!-- 授权页右上角组件 -->
<template>
  <div
    class="absolute inset-x-0 top-5 z-10 box-border flex-cb px-5 !justify-end max-[1180px]:!justify-between"
  >
    <div v-if="!hideBrand" class="flex-cc !hidden max-[1180px]:!flex">
      <AuthBrandLogo class="icon" />
    </div>

    <div class="flex-cc gap-1">
      <div
        class="color-picker-expandable relative flex-c max-sm:!hidden"
        :class="{ 'is-open': paletteOpen }"
        @keydown.escape="paletteOpen = false"
      >
        <button
          type="button"
          class="btn palette-btn relative z-[2] size-8 shrink-0 rounded-md c-p flex-cc border-0 bg-transparent p-0 text-g-600 transition-colors duration-150 hover:bg-hover-color hover:text-g-900"
          :aria-label="$t('topBar.actions.switchThemeColor')"
          :aria-expanded="paletteOpen"
          @click="paletteOpen = !paletteOpen"
        >
          <ArtSvgIcon icon="ri:palette-line" class="text-[17px] transition-colors duration-150" />
        </button>
        <div
          class="color-dots absolute right-0 rounded-full flex-c gap-2 px-2.5 py-1.5 pr-9 pl-2.5 opacity-0"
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
          class="btn language-btn size-8 shrink-0 rounded-md c-p flex-cc text-g-600 transition-colors duration-150 hover:bg-hover-color hover:text-g-900"
          :aria-label="$t('topBar.actions.switchLanguage')"
        >
          <ArtSvgIcon icon="ri:translate-2" class="text-[17px] transition-colors duration-150" />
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
        class="btn theme-btn size-8 shrink-0 rounded-md c-p flex-cc border-0 bg-transparent p-0 text-g-600 transition-colors duration-150 hover:bg-hover-color hover:text-g-900"
        :aria-label="$t('topBar.actions.switchTheme')"
        @click="themeAnimation"
      >
        <ArtSvgIcon
          :icon="isDark ? 'ri:sun-fill' : 'ri:moon-line'"
          class="text-[17px] transition-colors duration-150"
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
  import { useRouter } from 'vue-router'
  import { languageOptions, setAppLocale } from '@/locales'
  import { loadElementLocale } from '@/locales/element'
  import { setPageTitle } from '@/utils/router'
  import { LanguageEnum } from '@/enums/appEnum'
  import AppConfig from '@/config'

  defineOptions({ name: 'AuthTopBar' })

  withDefaults(
    defineProps<{
      /** 居中卡片模式下隐藏窄屏左上角重复品牌标 */
      hideBrand?: boolean
    }>(),
    { hideBrand: false }
  )

  const settingStore = useSettingStore()
  const userStore = useUserStore()
  const { isDark, systemThemeColor } = storeToRefs(settingStore)
  const { shouldShowThemeToggle, shouldShowLanguage } = useHeaderBar()
  const router = useRouter()
  const { locale } = useI18n()

  const mainColors = AppConfig.systemMainColor
  const color = systemThemeColor // css v-bind 使用
  const paletteOpen = ref(false)

  const changeLanguage = async (lang: LanguageEnum): Promise<void> => {
    if (locale.value === lang) return
    await Promise.all([setAppLocale(lang), loadElementLocale(lang)])
    userStore.setLanguage(lang)
    setPageTitle(router.currentRoute.value)
  }

  const changeThemeColor = (color: string) => {
    paletteOpen.value = false
    if (systemThemeColor.value === color) return
    settingStore.setElementTheme(color)
  }
</script>

<style scoped>
  .color-dots {
    pointer-events: none;
    background-color: var(--el-bg-color-overlay, #fff);
    border: 1px solid var(--default-border);
    box-shadow: var(
      --art-shadow-popover,
      0 4px 16px -2px rgb(15 23 42 / 10%),
      0 2px 6px -1px rgb(15 23 42 / 6%)
    );
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    transform: translateX(10px);
    transition:
      opacity 0.22s ease,
      transform 0.22s ease;
  }

  .color-dot {
    box-shadow: 0 2px 4px rgb(0 0 0 / 15%);
    transform: translateX(18px) scale(0.8);
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    transition-delay: calc(var(--index) * 0.04s);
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
    background-color: var(--el-bg-color-overlay, #1e2330);
    border-color: var(--default-border);
    box-shadow: 0 8px 24px -4px rgb(0 0 0 / 50%);
  }

  .color-picker-expandable:hover .palette-btn :deep(.art-svg-icon),
  .color-picker-expandable.is-open .palette-btn :deep(.art-svg-icon),
  .color-picker-expandable:focus-within .palette-btn :deep(.art-svg-icon) {
    color: v-bind(color);
  }

  @media (prefers-reduced-motion: reduce) {
    .color-dots,
    .color-dot {
      transition: none !important;
    }
  }
</style>
