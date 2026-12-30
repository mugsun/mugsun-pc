<template>
  <div class="art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('aiQuota.configure')
            }}</ElButton
          >
        </div>
      </div>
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
  import { fetchAiQuotaPage, fetchSaveAiQuota } from '../../api'
  defineOptions({ name: 'AiQuota' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const loading = ref(false)
  const records = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Record<string, any>>({})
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
      formatter: (row: any) => {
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
      formatter: (row: any) =>
        h(ElTag, { size: 'small', type: 'info', effect: 'light' }, () => periodLabel(row.period))
    },
    {
      prop: 'tokenLimit',
      label: t('aiQuota.colTokenLimit'),
      minWidth: 104,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: any) =>
        row.tokenLimit != null && Number(row.tokenLimit) > 0
          ? row.tokenLimit
          : t('aiQuota.unlimited')
    },
    {
      prop: 'usedTokens',
      label: t('aiQuota.colUsedTokens'),
      minWidth: 104,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'amountLimit',
      label: t('aiQuota.colAmountLimit'),
      minWidth: 92,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: any) =>
        row.amountLimit != null && Number(row.amountLimit) > 0
          ? row.amountLimit
          : t('aiQuota.unlimited')
    },
    {
      prop: 'usedAmount',
      label: t('aiQuota.colUsedAmount'),
      minWidth: 92,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'warnPercent',
      label: t('aiQuota.colWarnPercent'),
      width: 84,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: any) => (row.warnPercent != null ? `${row.warnPercent}%` : '-')
    },
    {
      prop: 'overAction',
      label: t('aiQuota.colOverAction'),
      minWidth: 96,
      showOverflowTooltip: false,
      formatter: (row: any) => {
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
      formatter: (row: any) =>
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
  function openEdit(row?: any) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(
      form,
      row
        ? { ...row, overAction: normalizeOverAction(row.overAction) }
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
<style scoped></style>
