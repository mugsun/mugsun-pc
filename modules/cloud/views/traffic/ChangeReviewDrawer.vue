<template>
  <ElDrawer
    :model-value="true"
    :title="t('c5CloudOpen.review.' + kind)"
    size="min(840px, 100vw)"
    :close-on-click-modal="false"
    destroy-on-close
    @closed="emit('close')"
  >
    <div class="review">
      <ElAlert type="info" :closable="false" :title="t('c5CloudOpen.review.local')" />
      <div class="line">
        <strong>{{ t('c5CloudOpen.review.draft') }}</strong>
        <ElButton data-gate-action="query" :disabled="busy" @click="restore">{{
          t('common.reset')
        }}</ElButton>
      </div>
      <ElInput
        v-model="draft"
        type="textarea"
        :rows="9"
        :disabled="busy"
        spellcheck="false"
        :aria-label="t('c5CloudOpen.review.draft')"
      />
      <ElAlert
        v-if="!review"
        type="error"
        :closable="false"
        :title="t('c5CloudOpen.review.invalid')"
      />
      <template v-else>
        <div class="line">
          <strong>{{ t('c5CloudOpen.review.impact') }}</strong>
          <ElTag :type="riskTone[review.risk]">{{ t('c5CloudOpen.review.' + review.risk) }}</ElTag>
        </div>
        <ElAlert
          v-for="warning in review.warnings"
          :key="warning"
          type="error"
          :closable="false"
          :title="t('c5CloudOpen.review.' + warning)"
        />
        <dl>
          <template v-for="(value, key) in review.impact" :key="key">
            <dt>{{ t('c5CloudOpen.review.' + key) }}</dt>
            <dd>{{ Array.isArray(value) ? value.join(' · ') || '—' : value }}</dd>
          </template>
        </dl>
        <ElTable
          :data="review.diff"
          max-height="320"
          size="small"
          border
          :empty-text="t('c5CloudOpen.review.same')"
        >
          <ElTableColumn prop="field" :label="t('c5CloudOpen.review.field')" min-width="175">
            <template #default="{ row }">
              <ElTag size="small" :type="kindTone[row.kind as FieldChange['kind']]">{{
                t('c5CloudOpen.review.' + row.kind)
              }}</ElTag>
              <code>{{ row.field }}</code>
            </template>
          </ElTableColumn>
          <ElTableColumn
            v-for="side in sides"
            :key="side"
            :label="t('c5CloudOpen.review.' + side)"
            min-width="140"
          >
            <template #default="{ row }"
              ><code>{{ JSON.stringify(row[side]) ?? '—' }}</code></template
            >
          </ElTableColumn>
        </ElTable>
        <div class="line">
          <strong>{{ t('c5CloudOpen.review.verify') }}</strong>
          <ElCheckbox
            :model-value="selected.length === review.targets.length && !!selected.length"
            :disabled="busy || !review.targets.length"
            @change="toggleAll"
            >{{ t('c5CloudOpen.review.selectAll') }}</ElCheckbox
          >
        </div>
        <p v-if="!review.targets.length" class="no-targets">{{ t('c5CloudOpen.review.empty') }}</p>
        <ElCheckboxGroup v-model="selected" class="targets" :disabled="busy">
          <ElCheckbox v-for="item in review.targets" :key="item.id" :value="item.id">
            {{ item.label }}
            <ElTag v-if="item.issue" type="danger" size="small">{{
              t('c5CloudOpen.review.' + item.issue)
            }}</ElTag>
          </ElCheckbox>
        </ElCheckboxGroup>
        <div class="line">
          <ElButton
            data-gate-action="query"
            :disabled="!selected.length || busy"
            data-testid="check-selected"
            @click="runChecks(selected)"
          >
            {{ t('c5CloudOpen.review.run', { count: selected.length }) }}
          </ElButton>
          <ElButton
            v-if="retryIds.length"
            data-gate-action="query"
            :disabled="busy"
            data-testid="retry-failed"
            @click="runChecks(retryIds)"
          >
            {{ t('c5CloudOpen.plan.retry') }}
          </ElButton>
        </div>
        <section v-if="result" class="report" aria-live="polite">
          <strong>{{
            t('c5CloudOpen.plan.summary', {
              ok: result.succeeded.length,
              failed: result.failed.length,
              skipped: result.skipped.length
            })
          }}</strong>
          <div v-for="item in result.succeeded" :key="item.id"
            ><ElTag type="success">{{ t('c5CloudOpen.plan.ok') }}</ElTag> {{ item.label }}</div
          >
          <div v-for="{ item } in result.failed" :key="item.id"
            ><ElTag type="danger">{{ t('c5CloudOpen.plan.failed') }}</ElTag> {{ item.label }} ·
            {{ t('c5CloudOpen.review.' + (item.issue ?? 'invalidRule')) }}</div
          >
          <div v-for="item in result.skipped" :key="item.id"
            ><ElTag type="info">{{ t('c5CloudOpen.plan.skipped') }}</ElTag> {{ item.label }}</div
          >
        </section>
        <ElButton
          type="primary"
          data-gate-action="special"
          :disabled="
            busy || blocked || !review.diff.length || review.targets.some((item) => item.issue)
          "
          @click="approve"
          >{{ t('c5CloudOpen.review.generate') }}</ElButton
        >
        <template v-if="approved">
          <ElInput
            :model-value="approved"
            type="textarea"
            readonly
            :rows="6"
            :aria-label="t('c5CloudOpen.review.generate')"
          />
          <ElButton data-gate-action="special" @click="copyReview">{{ t('common.copy') }}</ElButton>
        </template>
      </template>
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    useDangerousActionPlan,
    type DangerousActionResult
  } from '@/hooks/core/useDangerousActionPlan'
  import { copyText } from '@/utils/clipboard'
  import type { ChangeReview, CheckTarget, FieldChange } from './changeReview'

  const props = defineProps<{
    kind: 'traffic' | 'security'
    source: object
    blocked: boolean
    evaluate: (value: unknown) => ChangeReview & {
      impact: Record<string, string[] | number>
      patch: () => unknown
    }
  }>()
  const emit = defineEmits<{ close: [] }>()
  const { t } = useI18n()
  const riskTone = { low: 'success', medium: 'warning', high: 'danger' } as const
  const kindTone = { added: 'success', changed: 'warning', removed: 'danger' } as const
  const sides = ['before', 'after'] as const
  const draft = ref(JSON.stringify(props.source, null, 2))
  const review = computed(() => {
    try {
      return props.evaluate(JSON.parse(draft.value))
    } catch {
      return null
    }
  })
  const plan = useDangerousActionPlan<CheckTarget>()
  const selected = ref<string[]>([])
  const result = shallowRef<DangerousActionResult<CheckTarget>>()
  // A corrected draft can retry the same failed targets. Never substitute a different
  // route, path or caller merely because it moved into a failed target's position.
  const failures = shallowRef<CheckTarget[]>([])
  const retryIds = computed(() => {
    const current = new Map(review.value?.targets.map((item) => [item.id, item.label]))
    return failures.value
      .filter((item) => current.get(item.id) === item.label)
      .map((item) => item.id)
  })
  const busy = ref(false)
  const approved = ref('')
  let revision = 0
  function resetReview(keepFailures = false) {
    revision++
    plan.invalidate()
    result.value = undefined
    approved.value = ''
    selected.value = []
    if (!keepFailures) failures.value = []
    busy.value = false
  }
  watch(draft, () => resetReview(true), { flush: 'sync' })
  watch([() => props.source, () => props.blocked], () => resetReview(), {
    flush: 'sync',
    deep: true
  })
  onBeforeUnmount(resetReview)
  onDeactivated(resetReview)
  function restore() {
    draft.value = JSON.stringify(props.source, null, 2)
    resetReview()
  }
  function toggleAll(value: unknown) {
    selected.value = value ? (review.value?.targets.map((item) => item.id) ?? []) : []
  }
  async function runChecks(ids: string[]) {
    if (!review.value || busy.value) return
    const items = review.value.targets.filter((item) => ids.includes(item.id))
    if (!items.length) return
    const snapshot = plan.prepare({ targetLabel: props.kind, items })
    const version = revision
    busy.value = true
    try {
      const summary = await plan.execute(
        (item) => {
          if (item.issue) throw new Error(item.issue)
        },
        { context: snapshot, skip: (item) => !!item.skip }
      )
      if (version !== revision) return
      result.value = summary
      failures.value = summary.failed.map(({ item }) => item)
    } finally {
      if (version === revision) busy.value = false
    }
  }
  async function approve() {
    const candidate = review.value
    if (
      !candidate?.diff.length ||
      props.blocked ||
      busy.value ||
      candidate.targets.some((item) => item.issue)
    )
      return
    const version = revision
    busy.value = true
    try {
      await ElMessageBox.confirm(
        t('c5CloudOpen.review.confirm', {
          count: candidate.diff.length,
          risk: t('c5CloudOpen.review.' + candidate.risk)
        }),
        t('c5CloudOpen.review.generate'),
        { type: 'warning', closeOnClickModal: false }
      )
      if (version !== revision || props.blocked) return
      const { diff, risk, warnings, impact } = candidate
      approved.value = JSON.stringify(
        { diff, risk, warnings, impact, patch: candidate.patch() },
        null,
        2
      )
    } catch {
      if (version === revision) approved.value = ''
    } finally {
      if (version === revision) busy.value = false
    }
  }
  async function copyReview() {
    if (!approved.value || props.blocked) return
    if (await copyText(approved.value)) ElMessage.success(t('common.copied'))
    else ElMessage.warning(t('common.copyFailed'))
  }
</script>

<style scoped>
  .review {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    overflow-wrap: anywhere;
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  dl {
    display: grid;
    grid-template-columns: minmax(90px, 30%) 1fr;
    gap: 8px;
    padding: 12px;
    margin: 0;
    background: var(--el-fill-color-light);
    border-radius: var(--el-border-radius-base);
  }

  .review :deep(.el-button) {
    max-width: 100%;
    height: auto;
    min-height: 32px;
    margin-inline-start: 0;
    line-height: 1.4;
    white-space: normal;
  }

  .line,
  .targets,
  .report,
  .review :deep(.el-checkbox__label) {
    min-width: 0;
  }

  .no-targets {
    margin: 0;
  }

  .no-targets,
  dt {
    color: var(--el-text-color-regular);
  }

  dd {
    min-width: 0;
    margin: 0;
  }

  .targets,
  .report {
    max-height: 220px;
    overflow: auto;
  }

  .targets :deep(.el-checkbox) {
    display: flex;
    height: auto;
    min-height: 30px;
    margin-right: 0;
    white-space: normal;
  }

  .report div {
    margin-top: 6px;
  }

  code {
    word-break: break-all;
    white-space: pre-wrap;
  }
</style>
