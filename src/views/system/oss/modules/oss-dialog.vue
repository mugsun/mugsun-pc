<!-- 存储配置新增/编辑弹窗（对接后端 /system/oss/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :close-on-press-escape="!saving"
    :show-close="!saving"
    :title="type === 'add' ? $t('pages.system.oss.addBtn') : $t('pages.system.oss.editTitle')"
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
      :label-position="width <= 640 ? 'top' : 'right'"
      :disabled="saving"
      class="oss-dialog-form"
      autocomplete="off"
    >
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.oss.colName')" prop="name">
            <ElInput
              v-model="formData.name"
              :placeholder="$t('pages.system.oss.namePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.oss.colCode')" prop="ossCode">
            <ElInput
              v-model="formData.ossCode"
              :placeholder="$t('pages.system.oss.codePlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.oss.colCategory')" prop="category">
            <ElSelect v-model="formData.category" style="width: 100%">
              <ElOption :label="$t('pages.system.oss.categoryLocal')" value="local" />
              <ElOption label="MinIO" value="minio" />
              <ElOption :label="$t('pages.system.oss.categoryAliyun')" value="aliyun" />
              <ElOption :label="$t('pages.system.oss.categoryTencent')" value="tencent" />
              <ElOption :label="$t('pages.system.oss.categoryHuawei')" value="huawei" />
              <ElOption :label="$t('pages.system.oss.categoryQiniu')" value="qiniu" />
              <ElOption :label="$t('pages.system.oss.categoryS3')" value="s3" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.oss.domainLabel')">
            <ElInput
              v-model="formData.ossDomain"
              :placeholder="$t('pages.system.oss.domainPlaceholder')"
            >
              <template v-if="isSafeUrl(formData.ossDomain)" #suffix>
                <CopyUrlButton compact :url="formData.ossDomain" />
              </template>
            </ElInput>
          </ElFormItem>
        </ElCol>
        <ElCol v-if="formData.category === 'local'" :span="24">
          <ElFormItem :label="$t('pages.system.oss.pathLabel')" prop="storagePath">
            <ElInput
              v-model="formData.storagePath"
              :placeholder="$t('pages.system.oss.pathPlaceholder')"
            />
          </ElFormItem>
        </ElCol>
        <template v-else>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="Endpoint">
              <ElInput
                v-model="formData.endpoint"
                :placeholder="$t('pages.system.oss.endpointPlaceholder')"
              >
                <template v-if="isSafeUrl(formData.endpoint)" #suffix>
                  <CopyUrlButton compact :url="formData.endpoint" />
                </template>
              </ElInput>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="Bucket">
              <ElInput
                v-model="formData.bucketName"
                :placeholder="$t('pages.system.oss.bucketPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="AccessKey">
              <ElInput
                v-model="formData.accessKey"
                :placeholder="$t('pages.system.oss.accessKeyPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="SecretKey">
              <ElInput
                v-model="formData.secretKey"
                :placeholder="
                  type === 'edit'
                    ? $t('pages.system.oss.secretEditPlaceholder')
                    : $t('pages.system.oss.secretPlaceholder')
                "
                show-password
                autocomplete="new-password"
              />
            </ElFormItem>
          </ElCol>
        </template>
        <ElCol :span="24">
          <ElFormItem :label="$t('pages.system.oss.remarkLabel')">
            <ElInput
              v-model="formData.remark"
              type="textarea"
              :rows="2"
              :placeholder="$t('pages.system.oss.remarkLabel')"
            />
          </ElFormItem>
        </ElCol>
      </ElRow>
      <ElAlert
        v-if="saveFailed"
        type="error"
        :closable="false"
        :title="t('c6JobOss.job.saveFailed')"
      />
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('pages.system.oss.submitBtn')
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
  import type { DialogType } from '@/types'
  import CopyUrlButton from '../../attach/modules/copy-url-button.vue'
  import { isSafeUrl } from '../../attach/filePreflight'

  import type { fetchSaveOss } from '@/api/system-manage'

  type OssForm = Parameters<typeof fetchSaveOss>[0]
  const { width } = useWindowSize()

  interface Props {
    visible: boolean
    type: DialogType
    ossData?: OssForm
    saving?: boolean
    saveFailed?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: OssForm): void
  }

  const props = withDefaults(defineProps<Props>(), { saving: false })
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '128px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const defaults = (): OssForm => ({
    id: undefined,
    name: '',
    ossCode: '',
    category: 'local',
    endpoint: '',
    accessKey: '',
    secretKey: '',
    bucketName: '',
    ossDomain: '',
    storagePath: '',
    remark: ''
  })

  const formData = reactive<OssForm>(defaults())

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
        message: t('pages.system.oss.namePlaceholder'),
        trigger: 'blur'
      }
    ],
    ossCode: [
      { required: true, whitespace: true, message: t('pages.system.oss.ruleCode'), trigger: 'blur' }
    ],
    category: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.oss.ruleCategory'),
        trigger: 'change'
      }
    ]
  }))

  watch(
    () => [props.visible, props.ossData],
    ([visible]) => {
      if (visible) {
        Object.assign(formData, defaults(), props.ossData || {})
        markClean()
        nextTick(() => formRef.value?.clearValidate())
      }
    },
    { immediate: true }
  )

  const validating = ref(false)
  const handleSubmit = async () => {
    if (!formRef.value || props.saving || validating.value) return
    validating.value = true
    try {
      const valid = await formRef.value.validate().catch(() => false)
      if (valid && props.visible && !props.saving) emit('submit', { ...formData })
    } finally {
      validating.value = false
    }
  }
</script>

<style lang="scss" scoped>
  .oss-dialog-form {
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
