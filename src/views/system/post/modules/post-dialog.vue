<!-- 岗位新增/编辑弹窗（对接后端 /system/post/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.post.addPost') : $t('pages.system.post.editPost')"
    width="min(500px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
      <ElFormItem :label="$t('pages.system.post.fields.postName')" prop="postName">
        <ElInput
          v-model="formData.postName"
          :placeholder="$t('pages.system.post.placeholder.postName')"
          maxlength="64"
          show-word-limit
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.post.fields.postCode')" prop="postCode">
        <ElInput
          v-model="formData.postCode"
          :placeholder="$t('pages.system.post.placeholder.postCode')"
          maxlength="64"
          show-word-limit
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.post.fields.category')" prop="category">
        <ElSelect
          v-model="formData.category"
          :placeholder="$t('pages.system.post.placeholder.category')"
          class="w-full"
          style="width: 100%"
        >
          <ElOption :label="$t('pages.system.post.categoryManage')" value="manage" />
          <ElOption :label="$t('pages.system.post.categoryTech')" value="tech" />
          <ElOption :label="$t('pages.system.post.categoryBiz')" value="biz" />
        </ElSelect>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.post.fields.sort')" prop="sort">
        <ElInputNumber
          v-model="formData.sort"
          :min="0"
          :max="9999"
          class="w-full"
          style="width: 100%"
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
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'

  import type { PostForm } from '../../dept/deptTreeUtils'

  interface Props {
    visible: boolean
    type: string
    postData?: PostForm
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: PostForm): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const formLabelWidth = computed(() => (locale.value === 'en' ? '128px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const formData = reactive({
    id: undefined as number | string | undefined,
    postName: '',
    postCode: '',
    category: 'manage',
    sort: 0
  })

  const rules = computed<FormRules>(() => ({
    postName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.post.placeholder.postName'),
        trigger: 'blur'
      },
      {
        max: 64,
        message: t('pages.system.post.validation.postNameMax'),
        trigger: 'blur'
      }
    ],
    postCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.post.placeholder.postCode'),
        trigger: 'blur'
      },
      {
        pattern: /^[A-Za-z][A-Za-z0-9_-]{0,63}$/,
        message: t('pages.system.post.validation.postCodeFormat'),
        trigger: 'blur'
      }
    ],
    category: [
      { required: true, message: t('pages.system.post.placeholder.category'), trigger: 'change' }
    ],
    sort: [
      {
        type: 'number',
        min: 0,
        max: 9999,
        message: t('pages.system.post.validation.sortRange'),
        trigger: 'change'
      }
    ]
  }))

  const dirtyGuard = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  watch(
    () => [props.visible, props.type, props.postData] as const,
    ([visible]) => {
      if (visible) {
        const src = props.postData || {}
        // 仅显式回填白名单字段，杜绝编辑切新增时残留 tenantId/createTime/updateTime/isDeleted 等后端元数据
        formData.id = src.id
        formData.postName = typeof src.postName === 'string' ? src.postName : ''
        formData.postCode = typeof src.postCode === 'string' ? src.postCode : ''
        formData.category = src.category || 'manage'
        formData.sort = typeof src.sort === 'number' ? src.sort : 0
        markClean()
        beginOpen()
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value || props.saving) return
    const current = captureOpen()
    await formRef.value.validate((valid) => {
      if (valid && current()) {
        emit('submit', {
          ...(formData.id !== undefined ? { id: formData.id } : {}),
          postName: formData.postName.trim(),
          postCode: formData.postCode.trim(),
          category: formData.category,
          sort: formData.sort ?? 0
        })
      }
    })
  }
</script>
