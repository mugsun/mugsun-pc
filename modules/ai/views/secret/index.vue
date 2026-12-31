<template>
  <div class="art-full-height">
    <ElCard class="art-table-card rr-block" data-track-mask shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElButton
            v-if="hasPerm('ai:secret:save')"
            data-gate-action="edit"
            type="primary"
            @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiSecret.add') }}</ElButton
          >
        </div>
      </div>
      <ArtTable
        :loading="loading"
        :data="records"
        :columns="columns"
        :pagination="pager"
        :empty-text="$t('aiSecret.empty')"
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
      :title="form.id ? $t('aiForm.editSecret') : $t('aiForm.newSecret')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem
          :label="$t('aiForm.secretDesc')"
          prop="description"
          :rules="requiredRule($t('aiForm.secretDesc'))"
          ><ElInput v-model="form.description"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.scope')">
          <ElSelect v-model="form.scopeType" style="width: 100%">
            <ElOption :label="$t('aiForm.optTenant')" value="tenant" /><ElOption
              :label="$t('aiForm.optUser')"
              value="user"
            /><ElOption :label="$t('aiForm.optApp')" value="app" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.rateLimit')"
          ><ElInputNumber
            v-model="form.rateLimit"
            :min="0"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.allowIps')"
          ><ElInput v-model="form.allowIps" :placeholder="$t('aiForm.phCidr')"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.expireAt')"
          ><ElDatePicker
            v-model="form.expireTime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            style="width: 100%"
        /></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
          $t('aiForm.cancel')
        }}</ElButton>
        <ElButton
          v-if="hasPerm('ai:secret:save')"
          data-gate-action="edit"
          type="primary"
          :loading="saving"
          @click="save"
          >{{ $t('aiForm.save') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, onMounted, reactive, ref, nextTick } from 'vue'
  import { ElButton, ElMessageBox, ElSwitch, ElTag } from 'element-plus'
  import { hasPerm } from '@/utils/permission'
  import { useIntervalFn } from '@vueuse/core'
  import {
    secretHealth,
    scopeBadge,
    WARNING_DAYS,
    type RotationState,
    type SecretRow,
    type SecretRecord
  } from './secretHealth'
  import {
    showOneTimeCredentials,
    type OneTimeCredentialItem
  } from '@/utils/security/oneTimePassword'
  import {
    fetchAiSecretPage,
    fetchRemoveAiSecret,
    fetchSaveAiSecret,
    fetchStatusAiSecret
  } from '../../api'
  defineOptions({ name: 'AiSecret' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const loading = ref(false)
  const records = ref<SecretRow[]>([])
  const rotationLabel: Record<RotationState | 'unknown', string> = {
    healthy: 'c6AiGen.secret.healthy',
    due_soon: 'c6AiGen.secret.due_soon',
    overdue: 'c6AiGen.secret.overdue',
    expired: 'c6AiGen.secret.expired',
    disabled: 'c6AiGen.secret.disabled',
    unknown: 'c6AiGen.secret.unknown'
  }
  const now = ref(Date.now())
  useIntervalFn(() => {
    now.value = Date.now()
  }, 60000)
  const colors = {
    healthy: 'success',
    due_soon: 'warning',
    overdue: 'danger',
    expired: 'danger',
    disabled: 'info'
  } as const
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Partial<SecretRow>>({})
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    {
      prop: 'description',
      label: t('aiSecret.colDescription'),
      minWidth: 160,
      fixed: 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'apiKeyMask',
      label: t('aiSecret.colKey'),
      minWidth: 160,
      className: 'font-mono-code rr-block',
      showOverflowTooltip: false,
      formatter: (row: SecretRow) => row.apiKeyMask || '***'
    },
    {
      prop: 'scopeType',
      label: t('aiSecret.colScope'),
      width: 108,
      showOverflowTooltip: false,
      formatter: (row: SecretRow) => {
        const { label, type } = scopeBadge(row.scopeType)
        return h(ElTag, { size: 'small', type, effect: 'light' }, () => t(label))
      }
    },
    {
      prop: 'rotationDays',
      label: t('c6AiGen.secret.rotation'),
      minWidth: 212,
      showOverflowTooltip: false,
      formatter: (row: SecretRow) => {
        const { state, days, cycle } = secretHealth(row, now.value)
        return h(
          'div',
          { class: 'health', title: t('c6AiGen.secret.hint', { cycle, warning: WARNING_DAYS }) },
          [
            h(ElTag, { size: 'small', type: state ? colors[state] : 'info' }, () =>
              t(rotationLabel[state ?? 'unknown'])
            ),
            h('small', t('c6AiGen.secret.age', { days: days ?? '—', cycle }))
          ]
        )
      }
    },
    {
      prop: 'rateLimit',
      label: t('aiSecret.colRateLimit'),
      width: 96,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums',
      formatter: (row: SecretRow) =>
        row.rateLimit && Number(row.rateLimit) > 0 ? row.rateLimit : t('aiSecret.unlimited')
    },
    {
      prop: 'usedCount',
      label: t('aiSecret.colUsedCount'),
      width: 100,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'status',
      label: t('aiSecret.colStatus'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row: SecretRow) =>
        h(ElSwitch, {
          modelValue: row.status === 1,
          'onUpdate:modelValue': async (v: string | number | boolean) => {
            try {
              await fetchStatusAiSecret({ id: row.id, status: v ? 1 : 0 })
              row.status = v ? 1 : 0
            } catch {
              /* 失败文案由请求层弹出，开关保持原状态 */
            }
          }
        })
    },
    {
      prop: 'operation',
      label: t('aiSecret.colActions'),
      width: 172,
      fixed: 'right',
      formatter: (row: SecretRow) =>
        h('div', { class: 'ops' }, [
          hasPerm('ai:secret:save') &&
            h(
              ElButton,
              {
                'data-gate-action': 'edit',
                link: true,
                type: 'primary',
                size: 'small',
                onClick: () => openEdit(row)
              },
              () => [h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }), t('aiSecret.edit')]
            ),
          h(
            ElButton,
            {
              'data-gate-action': 'delete',
              link: true,
              type: 'danger',
              size: 'small',
              onClick: () => remove(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
              t('aiSecret.delete')
            ]
          )
        ])
    }
  ])
  async function reload() {
    loading.value = true
    try {
      const res = await fetchAiSecretPage({ pageNum: pageNum.value, pageSize: pageSize.value })
      // 只接收列表和编辑表单需要的字段。即使旧接口多返回明文，也不进入响应式状态。
      records.value = (res?.records ?? []).map((row: SecretRecord) => ({
        id: row.id,
        description: row.description,
        apiKeyMask: row.apiKeyMask,
        scopeType: row.scope ?? row.scopeType,
        scopeId: row.scopeId,
        rateLimit: row.rateLimit,
        usedCount: row.usedCount,
        status: row.status,
        allowIps: row.allowIps,
        expireTime: row.expireTime,
        createTime: row.createTime ?? row.createdAt,
        lastRotateTime: row.lastRotateTime ?? row.lastRotatedAt ?? row.rotateTime,
        rotationDays: row.rotationDays ?? row.rotationPeriodDays
      }))
      total.value = res?.totalRow ?? res?.total ?? 0
    } finally {
      loading.value = false
    }
  }
  function openEdit(row?: SecretRow) {
    Object.keys(form).forEach((k) => Reflect.deleteProperty(form, k))
    Object.assign(form, row ? { ...row } : { scopeType: 'tenant', rateLimit: 60, status: 1 })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (saving.value) return
    saving.value = true
    try {
      if (!(await formRef.value?.validate().catch(() => false))) return
      const editing = form.id != null
      const { id, description, scopeType, scopeId, rateLimit, status, allowIps, expireTime } = form
      const r = await fetchSaveAiSecret({
        id,
        description,
        scope: scopeType,
        scopeId,
        rateLimit,
        status,
        allowIps,
        expireTime
      })
      visible.value = false
      // 先交付仅有的一次凭证，列表刷新失败也不会丢失它。
      const items: OneTimeCredentialItem[] = []
      if (r?.createdOnce === true && r.apiKey && !editing) {
        items.push(
          { label: t('aiSecret.colDescription'), value: String(description || '') },
          { label: t('aiSecret.colKey'), value: r.apiKey }
        )
        if (r.secretKey && r.secretKey !== r.apiKey) {
          items.push({ label: t('aiSecret.secretKey'), value: r.secretKey })
        }
      }
      try {
        if (items.length) {
          await showOneTimeCredentials({
            title: t('aiSecret.oneTimeTitle'),
            tip: t('aiSecret.copyNow'),
            items
          })
        }
      } catch {
        // 关闭或按 Esc 同样需要刷新已保存的记录。
      } finally {
        for (const item of items) item.value = ''
        if (r && 'apiKey' in r) r.apiKey = ''
        if (r && 'secretKey' in r) r.secretKey = ''
      }
      await reload()
    } catch {
      /* 失败文案由请求层弹出，弹窗留着方便改 */
    } finally {
      saving.value = false
    }
  }
  async function remove(row: SecretRow) {
    try {
      await ElMessageBox.confirm(
        t('aiSecret.removeConfirm', { name: row.description || t('aiSecret.thisKey') }),
        t('aiSecret.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiSecret(row.id)
      await reload()
    } catch {
      /* 失败文案由请求层弹出 */
    }
  }
  onMounted(reload)
</script>
<style scoped>
  :deep(.health) {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  :deep(.health small) {
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-regular);
  }

  :deep(.ops .el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.ops) {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    align-items: center;
  }
</style>
