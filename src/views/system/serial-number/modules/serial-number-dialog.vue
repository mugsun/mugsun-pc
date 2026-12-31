<!-- 单号规则新增/编辑 -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="
      type === 'add'
        ? $t('pages.system.serialNumber.addBtn')
        : $t('pages.system.serialNumber.editTitle')
    "
    width="min(640px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.colCode')" prop="code">
            <ElInput
              v-model="formData.code"
              :disabled="type === 'edit'"
              :placeholder="$t('pages.system.serialNumber.codePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.colName')" prop="businessName">
            <ElInput
              v-model="formData.businessName"
              maxlength="64"
              :placeholder="$t('pages.system.serialNumber.namePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.colFormat')" prop="format">
            <ElInput
              v-model="formData.format"
              maxlength="64"
              :placeholder="$t('pages.system.serialNumber.formatPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.colRule')" prop="ruleType">
            <ElSelect v-model="formData.ruleType" class="w-full" style="width: 100%">
              <ElOption value="none" :label="$t('pages.system.serialNumber.ruleNone')" />
              <ElOption value="year" :label="$t('pages.system.serialNumber.ruleYear')" />
              <ElOption value="month" :label="$t('pages.system.serialNumber.ruleMonth')" />
              <ElOption value="day" :label="$t('pages.system.serialNumber.ruleDay')" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.initLabel')" prop="initNumber">
            <ElInputNumber
              v-model="formData.initNumber"
              :min="0"
              :max="1000000000000"
              :step="1"
              class="w-full"
              style="width: 100%"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.serialNumber.stepLabel')" prop="stepRandomRange">
            <ElInputNumber
              v-model="formData.stepRandomRange"
              :min="1"
              :max="100"
              :step="1"
              class="w-full"
              style="width: 100%"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="24">
          <ElFormItem :label="$t('pages.system.serialNumber.remarkLabel')">
            <ElInput
              v-model="formData.remark"
              maxlength="255"
              :placeholder="$t('pages.system.serialNumber.remarkPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('pages.system.serialNumber.submitBtn')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  interface Props {
    visible: boolean
    type: string
    ruleData?: Record<string, any>
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: Record<string, any>): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()
  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '108px' : '84px'))
  const formRef = ref<FormInstance>()
  const formData = reactive({
    id: undefined as string | undefined,
    code: '',
    businessName: '',
    format: '',
    ruleType: 'none',
    initNumber: 0,
    stepRandomRange: 1,
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    code: [
      { required: true, message: t('pages.system.serialNumber.ruleCode'), trigger: 'blur' },
      {
        pattern: /^[A-Za-z][A-Za-z0-9_]{0,63}$/,
        message: t('pages.system.serialNumber.ruleCodeFormat'),
        trigger: 'blur'
      }
    ],
    businessName: [
      { required: true, message: t('pages.system.serialNumber.ruleName'), trigger: 'blur' }
    ],
    format: [
      { required: true, message: t('pages.system.serialNumber.ruleFormat'), trigger: 'blur' }
    ],
    ruleType: [
      { required: true, message: t('pages.system.serialNumber.ruleType'), trigger: 'change' }
    ]
  }))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  watch(
    () => [props.visible, props.ruleData] as const,
    ([open]) => {
      if (!open) return
      const row = props.ruleData || {}
      Object.assign(formData, {
        id: props.type === 'edit' ? row.id : undefined,
        code: row.code || '',
        businessName: row.businessName || '',
        format: row.format || '',
        ruleType: row.ruleType || 'none',
        initNumber: row.initNumber ?? 0,
        stepRandomRange: row.stepRandomRange ?? 1,
        remark: row.remark || ''
      })
      markClean()
      nextTick(() => formRef.value?.clearValidate())
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    const valid = await formRef.value?.validate().catch(() => false)
    if (!valid) return
    emit('submit', { ...formData })
  }
</script>
