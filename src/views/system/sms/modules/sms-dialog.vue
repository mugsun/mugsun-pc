<!-- 短信配置新增/编辑弹窗（对接后端 /system/sms/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="type === 'add' ? $t('pages.system.sms.addBtn') : $t('pages.system.sms.editTitle')"
    width="min(520px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" label-width="auto" autocomplete="off">
      <ElFormItem :label="$t('pages.system.sms.colName')" prop="name">
        <ElInput v-model="formData.name" :placeholder="$t('pages.system.sms.namePlaceholder')" />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.sms.colCode')" prop="smsCode">
        <ElInput v-model="formData.smsCode" :placeholder="$t('pages.system.sms.codePlaceholder')" />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.sms.colCategory')" prop="category">
        <ElSelect v-model="formData.category" style="width: 100%">
          <ElOption :label="$t('pages.system.sms.categoryAlibaba')" value="alibaba" />
          <ElOption :label="$t('pages.system.sms.categoryTencent')" value="tencent" />
          <ElOption :label="$t('pages.system.sms.categoryHuawei')" value="huawei" />
          <ElOption :label="$t('pages.system.sms.categoryQiniu')" value="qiniu" />
          <ElOption :label="$t('pages.system.sms.categoryYunpian')" value="yunpian" />
          <ElOption :label="$t('pages.system.sms.categoryCtyun')" value="ctyun" />
        </ElSelect>
      </ElFormItem>
      <ElFormItem label="AccessKey" prop="accessKey">
        <ElInput
          v-model="formData.accessKey"
          :placeholder="$t('pages.system.sms.accessKeyPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem label="SecretKey" prop="secretKey">
        <ElInput
          v-model="formData.secretKey"
          :placeholder="$t('pages.system.sms.secretKeyPlaceholder')"
          show-password
          autocomplete="new-password"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.sms.colSignature')" prop="signature">
        <ElInput
          v-model="formData.signature"
          :placeholder="$t('pages.system.sms.signaturePlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.sms.colTemplate')" prop="templateId">
        <ElInput
          v-model="formData.templateId"
          :placeholder="$t('pages.system.sms.templatePlaceholder')"
        />
      </ElFormItem>
      <template v-if="formData.category === 'huawei'">
        <ElFormItem :label="$t('pages.system.sms.colEndpoint')" prop="endpoint">
          <ElInput
            v-model="formData.endpoint"
            :placeholder="$t('pages.system.sms.endpointPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.sms.colSender')" prop="sender">
          <ElInput
            v-model="formData.sender"
            :placeholder="$t('pages.system.sms.senderPlaceholder')"
          />
        </ElFormItem>
      </template>
      <ElFormItem
        v-if="['qiniu', 'yunpian', 'ctyun'].includes(formData.category)"
        :label="$t('pages.system.sms.colTemplateVar')"
        prop="templateVar"
      >
        <ElInput
          v-model="formData.templateVar"
          :placeholder="$t('pages.system.sms.templateVarPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.sms.remarkLabel')">
        <ElInput
          v-model="formData.remark"
          type="textarea"
          :placeholder="$t('pages.system.sms.remarkLabel')"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('pages.system.sms.submitBtn')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import type { FormInstance, FormRules } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  interface Props {
    visible: boolean
    type: string
    smsData?: Record<string, any>
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: Record<string, any>): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const defaults = (): Record<string, any> => ({
    id: undefined,
    name: '',
    smsCode: '',
    category: 'alibaba',
    accessKey: '',
    secretKey: '',
    signature: '',
    templateId: '',
    endpoint: '',
    sender: '',
    templateVar: '',
    remark: ''
  })

  const formData = reactive<Record<string, any>>(defaults())

  const rules = computed<FormRules>(() => ({
    name: [{ required: true, message: t('pages.system.sms.namePlaceholder'), trigger: 'blur' }],
    smsCode: [{ required: true, message: t('pages.system.sms.ruleCode'), trigger: 'blur' }],
    category: [{ required: true, message: t('pages.system.sms.ruleCategory'), trigger: 'change' }]
  }))

  watch(
    () => [props.visible, props.smsData],
    ([visible]) => {
      if (visible) {
        Object.assign(formData, defaults(), props.smsData || {})
        nextTick(() => formRef.value?.clearValidate())
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value || props.saving) return
    const valid = await formRef.value.validate().catch(() => false)
    if (valid) {
      emit('submit', { ...formData })
    }
  }
</script>
