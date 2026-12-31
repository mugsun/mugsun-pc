<template>
  <span
    v-if="delta"
    class="delta-badge tabular-nums"
    :class="`delta-badge--${delta.tone}`"
    role="img"
    :title="description"
    :aria-label="description"
    :data-direction="delta.direction"
  >
    <ArtSvgIcon
      v-if="delta.direction !== 'flat'"
      aria-hidden="true"
      :icon="delta.direction === 'up' ? 'ri:arrow-up-line' : 'ri:arrow-down-line'"
    />
    {{ label }}
  </span>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import type { KpiDelta } from '../composables/consoleMetrics'

  const props = defineProps<{ delta: KpiDelta | null; daily?: boolean }>()
  const { t, locale } = useI18n()
  const label = computed(() => {
    const delta = props.delta
    if (!delta) return ''
    if (delta.direction === 'flat') return t('c6DashAuth.console.flat')
    const rate = delta.percent
    return rate == null || rate === 0
      ? Math.abs(delta.change).toLocaleString(locale.value)
      : Math.abs(rate).toLocaleString(locale.value) + '%'
  })
  const description = computed(() => {
    const value = props.delta?.change.toLocaleString(locale.value, { signDisplay: 'exceptZero' })
    return props.daily
      ? t('c6DashAuth.console.vsYesterday', { value })
      : t('c6DashAuth.console.vsPrevious', { value })
  })
</script>

<style scoped lang="scss">
  .delta-badge {
    --accent: var(--el-text-color-regular);

    display: inline-flex;
    gap: 2px;
    align-items: center;
    width: fit-content;
    max-width: 100%;
    padding: 2px 6px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    color: color-mix(in srgb, var(--accent) 42%, var(--el-text-color-primary));
    overflow-wrap: anywhere;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-radius: var(--art-radius-sm);

    &--success {
      --accent: var(--el-color-success);
    }

    &--danger {
      --accent: var(--el-color-danger);
    }
  }
</style>
