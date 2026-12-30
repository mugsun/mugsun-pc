<!-- 顶栏常驻租户只读标识 -->
<template>
  <ElTooltip v-if="badgeText" :content="tooltipContent" placement="bottom" :show-after="250">
    <span class="art-tenant-badge" :class="`is-${variant}`" data-testid="header-tenant-badge">
      <ArtSvgIcon :icon="badgeIcon" class="shrink-0 text-[13px]" aria-hidden="true" />
      <span class="art-tenant-badge__label truncate">{{ compactText }}</span>
    </span>
  </ElTooltip>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { useUserStore } from '@/store/modules/user'
  import { formatTenantBadge } from '@/views/dashboard/console/workbenchUtils'

  defineOptions({ name: 'ArtTenantBadge' })

  type TenantVariant = 'view-all' | 'platform' | 'tenant'

  const { t, te } = useI18n()
  const label = (key: string, fallback: string): string => (te(key) ? t(key) : fallback)

  const userStore = useUserStore()
  const userInfo = computed(() => userStore.getUserInfo)

  const variant = computed<TenantVariant>(() => {
    if (userInfo.value.tenantViewAll) return 'view-all'
    if (String(userInfo.value.tenantId ?? '').trim() === '000000') return 'platform'
    return 'tenant'
  })

  const badgeIcon = computed(() => {
    if (variant.value === 'view-all') return 'ri:global-line'
    if (variant.value === 'platform') return 'ri:shield-keyhole-line'
    return 'ri:building-line'
  })

  const badgeText = computed(() =>
    formatTenantBadge(
      {
        tenantId: userInfo.value.tenantId,
        tenantName: userInfo.value.tenantName,
        tenantViewAll: userInfo.value.tenantViewAll
      },
      {
        platformTenant: label('pages.dashboard.console.platformTenant', '平台租户'),
        allTenants: label('pages.dashboard.console.tenantViewAll', '全部租户'),
        unknownTenant: label('pages.dashboard.console.tenantUnknown', '租户未知')
      }
    )
  )

  const compactText = computed(() => {
    const id = String(userInfo.value.tenantId ?? '').trim()
    if (variant.value === 'view-all') {
      return label('pages.dashboard.console.tenantViewAll', '全部租户')
    }
    if (id && id !== '000000') {
      return userInfo.value.tenantName?.trim() || id
    }
    return id || badgeText.value
  })

  const tooltipContent = computed(() => {
    const prefix = label('topBar.tenant.currentLabel', '当前租户')
    if (variant.value === 'view-all') {
      return `${prefix}: ${badgeText.value}（${label('topBar.tenant.viewAllHint', '跨租户只读视角')}）`
    }
    if (variant.value === 'platform') {
      return `${prefix}: ${badgeText.value}（${label('topBar.tenant.platformHint', '平台管理视角')}）`
    }
    return `${prefix}: ${badgeText.value}`
  })
</script>

<style scoped lang="scss">
  .art-tenant-badge {
    box-sizing: border-box;
    display: inline-flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
    max-width: 112px;
    height: 24px;
    padding: 0 7px;
    font-size: 11.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    user-select: none;
    border: 1px solid transparent;
    border-radius: 9999px;
  }

  .art-tenant-badge.is-tenant {
    color: var(--el-text-color-regular);
    background: var(--art-surface-subtle, #f8fafc);
    border-color: var(--default-border);
  }

  .art-tenant-badge.is-platform {
    color: #1d4ed8;
    background: #eff6ff;
    border-color: #bfdbfe;
  }

  .art-tenant-badge.is-view-all {
    color: #92400e;
    background: #fef3c7;
    border-color: #fcd34d;
  }

  html.dark .art-tenant-badge.is-tenant {
    color: #cbd5e1;
    background: rgb(255 255 255 / 6%);
    border-color: rgb(255 255 255 / 14%);
  }

  html.dark .art-tenant-badge.is-platform {
    color: #93c5fd;
    background: rgb(59 130 246 / 16%);
    border-color: rgb(147 197 253 / 28%);
  }

  html.dark .art-tenant-badge.is-view-all {
    color: #fde68a;
    background: rgb(120 53 15 / 40%);
    border-color: rgb(245 158 11 / 45%);
  }
</style>
