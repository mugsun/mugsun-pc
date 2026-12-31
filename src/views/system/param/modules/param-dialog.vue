<!-- 参数新增/编辑弹窗（对接后端 /system/param/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.param.addParam') : $t('pages.system.param.editParam')"
    width="min(500px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
      <ElFormItem :label="$t('pages.system.param.fields.paramName')" prop="paramName">
        <ElInput
          v-model="formData.paramName"
          :placeholder="$t('pages.system.param.placeholder.paramName')"
          maxlength="128"
          show-word-limit
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.param.fields.paramKey')" prop="paramKey">
        <ElInput
          v-model="formData.paramKey"
          :disabled="type === 'edit'"
          :placeholder="$t('pages.system.param.placeholder.paramKey')"
          maxlength="128"
          show-word-limit
        />
        <div v-if="type === 'edit'" class="param-hint">{{
          $t('pages.system.param.keyLocked')
        }}</div>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.param.fields.paramValue')" prop="paramValue">
        <ElInput
          v-model="formData.paramValue"
          maxlength="255"
          :placeholder="
            formData.sensitive
              ? $t('pages.system.param.placeholder.paramValueKeep')
              : $t('pages.system.param.placeholder.paramValue')
          "
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.param.fields.remark')" prop="remark">
        <ElInput
          v-model="formData.remark"
          type="textarea"
          maxlength="255"
          :placeholder="$t('pages.system.param.placeholder.remark')"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          :data-gate-action="type === 'add' ? 'create' : 'edit'"
          type="primary"
          :loading="saving"
          @click="handleSubmit"
          >{{ $t('table.form.submit') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'

  interface Props {
    visible: boolean
    type: string
    paramData?: Record<string, any>
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: Record<string, any>): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const formLabelWidth = computed(() => (locale.value === 'en' ? '136px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const formData = reactive({
    id: undefined as number | string | undefined,
    paramName: '',
    paramKey: '',
    paramValue: '',
    remark: '',
    sensitive: false
  })

  const rules = computed<FormRules>(() => ({
    paramName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.param.placeholder.paramName'),
        trigger: 'blur'
      },
      { max: 128, message: t('pages.system.param.validation.paramNameMax'), trigger: 'blur' }
    ],
    paramKey: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.param.placeholder.paramKey'),
        trigger: 'blur'
      },
      {
        pattern: /^[A-Za-z][A-Za-z0-9._-]{0,127}$/,
        message: t('pages.system.param.validation.paramKeyFormat'),
        trigger: 'blur'
      }
    ],
    paramValue: formData.sensitive
      ? [{ max: 255, message: t('pages.system.param.validation.paramValueMax'), trigger: 'blur' }]
      : [
          {
            required: true,
            whitespace: true,
            message: t('pages.system.param.placeholder.paramValue'),
            trigger: 'blur'
          },
          { max: 255, message: t('pages.system.param.validation.paramValueMax'), trigger: 'blur' }
        ]
  }))

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  watch(
    () => [props.visible, props.paramData] as const,
    ([visible]) => {
      if (visible) {
        const src = props.paramData || {}
        // 仅显式回填白名单字段，杜绝编辑切新增时残留 createTime/updateTime/isDeleted 等后端元数据
        formData.id = src.id
        formData.paramName = typeof src.paramName === 'string' ? src.paramName : ''
        formData.paramKey = typeof src.paramKey === 'string' ? src.paramKey : ''
        formData.paramValue = typeof src.paramValue === 'string' ? src.paramValue : ''
        formData.remark = typeof src.remark === 'string' ? src.remark : ''
        formData.sensitive = Boolean(src.sensitive)
        markClean()
        nextTick(() => formRef.value?.clearValidate())
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value) return
    await formRef.value.validate((valid) => {
      if (valid) {
        emit('submit', {
          ...(formData.id !== undefined ? { id: formData.id } : {}),
          paramName: formData.paramName.trim(),
          paramKey: formData.paramKey.trim(),
          paramValue: formData.paramValue.trim(),
          remark: formData.remark.trim()
        })
      }
    })
  }
</script>

<style scoped>
  .param-hint {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
