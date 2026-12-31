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
      <ElFormItem :label="t('c6JobOss.param.type')">
        <ElSelect v-model="mode">
          <ElOption
            v-for="item in paramModes"
            :key="item"
            :value="item"
            :label="t('c6JobOss.param.' + item)"
          />
        </ElSelect>
        <span v-if="mode === 'auto'" class="param-hint" aria-live="polite">
          {{ t('c6JobOss.param.detected', { type: t('c6JobOss.param.' + effectiveType) }) }}
        </span>
      </ElFormItem>
      <ElFormItem
        :label="$t('pages.system.param.fields.paramValue')"
        prop="paramValue"
        class="rr-block"
        data-track-mask
      >
        <ElInput
          v-model="formData.paramValue"
          :type="isSensitiveParam(formData) ? 'password' : 'text'"
          autocomplete="new-password"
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
  import { computed, reactive, ref, watch, nextTick } from 'vue'
  import {
    paramModes,
    inferParamType,
    validateParamValue,
    isSensitiveParam,
    type ParamMode,
    type ParamForm
  } from '../paramGuard'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'

  interface Props {
    visible: boolean
    type: string
    paramData?: ParamForm
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: ParamForm): void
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

  const mode = ref<ParamMode>('auto')
  const effectiveType = computed(() =>
    mode.value === 'auto' ? inferParamType(formData.paramValue, formData.paramKey) : mode.value
  )
  watch([mode, () => formData.paramKey], () => {
    if (props.visible && formData.paramValue) {
      void formRef.value?.validateField('paramValue').catch(() => false)
    }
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
    paramValue: [
      {
        max: 255,
        message: t('pages.system.param.validation.paramValueMax'),
        trigger: ['change', 'blur']
      },
      {
        required: !formData.sensitive,
        validator: (_rule, value: string, done) => {
          if (!value?.trim()) {
            done(
              formData.sensitive
                ? undefined
                : new Error(t('pages.system.param.placeholder.paramValue'))
            )
          } else if (!validateParamValue(value, effectiveType.value)) {
            done(new Error(t('c6JobOss.param.invalid.' + effectiveType.value)))
          } else done()
        },
        trigger: ['change', 'blur']
      }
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
        formData.paramValue = src.sensitive ? '' : (src.paramValue ?? '')
        mode.value = 'auto'
        formData.remark = typeof src.remark === 'string' ? src.remark : ''
        formData.sensitive = Boolean(src.sensitive)
        markClean()
        nextTick(() => formRef.value?.clearValidate())
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value || props.saving) return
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
  :deep(.el-form-item__error) {
    position: static;
    width: 100%;
    line-height: 1.4;
  }

  .param-hint {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
