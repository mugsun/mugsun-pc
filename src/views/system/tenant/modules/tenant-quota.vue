<template>
  <ElTooltip :content="description" placement="top">
    <div class="quota" tabindex="0" :aria-label="description">
      <span v-if="health.limit === null">∞</span>
      <template v-else>
        <span>{{ health.used == null ? '≤ ' : health.used + '/' }}{{ health.limit }}</span>
        <ElProgress
          v-if="health.percent !== null"
          :percentage="health.percent"
          :show-text="false"
          :status="
            health.status === 'danger'
              ? 'exception'
              : health.status === 'warning'
                ? 'warning'
                : 'success'
          "
          :stroke-width="4"
        />
        <div v-else class="quota-unknown" aria-hidden="true" />
      </template>
    </div>
  </ElTooltip>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { quotaHealth, type TenantQuota } from './tenantHealthUtils'

  const props = defineProps<{ row: TenantQuota }>()
  const { t } = useI18n()
  const health = computed(() => quotaHealth(props.row))
  const description = computed(() => {
    const { limit, used, percent, status } = health.value
    if (limit === null) return t('pages.system.tenant.unlimited')
    if (used === null) return t('c5RbacTenant.tenant.limit', { limit })
    return (
      t('c5RbacTenant.tenant.usage', { used, limit, percent }) +
      ' · ' +
      t('c5RbacTenant.tenant.' + status)
    )
  })
</script>

<style scoped>
  .quota {
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .quota-unknown {
    height: 4px;
    background: repeating-linear-gradient(
      110deg,
      var(--el-fill-color-dark) 0 4px,
      var(--el-fill-color-light) 4px 8px
    );
    border-radius: 2px;
  }
</style>
