import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useUserStore } from '@/store/modules/user'
import { availableModules } from '@/router/modules/availability'
import {
  formatLastLoginMeta,
  formatTodayDate,
  formatTenantBadge,
  getGreetingKey,
  resolveRoleBadge,
  resolveTenantView,
  type workbenchSummary
} from '../workbenchUtils'

export function useConsoleHeader(overview: ReturnType<typeof workbenchSummary>) {
  const { t, locale } = useI18n()
  const userStore = useUserStore()
  const userInfo = computed(() => userStore.info || {})

  // ===== 顶部语境条 =====
  const displayName = computed(
    () =>
      userInfo.value.nickName || userInfo.value.userName || t('pages.dashboard.console.defaultUser')
  )
  const userHandle = computed(() =>
    userInfo.value.userName && userInfo.value.userName !== displayName.value
      ? `@${userInfo.value.userName}`
      : ''
  )
  const greetingText = computed(() =>
    t(getGreetingKey(new Date().getHours()), { name: displayName.value })
  )
  const roleBadge = computed(() => resolveRoleBadge(userInfo.value.roles))
  const enabledModules = computed(() => {
    const mods: Array<{ key: string; label: string; icon: string }> = []
    const available = availableModules(userInfo.value)
    if (available.ai) {
      mods.push({
        key: 'ai',
        label: t('pages.dashboard.console.moduleAi'),
        icon: 'ri:robot-2-line'
      })
    }
    if (available.gis) {
      mods.push({
        key: 'gis',
        label: t('pages.dashboard.console.moduleGis'),
        icon: 'ri:earth-line'
      })
    }
    if (available.track) {
      mods.push({
        key: 'track',
        label: t('pages.dashboard.console.moduleTrack'),
        icon: 'ri:line-chart-line'
      })
    }
    return mods
  })

  const todayDateText = computed(() => formatTodayDate(locale.value))
  const lastLoginLine = computed(() =>
    formatLastLoginMeta(
      overview.myLastLogin,
      t('pages.dashboard.console.lastLoginPrefix'),
      t('pages.dashboard.console.localhost')
    )
  )
  // 日期始终固定在右侧 .hero-aside，左侧副标题仅承载上次登录信息（加载中保留等高占位避免首帧横跳 CLS）
  const heroSubline = computed(() => lastLoginLine.value || '\u00A0')

  const tenantBadgeText = computed(() => {
    return formatTenantBadge(resolveTenantView(userInfo.value, overview), {
      platformTenant: t('pages.dashboard.console.platformTenant'),
      allTenants: t('pages.dashboard.console.tenantViewAll'),
      unknownTenant: t('pages.dashboard.console.tenantUnknown')
    })
  })

  return {
    displayName,
    userHandle,
    greetingText,
    roleBadge,
    enabledModules,
    todayDateText,
    heroSubline,
    tenantBadgeText
  }
}
