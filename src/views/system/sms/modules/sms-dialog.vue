<!-- 短信配置新增/编辑弹窗（对接后端 /system/sms/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.sms.addBtn') : $t('pages.system.sms.editTitle')"
    width="min(680px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElForm
      ref="formRef"
      :model="formData"
      :rules="rules"
      :label-width="formLabelWidth"
      :label-position="width < 640 ? 'top' : 'right'"
      class="sms-dialog-form"
      autocomplete="off"
    >
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.sms.colName')" prop="name">
            <ElInput
              v-model="formData.name"
              :placeholder="$t('pages.system.sms.namePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.sms.colCode')" prop="smsCode">
            <ElInput
              v-model="formData.smsCode"
              :placeholder="$t('pages.system.sms.codePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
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
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.sms.colSignature')" prop="signature">
            <ElInput
              v-model="formData.signature"
              :placeholder="$t('pages.system.sms.signaturePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="AccessKey" prop="accessKey" class="rr-block" data-track-mask>
            <ElInput
              v-model="formData.accessKey"
              type="password"
              autocomplete="new-password"
              :placeholder="$t('pages.system.sms.accessKeyPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="SecretKey" prop="secretKey" class="rr-block" data-track-mask>
            <ElInput
              v-model="formData.secretKey"
              type="password"
              :placeholder="$t('pages.system.sms.secretKeyPlaceholder')"
              autocomplete="new-password"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.sms.colTemplate')" prop="templateId">
            <ElInput
              v-model="formData.templateId"
              :placeholder="$t('pages.system.sms.templatePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol
          v-if="['qiniu', 'yunpian', 'ctyun'].includes(formData.category ?? '')"
          :xs="24"
          :sm="12"
        >
          <ElFormItem :label="$t('pages.system.sms.colTemplateVar')" prop="templateVar">
            <ElInput
              v-model="formData.templateVar"
              :placeholder="$t('pages.system.sms.templateVarPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <template v-if="formData.category === 'huawei'">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.sms.colEndpoint')" prop="endpoint">
              <ElInput
                v-model="formData.endpoint"
                :placeholder="$t('pages.system.sms.endpointPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.sms.colSender')" prop="sender">
              <ElInput
                v-model="formData.sender"
                :placeholder="$t('pages.system.sms.senderPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
        </template>
        <ElCol :span="24">
          <ElFormItem :label="$t('pages.system.sms.remarkLabel')">
            <ElInput
              v-model="formData.remark"
              type="textarea"
              :rows="2"
              :placeholder="$t('pages.system.sms.remarkLabel')"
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
          $t('pages.system.sms.submitBtn')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, nextTick, reactive, ref, watch } from 'vue'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  import { useWindowSize } from '@vueuse/core'
  import type { SmsConfig } from '../smsConfigInspect'
  const { width } = useWindowSize()
  interface Props {
    visible: boolean
    type: string
    smsData?: SmsConfig
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: SmsConfig): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '138px' : '88px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const defaults = (): SmsConfig => ({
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

  const formData = reactive<SmsConfig>(defaults())

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const rules = computed<FormRules>(() => ({
    name: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.sms.namePlaceholder'),
        trigger: 'blur'
      }
    ],
    smsCode: [
      { required: true, whitespace: true, message: t('pages.system.sms.ruleCode'), trigger: 'blur' }
    ],
    category: [{ required: true, message: t('pages.system.sms.ruleCategory'), trigger: 'change' }],
    signature: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.sms.signatureRequired'),
        trigger: 'blur'
      }
    ],
    templateId: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.sms.templateIdRequired'),
        trigger: 'blur'
      }
    ],
    accessKey: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.sms.accessKeyRequired'),
        trigger: 'blur'
      }
    ],
    secretKey:
      props.type === 'add'
        ? [
            {
              required: true,
              whitespace: true,
              message: t('pages.system.sms.secretKeyRequired'),
              trigger: 'blur'
            }
          ]
        : []
  }))

  watch(
    () => [props.visible, props.smsData],
    ([visible]) => {
      if (visible) {
        Object.assign(formData, defaults(), props.smsData || {}, { secretKey: '' })
        markClean()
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

<style lang="scss" scoped>
  .sms-dialog-form {
    :deep(.el-form-item) {
      margin-bottom: 20px;
    }

    :deep(.el-form-item__error) {
      position: static;
      width: 100%;
      line-height: 1.4;
    }
  }
</style>
