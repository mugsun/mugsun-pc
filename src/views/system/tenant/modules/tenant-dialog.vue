<!-- 租户新增/编辑弹窗（create 一键初始化默认数据；update 仅改信息与套餐分配） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="isEdit ? $t('pages.system.tenant.editTitle') : $t('pages.system.tenant.create')"
    width="min(680px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
    :before-close="beforeClose"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="24">
          <ElFormItem :label="$t('pages.system.tenant.tenantName')" prop="tenantName">
            <ElInput
              v-model="formData.tenantName"
              :placeholder="$t('pages.system.tenant.namePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.contactUser')" prop="contactUser">
            <ElInput
              v-model="formData.contactUser"
              :placeholder="$t('pages.system.tenant.contactUserPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.contactPhone')" prop="contactPhone">
            <ElInput
              v-model="formData.contactPhone"
              :placeholder="$t('pages.system.tenant.contactPhonePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.package')" prop="packageId">
            <ElSelect
              v-model="formData.packageId"
              clearable
              :placeholder="$t('pages.system.tenant.noLimitFeature')"
              class="w-full"
              style="width: 100%"
            >
              <ElOption v-for="p in packages" :key="p.id" :label="p.name" :value="p.id ?? ''" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.expireTime')" prop="expireTime">
            <ElDatePicker
              v-model="formData.expireTime"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm:ss"
              :placeholder="$t('pages.system.tenant.neverExpire')"
              class="w-full"
              style="width: 100%"
            />
            <div class="form-tip">{{ $t('pages.system.tenant.expirePlaceholder') }}</div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.accountLimit')" prop="accountCount">
            <ElInputNumber
              v-model="formData.accountCount"
              :min="-1"
              :step="1"
              class="w-full"
              style="width: 100%"
            />
            <div class="form-tip">{{ $t('pages.system.tenant.accountTip') }}</div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.tenant.status')" prop="status">
            <ElRadioGroup v-model="formData.status">
              <ElRadio :value="1">{{ $t('pages.system.tenant.normal') }}</ElRadio>
              <ElRadio :value="0">{{ $t('pages.system.tenant.disabled') }}</ElRadio>
            </ElRadioGroup>
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="saving || reviewing"
          @click="handleSubmit"
          >{{ $t('pages.system.tenant.submit') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { ElMessageBox } from 'element-plus'
  import { targetSummary } from './tenantHealthUtils'
  import type { TenantPackage, TenantDialogRow, TenantDialogForm } from './tenantTypes'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'

  interface Props {
    visible: boolean
    row?: TenantDialogRow | null
    packages?: TenantPackage[]
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: TenantDialogForm): void
  }

  const props = withDefaults(defineProps<Props>(), { row: null, packages: () => [], saving: false })
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '128px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const isEdit = computed(() => !!props.row?.id)
  const formRef = ref<FormInstance>()

  const formData = reactive<TenantDialogForm>({
    id: null,
    tenantName: '',
    contactUser: '',
    contactPhone: '',
    packageId: null,
    expireTime: '',
    accountCount: -1,
    status: 1
  })

  const dirtyGuard = useFormDirtyGuard(() => formData, {
    enabled: () => props.visible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )

  const handleCancel = () => {
    void beforeClose(() => {
      dialogVisible.value = false
    })
  }

  const rules = computed<FormRules>(() => ({
    tenantName: [
      { required: true, message: t('pages.system.tenant.namePlaceholder'), trigger: 'blur' },
      { max: 64, message: t('pages.system.tenant.nameTooLong'), trigger: 'blur' }
    ],
    contactPhone: [
      {
        validator: (_rule, value, callback) => {
          const phone = String(value || '').trim()
          if (!phone || /^1\d{10}$/.test(phone)) {
            callback()
            return
          }
          callback(new Error(t('pages.system.tenant.phoneInvalid')))
        },
        trigger: 'blur'
      }
    ]
  }))

  const reviewing = ref(false)
  const submitting = ref(false)
  watch(
    () => [props.visible, props.row] as const,
    ([visible]) => {
      reviewing.value = false
      submitting.value = false
      if (visible) {
        const r = props.row
        Object.assign(formData, {
          id: r?.id ?? null,
          tenantName: r?.tenantName ?? '',
          contactUser: r?.contactUser ?? '',
          contactPhone: r?.contactPhone ?? '',
          packageId: r?.packageId ?? null,
          expireTime: r?.expireTime ?? '',
          accountCount: r?.accountCount ?? -1,
          status: r?.status ?? 1
        })
        markClean()
        beginOpen()
      }
    },
    { immediate: true }
  )

  const statusName = (value: number | undefined) =>
    t(value === 0 ? 'pages.system.tenant.disabled' : 'pages.system.tenant.normal')
  const quotaName = (limit: number | undefined) =>
    (limit ?? -1) < 0 ? t('pages.system.tenant.unlimited') : String(limit)
  const packageName = (id: number | string | null | undefined) =>
    props.packages.find((entry) => String(entry.id) === String(id))?.name || String(id ?? '—')

  const handleSubmit = async () => {
    if (!formRef.value || props.saving || submitting.value || reviewing.value) return
    const current = captureOpen()
    submitting.value = true
    try {
      if (!(await formRef.value.validate().catch(() => false)) || !current()) return
      const draft = { ...formData }
      const row = props.row
      if (isEdit.value && row) {
        const changes: string[] = []
        if ((row.status ?? 1) !== draft.status) {
          changes.push(
            t('pages.system.tenant.status') +
              ' ' +
              statusName(row.status ?? 1) +
              ' → ' +
              statusName(draft.status)
          )
        }
        if ((row.accountCount ?? -1) !== draft.accountCount) {
          changes.push(
            t('pages.system.tenant.accountLimit') +
              ' ' +
              quotaName(row.accountCount ?? -1) +
              ' → ' +
              quotaName(draft.accountCount)
          )
        }
        if (String(row.packageId ?? '') !== String(draft.packageId ?? '')) {
          changes.push(
            t('pages.system.tenant.package') +
              ' ' +
              packageName(row.packageId) +
              ' → ' +
              packageName(draft.packageId)
          )
        }
        if (changes.length) {
          reviewing.value = true
          try {
            await ElMessageBox.confirm(
              targetSummary(row, changes.join(' · ')),
              t('c5RbacTenant.review'),
              {
                type: 'warning',
                confirmButtonText: t('common.confirm'),
                cancelButtonText: t('common.cancel')
              }
            )
          } catch {
            return
          } finally {
            if (current()) reviewing.value = false
          }
          if (!current() || props.row?.id !== draft.id) return
        }
      }
      emit('submit', draft)
    } finally {
      if (current()) submitting.value = false
    }
  }

  defineExpose({ markClean })
</script>

<style scoped>
  .form-tip {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
