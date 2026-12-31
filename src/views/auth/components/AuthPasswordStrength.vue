<template>
  <div class="password-strength" role="status">
    <div class="strength-label">
      <span>{{ t('c6DashAuth.auth.strength') }}</span>
      <strong>{{ t('c6DashAuth.auth.level.' + policy.level) }}</strong>
    </div>
    <ElProgress
      :percentage="policy.score"
      :color="colors[policy.level]"
      :show-text="false"
      :stroke-width="5"
      :aria-label="t('c6DashAuth.auth.strength')"
    />
    <p>{{ t('c6DashAuth.auth.policy') }}</p>
    <ul class="policy-checks">
      <li v-for="(passed, key) in policy.checks" :key="key" :class="{ passed }">
        <ArtSvgIcon :icon="passed ? 'ri:check-line' : 'ri:time-line'" aria-hidden="true" />
        {{ t('c6DashAuth.auth.checks.' + key) }}
        <span class="sr-only">{{
          t(passed ? 'c6DashAuth.auth.met' : 'c6DashAuth.auth.unmet')
        }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { passwordPolicy } from '@/views/system/user-center/passwordPolicy'

  defineProps<{ policy: ReturnType<typeof passwordPolicy> }>()
  const { t } = useI18n()
  const colors = {
    weak: 'var(--el-color-danger)',
    fair: 'var(--el-color-warning)',
    strong: 'var(--el-color-primary)',
    'very-strong': 'var(--el-color-success)'
  }
</script>

<style scoped lang="scss">
  .password-strength {
    display: grid;
    gap: 6px;
    margin: 0 0 16px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  .strength-label,
  .policy-checks,
  .policy-checks li {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .strength-label {
    justify-content: space-between;
  }

  .policy-checks {
    flex-wrap: wrap;
    column-gap: 12px;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  .passed {
    font-weight: 600;
    color: color-mix(in srgb, var(--el-color-success) 42%, var(--el-text-color-primary));
  }
</style>
