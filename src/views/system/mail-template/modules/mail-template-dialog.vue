<!-- 邮件模板新增/编辑弹窗（对接后端 /system/mail-template/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="
      type === 'add'
        ? $t('pages.system.mailTemplate.addBtn')
        : $t('pages.system.mailTemplate.editTitle')
    "
    width="min(560px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" label-width="auto">
      <ElFormItem :label="$t('pages.system.mailTemplate.colCode')" prop="code">
        <ElInput
          v-model="formData.code"
          :disabled="type === 'edit'"
          :placeholder="$t('pages.system.mailTemplate.codePlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.mailTemplate.colName')" prop="name">
        <ElInput
          v-model="formData.name"
          :placeholder="$t('pages.system.mailTemplate.namePlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.mailTemplate.colSubject')" prop="subject">
        <ElInput
          v-model="formData.subject"
          :placeholder="$t('pages.system.mailTemplate.subjectPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.mailTemplate.contentLabel')" prop="content">
        <ElInput
          v-model="formData.content"
          type="textarea"
          :rows="4"
          :placeholder="
            $t('pages.system.mailTemplate.contentPlaceholder', {
              key: '{key}',
              code: '{code}'
            })
          "
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.mailTemplate.colStatus')">
        <ElSwitch v-model="formData.status" :active-value="1" :inactive-value="0" />
      </ElFormItem>
    </ElForm>
    <TemplateVarPreview
      v-if="dialogVisible"
      :key="formData.id ?? 'new'"
      :subject="formData.subject"
      :content="formData.content"
    />
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('pages.system.mailTemplate.submitBtn')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import TemplateVarPreview from '@/views/system/shared/TemplateVarPreview.vue'
  import { computed, nextTick, reactive, ref, watch } from 'vue'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { FormInstance, FormRules } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  type MailTemplate = {
    id?: string | number
    code: string
    name: string
    subject: string
    content: string
    status: number
  }

  interface Props {
    visible: boolean
    type: string
    templateData?: Partial<MailTemplate>
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: MailTemplate): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const formData = reactive<MailTemplate>({
    id: undefined,
    code: '',
    name: '',
    subject: '',
    content: '',
    status: 1
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const rules = computed<FormRules>(() => ({
    code: [
      { required: true, message: t('pages.system.mailTemplate.ruleCode'), trigger: 'blur' },
      {
        pattern: /^[a-z][a-z0-9_]{0,63}$/,
        message: t('pages.system.mailTemplate.ruleCodeFormat'),
        trigger: 'blur'
      }
    ],
    name: [
      {
        required: true,
        message: t('pages.system.mailTemplate.namePlaceholder'),
        trigger: 'blur'
      }
    ],
    subject: [
      {
        required: true,
        message: t('pages.system.mailTemplate.subjectPlaceholder'),
        trigger: 'blur'
      }
    ],
    content: [
      { required: true, message: t('pages.system.mailTemplate.ruleContent'), trigger: 'blur' }
    ]
  }))

  watch(
    () => [props.visible, props.templateData],
    ([visible]) => {
      if (visible) {
        const d = props.templateData || {}
        Object.assign(formData, {
          id: d.id ?? undefined,
          code: d.code ?? '',
          name: d.name ?? '',
          subject: d.subject ?? '',
          content: d.content ?? '',
          status: d.status ?? 1
        })
        markClean()
        nextTick(() => formRef.value?.clearValidate())
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (props.saving || !formRef.value) return
    await formRef.value.validate((valid) => {
      if (valid) {
        emit('submit', { ...formData })
      }
    })
  }
</script>
