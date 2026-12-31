<template>
  <div class="art-full-height">
    <ElCard class="art-table-card quota-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('aiQuota.configure')
            }}</ElButton
          >
        </div>
      </div>
      <section class="overview" :aria-label="t('c5AiRagOps.quota.title')">
        <div v-for="level in levels" :key="level" :class="level">
          <span>{{ t(levelLabels[level]) }}</span>
          <strong class="tabular-nums">{{ summary.counts[level] }}</strong>
        </div>
      </section>
      <ElAlert
        v-if="summary.critical.length"
        :type="summary.overruns.length ? 'error' : 'warning'"
        :closable="false"
        :title="
          t('c5AiRagOps.quota.alert', {
            critical: summary.critical.length,
            over: summary.overruns.length
          })
        "
      >
        <ul class="risks">
          <li v-for="({ row, health }, n) in summary.critical" :key="row.id ?? n">
            <strong>{{
              t(health.isOverrun ? 'c5AiRagOps.quota.overrun' : 'c5AiRagOps.quota.high')
            }}</strong>
            <span
              >{{ scopeLabel(row.scopeType) }} {{ row.scopeName || row.scopeId }} ·
              {{ periodLabel(row.period) }}</span
            >
            <span>{{ t('c5AiRagOps.quota.peak') }} {{ formatPct(health.peakPct) }}</span>
            <span>{{ overActionLabel(health.overAction) }}</span>
            <ElButton
              data-gate-action="edit"
              size="small"
              type="primary"
              plain
              @click="openEdit(row)"
            >
              {{ t('c5AiRagOps.quota.adjust') }}
            </ElButton>
          </li>
        </ul>
      </ElAlert>
      <ArtTable
        :loading="loading"
        :data="records"
        :columns="columns"
        :pagination="pager"
        @pagination:size-change="
          (s: number) => {
            pageSize = s
            reload()
          }
        "
        @pagination:current-change="
          (p: number) => {
            pageNum = p
            reload()
          }
        "
      />
    </ElCard>
    <ElDialog
      v-model="visible"
      :title="$t('aiForm.quotaConfig')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="formRules" label-width="auto">
        <!-- 范围当前仅支持租户级（tenant） -->
        <ElFormItem :label="$t('aiForm.monthlyTokenLimit')" prop="tokenLimit"
          ><ElInputNumber
            v-model="form.tokenLimit"
            :min="0"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.monthlyCostLimit')" prop="amountLimit"
          ><ElInputNumber
            v-model="form.amountLimit"
            :min="0"
            :precision="2"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.warnThreshold')" prop="warnPercent"
          ><ElInputNumber
            v-model="form.warnPercent"
            :min="1"
            :max="100"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.overLimitAction')" prop="overAction">
          <ElSelect v-model="form.overAction" style="width: 100%">
            <ElOption :label="$t('aiForm.optWarnOnly')" value="warn" /><ElOption
              :label="$t('aiForm.optReject')"
              value="reject"
            />
          </ElSelect>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
          $t('aiForm.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('aiForm.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, nextTick, onMounted, reactive, ref } from 'vue'
  import { ElButton, ElMessage, ElTag, type FormInstance, type FormRules } from 'element-plus'
  import {
    evaluateQuotaHealth,
    quotaLevel,
    summarizeQuotaRows,
    type QuotaRow,
    type QuotaHealthLevel
  } from './quotaHealth'
  import { fetchAiQuotaPage, fetchSaveAiQuota } from '../../api'
  defineOptions({ name: 'AiQuota' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const loading = ref(false)
  const records = ref<QuotaRow[]>([])
  const levelLabels: Record<QuotaHealthLevel, string> = {
    normal: 'c5AiRagOps.quota.normal',
    warning: 'c5AiRagOps.quota.warning',
    critical: 'c5AiRagOps.quota.critical',
    unlimited: 'c5AiRagOps.quota.unlimited'
  }
  const levels: QuotaHealthLevel[] = ['normal', 'warning', 'critical', 'unlimited']
  const summary = computed(() => summarizeQuotaRows(records.value))
  const formatPct = (pct: number) => Number(pct.toFixed(2)) + '%'
  function usage(row: QuotaRow, key: 'usedAmount' | 'usedTokens') {
    const health = evaluateQuotaHealth(row)
    const pct = key === 'usedAmount' ? health.amountPct : health.tokenPct
    const value = String(row[key] ?? 0)
    if (pct === null) return value
    return h('div', { class: ['usage', quotaLevel(pct)] }, [
      h('div', [value, h('small', formatPct(pct))]),
      h('div', { class: 'track' }, [h('i', { style: { width: Math.min(pct, 100) + '%' } })])
    ])
  }
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<
    {
      tokenLimit?: number
      amountLimit?: number
      warnPercent?: number
      overAction?: string
    } & Record<string, unknown>
  >({})
  const formRules = computed<FormRules>(() => ({
    tokenLimit: [
      {
        validator: (_rule, value, callback) => {
          if (value == null || value === '') {
            callback()
            return
          }
          const n = Number(value)
          if (!Number.isFinite(n) || n < 0) {
            callback(
              new Error(t('formRules.requiredInput', { label: t('aiForm.monthlyTokenLimit') }))
            )
            return
          }
          callback()
        },
        trigger: 'change'
      }
    ],
    amountLimit: [
      {
        validator: (_rule, value, callback) => {
          if (value == null || value === '') {
            callback()
            return
          }
          const n = Number(value)
          if (!Number.isFinite(n) || n < 0) {
            callback(
              new Error(t('formRules.requiredInput', { label: t('aiForm.monthlyCostLimit') }))
            )
            return
          }
          callback()
        },
        trigger: 'change'
      }
    ],
    warnPercent: [
      {
        required: true,
        validator: (_rule, value, callback) => {
          const n = Number(value)
          if (value == null || value === '' || !Number.isFinite(n) || n < 1 || n > 100) {
            callback(new Error(t('formRules.requiredInput', { label: t('aiForm.warnThreshold') })))
            return
          }
          callback()
        },
        trigger: 'change'
      }
    ],
    overAction: [
      {
        required: true,
        validator: (_rule, value, callback) => {
          if (value !== 'warn' && value !== 'reject') {
            callback(
              new Error(t('formRules.requiredSelect', { label: t('aiForm.overLimitAction') }))
            )
            return
          }
          callback()
        },
        trigger: 'change'
      }
    ]
  }))
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  function scopeLabel(v?: string) {
    if (v === 'user') return t('aiForm.optUser')
    if (v === 'app') return t('aiForm.optApp')
    return t('aiForm.optTenant')
  }
  function periodLabel(v?: string) {
    if (v === 'day') return t('aiQuota.periodDay')
    if (v === 'week') return t('aiQuota.periodWeek')
    if (v === 'year') return t('aiQuota.periodYear')
    return t('aiQuota.periodMonth')
  }
  function overActionLabel(v?: string) {
    const norm = (v || '').toLowerCase()
    if (norm === 'warn' || norm === 'warn_only') return t('aiForm.optWarnOnly')
    if (norm === 'reject' || norm === 'block') return t('aiForm.optReject')
    return v || '-'
  }
  function normalizeOverAction(v?: string) {
    const norm = (v || '').toLowerCase()
    if (norm === 'warn' || norm === 'warn_only') return 'warn'
    return 'reject'
  }
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 56, fixed: 'left', label: t('table.column.index') },
    {
      prop: 'scopeType',
      label: t('aiQuota.colScope'),
      width: 84,
      fixed: 'left',
      showOverflowTooltip: false,
      formatter: (row: QuotaRow) => {
        const type =
          row.scopeType === 'user' ? 'success' : row.scopeType === 'app' ? 'warning' : 'primary'
        return h(ElTag, { size: 'small', type, effect: 'light' }, () => scopeLabel(row.scopeType))
      }
    },
    {
      prop: 'period',
      label: t('aiQuota.colPeriod'),
      width: 78,
      showOverflowTooltip: false,
      formatter: (row: QuotaRow) =>
        h(ElTag, { size: 'small', type: 'info', effect: 'light' }, () => periodLabel(row.period))
    },
    {
      prop: 'tokenLimit',
      label: t('aiQuota.colTokenLimit'),
      minWidth: 104,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: QuotaRow) =>
        row.tokenLimit != null && Number(row.tokenLimit) > 0
          ? row.tokenLimit
          : t('aiQuota.unlimited')
    },
    {
      prop: 'usedTokens',
      label: t('aiQuota.colUsedTokens'),
      minWidth: 120,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      showOverflowTooltip: false,
      formatter: (row: QuotaRow) => usage(row, 'usedTokens')
    },
    {
      prop: 'amountLimit',
      label: t('aiQuota.colAmountLimit'),
      minWidth: 92,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: QuotaRow) =>
        row.amountLimit != null && Number(row.amountLimit) > 0
          ? row.amountLimit
          : t('aiQuota.unlimited')
    },
    {
      prop: 'usedAmount',
      label: t('aiQuota.colUsedAmount'),
      minWidth: 108,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      showOverflowTooltip: false,
      formatter: (row: QuotaRow) => usage(row, 'usedAmount')
    },
    {
      prop: 'warnPercent',
      label: t('aiQuota.colWarnPercent'),
      width: 84,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: QuotaRow) => (row.warnPercent != null ? `${row.warnPercent}%` : '-')
    },
    {
      prop: 'overAction',
      label: t('aiQuota.colOverAction'),
      minWidth: 96,
      showOverflowTooltip: false,
      formatter: (row: QuotaRow) => {
        const label = overActionLabel(row.overAction)
        if (!label || label === '-') return '-'
        const norm = (row.overAction || '').toLowerCase()
        const type = norm === 'warn' || norm === 'warn_only' ? 'warning' : 'danger'
        return h(ElTag, { size: 'small', type, effect: 'light' }, () => label)
      }
    },
    {
      prop: 'operation',
      label: t('aiQuota.colActions'),
      width: 84,
      fixed: 'right',
      formatter: (row: QuotaRow) =>
        h(
          ElButton,
          {
            'data-gate-action': 'edit',
            link: true,
            type: 'primary',
            size: 'small',
            onClick: () => openEdit(row)
          },
          () => [h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }), t('aiQuota.edit')]
        )
    }
  ])
  async function reload() {
    loading.value = true
    try {
      const res = await fetchAiQuotaPage({ pageNum: pageNum.value, pageSize: pageSize.value })
      records.value = res?.records ?? []
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  function openEdit(row?: QuotaRow) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(
      form,
      row
        ? {
            ...row,
            tokenLimit: Number(row.tokenLimit ?? 0),
            amountLimit: Number(row.amountLimit ?? 0),
            warnPercent: Number(row.warnPercent ?? 80),
            overAction: normalizeOverAction(row.overAction)
          }
        : { tokenLimit: 0, amountLimit: 0, warnPercent: 80, overAction: 'reject' }
    )
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiQuota({ ...form })
      ElMessage.success(t('aiQuota.saved'))
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  onMounted(reload)
</script>
<style scoped>
  .quota-card :deep(.el-card__body) {
    overflow: auto;
  }

  .overview {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 12px;
  }

  .overview > div {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
    padding: 12px;
    font-size: 13px;
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .overview strong {
    font-size: 20px;
    color: var(--level);
  }

  :deep(.normal) {
    --level: var(--el-color-success);
  }

  :deep(.warning) {
    --level: var(--el-color-warning);
  }

  :deep(.critical) {
    --level: var(--el-color-danger);
  }

  .unlimited {
    --level: var(--el-color-info);
  }

  .el-alert {
    flex: none;
    margin-bottom: 12px;
  }

  .risks {
    max-height: 160px;
    padding: 0;
    margin: 0;
    overflow: auto;
    list-style: none;
  }

  .risks li {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
    padding-block: 4px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }

  :deep(.usage > div:first-child) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
    justify-content: space-between;
    overflow-wrap: anywhere;
  }

  :deep(.usage small) {
    color: var(--level);
  }

  :deep(.track) {
    height: 5px;
    overflow: hidden;
    background: var(--el-fill-color-dark);
    border-radius: 4px;
  }

  :deep(.track i) {
    display: block;
    height: 100%;
    background: var(--level);
  }

  @media (width <= 640px) {
    .overview {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
