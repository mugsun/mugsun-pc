<!-- 部门新增/编辑弹窗（对接后端 /system/dept/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.dept.addDept') : $t('pages.system.dept.editDept')"
    width="min(560px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElForm ref="formRef" :model="formData" :rules="rules" label-width="auto">
      <ElFormItem :label="$t('pages.system.dept.fields.parent')" prop="parentId">
        <ElSelect
          v-model="formData.parentId"
          :placeholder="$t('pages.system.dept.placeholder.parent')"
          class="w-full"
          style="width: 100%"
        >
          <ElOption :label="$t('pages.system.dept.topDept')" :value="0" />
          <ElOption
            v-for="opt in selectableDeptOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </ElSelect>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.dept.fields.deptName')" prop="deptName">
        <ElInput
          v-model="formData.deptName"
          :placeholder="$t('pages.system.dept.placeholder.deptName')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.dept.fields.fullName')" prop="fullName">
        <ElInput
          v-model="formData.fullName"
          :placeholder="$t('pages.system.dept.placeholder.fullName')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.dept.fields.category')" prop="category">
        <ElSelect
          v-model="formData.category"
          :placeholder="$t('pages.system.dept.placeholder.category')"
          class="w-full"
          style="width: 100%"
        >
          <ElOption :label="$t('pages.system.dept.categoryCompany')" value="company" />
          <ElOption :label="$t('pages.system.dept.categoryDept')" value="dept" />
          <ElOption :label="$t('pages.system.dept.categoryTeam')" value="team" />
        </ElSelect>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.dept.fields.leader')" prop="leaderId">
        <ElSelect
          v-model="formData.leaderId"
          :placeholder="$t('pages.system.dept.placeholder.leader')"
          filterable
          clearable
          class="w-full"
          style="width: 100%"
        >
          <ElOption
            v-for="opt in leaderOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </ElSelect>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.dept.fields.sort')" prop="sort">
        <ElInputNumber v-model="formData.sort" :min="0" class="w-full" style="width: 100%" />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('table.form.submit')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'

  import type { DeptForm } from '../deptTreeUtils'

  interface Props {
    visible: boolean
    type: string
    deptData?: DeptForm
    deptOptions?: Array<{ label: string; value: string }>
    leaderOptions?: Array<{ label: string; value: string }>
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: DeptForm): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()

  const formData = reactive<DeptForm>({
    id: undefined,
    parentId: 0,
    deptName: '',
    fullName: '',
    category: 'dept',
    leaderId: undefined,
    sort: 0
  })

  const rules = computed<FormRules>(() => ({
    deptName: [
      { required: true, message: t('pages.system.dept.placeholder.deptName'), trigger: 'blur' }
    ],
    fullName: [
      { required: true, message: t('pages.system.dept.placeholder.fullName'), trigger: 'blur' }
    ],
    category: [
      { required: true, message: t('pages.system.dept.placeholder.category'), trigger: 'change' }
    ]
  }))

  const selectableDeptOptions = computed(() =>
    (props.deptOptions || []).filter((opt) => String(opt.value) !== String(formData.id ?? ''))
  )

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
    () => [props.visible, props.type, props.deptData] as const,
    ([visible]) => {
      if (visible) {
        const d = props.deptData || {}
        Object.assign(formData, {
          id: d.id ?? undefined,
          parentId: d.parentId ?? 0,
          deptName: d.deptName ?? '',
          fullName: d.fullName ?? '',
          category: d.category || 'dept',
          leaderId: d.leaderId ?? undefined,
          sort: d.sort ?? 0
        })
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
        emit('submit', { ...formData })
      }
    })
  }
</script>
