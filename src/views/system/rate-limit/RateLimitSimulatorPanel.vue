<template>
  <section class="simulator">
    <header>
      <strong>{{ t('c5CloudOpen.sim.title') }} · {{ rule.limitType }}</strong>
      <ElTag v-if="valid" :type="tones[result.status]" data-testid="decision">{{
        t('c5CloudOpen.sim.' + result.status)
      }}</ElTag>
    </header>
    <p>{{ t('c5CloudOpen.sim.model') }}</p>
    <div class="presets">
      <ElButton
        v-for="kind in presets"
        :key="kind"
        size="small"
        data-gate-action="query"
        :data-scenario="kind"
        @click="applyScenario(kind)"
        >{{ t('c5CloudOpen.sim.' + kind) }}</ElButton
      >
    </div>
    <div class="controls">
      <label v-for="field in inputs" :key="field">
        {{ t('c5CloudOpen.sim.' + field) }}
        <ElInputNumber
          v-model="probe[field]"
          controls-position="right"
          :aria-label="t('c5CloudOpen.sim.' + field)"
          :min="field === 'probeSeconds' ? 1 : 0"
          :max="field === 'probeSeconds' ? 86400 : 10000000"
          :precision="field === 'sustainedQps' ? 3 : 0"
        />
      </label>
    </div>
    <ElAlert v-if="!valid" type="warning" :closable="false" :title="t('c5CloudOpen.sim.invalid')" />
    <dl v-else aria-live="polite">
      <div v-for="field in outputs" :key="field">
        <dt>{{ t('c5CloudOpen.sim.' + field) }}</dt>
        <dd :data-stat="field">{{ format(result[field]) }}</dd>
      </div>
    </dl>
    <section v-if="changes.length" class="changes">
      <strong>{{ t('c5CloudOpen.sim.changes') }}</strong>
      <div v-for="item in changes" :key="item.field"
        >{{ t('c5CloudOpen.sim.' + item.field) }} <del>{{ displayValue(item.before) }}</del> →
        <b>{{ displayValue(item.after) }}</b>
      </div>
    </section>
  </section>
</template>

<script setup lang="ts">
  import { computed, reactive } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    ruleChanges,
    simulateRateLimit,
    scenario,
    type SimulatorRule,
    type Scenario
  } from './rateLimitSimulator'
  const props = defineProps<{ rule: SimulatorRule; original?: SimulatorRule }>()
  const { t, locale } = useI18n()
  const tones = { allowed: 'success', limited: 'danger', disabled: 'info' } as const
  const presets: Scenario[] = ['normal', 'spike', 'overload']
  const inputs = ['burstRequests', 'sustainedQps', 'probeSeconds'] as const
  const outputs = [
    'effectiveRate',
    'total',
    'allowedCount',
    'blocked',
    'remaining',
    'blockedPercent',
    'burstHeadroom',
    'recoverySeconds'
  ] as const
  const probe = reactive(scenario(props.rule, 'normal'))
  function applyScenario(kind: Scenario) {
    Object.assign(probe, scenario(props.rule, kind))
  }
  const valid = computed(
    () =>
      Number.isInteger(props.rule.maxRequests) &&
      props.rule.maxRequests > 0 &&
      props.rule.maxRequests <= 1_000_000 &&
      Number.isInteger(props.rule.windowSeconds) &&
      props.rule.windowSeconds > 0 &&
      props.rule.windowSeconds <= 86_400 &&
      Number.isInteger(probe.probeSeconds) &&
      probe.probeSeconds > 0 &&
      probe.probeSeconds <= 86_400 &&
      inputs.every((field) => Number.isFinite(probe[field]) && probe[field] >= 0)
  )
  const result = computed(() => {
    const stats = simulateRateLimit(props.rule, probe)
    return { ...stats, allowedCount: stats.allowed }
  })
  const changes = computed(() => ruleChanges(props.original, props.rule))
  const format = (value: number | null) =>
    value === null
      ? '∞'
      : value.toLocaleString(locale.value, {
          maximumFractionDigits: value > 0 && value < 0.01 ? 6 : 2
        })
  const displayValue = (value: unknown) =>
    typeof value === 'boolean'
      ? t('pages.system.rateLimit.' + (value ? 'enabled' : 'disabled'))
      : value || '—'
</script>
<style scoped>
  .simulator {
    padding: 14px;
    background: var(--el-fill-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  header,
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  header {
    justify-content: space-between;
  }

  p,
  dt {
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  .controls label,
  .simulator {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .presets .el-button {
    margin: 0;
  }

  .controls,
  dl {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
    gap: 10px;
    margin: 12px 0;
  }

  .controls .el-input-number {
    width: 100%;
    margin-top: 4px;
  }

  dl {
    grid-template-columns: repeat(auto-fit, minmax(min(125px, 100%), 1fr));
  }

  dd {
    margin: 4px 0 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .changes {
    padding-top: 10px;
    line-height: 1.8;
    overflow-wrap: anywhere;
    border-top: 1px solid var(--el-border-color);
  }

  del {
    color: var(--el-text-color-secondary);
  }
</style>
