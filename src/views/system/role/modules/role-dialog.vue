<!-- 角色新增/编辑弹窗（对接后端 /system/role/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="type === 'add' ? $t('pages.system.role.addRole') : $t('pages.system.role.editRole')"
    width="min(500px, 94vw)"
    align-center
    :close-on-click-modal="false"
    :before-close="beforeClose"
  >
    <ElAlert
      v-if="deptFailed"
      type="error"
      :closable="false"
      :title="$t('common.session.loadFailed')"
    >
      <ElButton data-gate-action="query" type="primary" link @click="loadDepartments">{{
        $t('common.session.retry')
      }}</ElButton>
    </ElAlert>
    <p v-if="changes.added || changes.removed" role="status">{{
      $t('common.session.changes', changes)
    }}</p>
    <ElForm
      v-loading="deptLoading"
      :disabled="!canEdit || saving || reviewing"
      ref="formRef"
      :model="formData"
      :rules="rules"
      :label-width="formLabelWidth"
    >
      <ElFormItem :label="$t('pages.system.role.fields.roleName')" prop="roleName">
        <ElInput
          v-model="formData.roleName"
          :placeholder="$t('pages.system.role.placeholder.roleName')"
          maxlength="64"
          show-word-limit
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.role.fields.roleCode')" prop="roleCode">
        <ElInput
          v-model="formData.roleCode"
          :disabled="type === 'edit'"
          :placeholder="$t('pages.system.role.placeholder.roleCode')"
          maxlength="64"
          show-word-limit
        />
        <div v-if="type === 'edit'" class="field-hint">{{
          $t('pages.system.role.codeLocked')
        }}</div>
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.role.fields.dataScope')" prop="dataScope">
        <ElSelect v-model="formData.dataScope" class="w-full" style="width: 100%">
          <ElOption :label="$t('pages.system.role.scope.all')" :value="1" />
          <ElOption :label="$t('pages.system.role.scope.dept')" :value="2" />
          <ElOption :label="$t('pages.system.role.scope.deptAndChildren')" :value="3" />
          <ElOption :label="$t('pages.system.role.scope.self')" :value="4" />
          <ElOption :label="$t('pages.system.role.scope.custom')" :value="5" />
        </ElSelect>
      </ElFormItem>
      <ElFormItem
        v-if="formData.dataScope === 5"
        :label="$t('pages.system.role.fields.deptIds')"
        prop="deptIds"
      >
        <ElTreeSelect
          v-model="formData.deptIds"
          :data="deptTree"
          multiple
          show-checkbox
          check-strictly
          node-key="id"
          :props="{ label: 'deptName', children: 'children' }"
          :render-after-expand="false"
          :placeholder="$t('pages.system.role.placeholder.deptIds')"
          class="w-full"
          style="width: 100%"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.role.fields.sort')" prop="sort">
        <ElInputNumber
          v-model="formData.sort"
          :min="0"
          :max="9999"
          class="w-full"
          style="width: 100%"
        />
      </ElFormItem>
      <ElAlert
        v-if="props.type === 'edit' && canEdit && scopeDiff.changed"
        data-testid="role-scope-review"
        :type="scopeDiff.highRisk ? 'warning' : 'info'"
        :closable="false"
        :title="scopeLabel(scopeDiff.from) + ' → ' + scopeLabel(scopeDiff.to)"
        show-icon
      >
        {{
          t('c5RbacTenant.role.departments', {
            added: scopeDiff.added.length,
            removed: scopeDiff.removed.length
          })
        }}
        <div v-if="scopeDiff.expandedToAll">{{ t('c5RbacTenant.role.allRisk') }}</div>
        <div v-if="scopeDiff.removed.length">{{ t('c5RbacTenant.role.deptRisk') }}</div>
      </ElAlert>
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
          :disabled="!canEdit || reviewing"
          @click="handleSubmit"
          >{{ $t('table.form.submit') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, watch, ref, reactive, onDeactivated } from 'vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { useGrantReview } from './role-permission-dialog.vue'
  import { diffDataScope, type RoleDialogRow, type RoleDialogForm } from './roleGrantDiff'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import { fetchDeptOptions } from '@/api/system-manage'
  import { fetchRoleDeptIds } from '@/api/role'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from './useDialogSession'

  interface Props {
    visible: boolean
    type: string
    roleData?: RoleDialogRow
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: RoleDialogForm): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const formLabelWidth = computed(() => (locale.value === 'en' ? '148px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const formRef = ref<FormInstance>()
  type Id = string | number
  const departments = useAsyncSession<{ tree: Record<string, unknown>[]; ids: Id[] }, Id>()
  const deptTree = computed(() => departments.data.value?.tree ?? [])
  const reviewing = ref(false)
  const originallyCustom = computed(() => props.type === 'edit' && props.roleData?.dataScope === 5)

  const formData = reactive({
    id: undefined as number | string | undefined,
    roleName: '',
    roleCode: '',
    dataScope: 1,
    deptIds: [] as (number | string)[],
    sort: 0
  })

  const dirtyGuard = useFormDirtyGuard(() => formData, {
    enabled: () => props.visible
  })
  const { markClean, beforeClose, beginOpen } = useDialogSession(dialogVisible, dirtyGuard, formRef)

  const handleCancel = () => {
    void beforeClose(() => {
      dialogVisible.value = false
    })
  }

  const rules = computed<FormRules>(() => ({
    roleName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.role.placeholder.roleName'),
        trigger: 'blur'
      },
      { max: 64, message: t('pages.system.role.validation.roleNameMax'), trigger: 'blur' }
    ],
    roleCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.role.placeholder.roleCode'),
        trigger: 'blur'
      },
      {
        pattern: /^[A-Za-z][A-Za-z0-9_-]{0,63}$/,
        message: t('pages.system.role.validation.roleCodeFormat'),
        trigger: 'blur'
      }
    ],
    sort: [
      {
        type: 'number',
        min: 0,
        max: 9999,
        message: t('pages.system.role.validation.sortRange'),
        trigger: 'change'
      }
    ]
  }))

  const needsDepartments = computed(() => originallyCustom.value || formData.dataScope === 5)
  const scopeKeys = ['', 'all', 'dept', 'deptAndChildren', 'self', 'custom']
  const scopeLabel = (value: number) => t('pages.system.role.scope.' + scopeKeys[value])
  const scopeDiff = computed(() =>
    diffDataScope(
      {
        dataScope: typeof props.roleData?.dataScope === 'number' ? props.roleData.dataScope : 1,
        deptIds: departments.data.value?.ids
      },
      formData
    )
  )
  const deptLoading = computed(
    () => needsDepartments.value && departments.status.value === 'loading'
  )
  const deptFailed = computed(() => needsDepartments.value && departments.status.value === 'error')
  const canEdit = computed(
    () =>
      props.visible &&
      (props.type === 'add' || (formData.id != null && formData.id === props.roleData?.id)) &&
      (!needsDepartments.value || departments.status.value === 'ready')
  )
  const { changes, review, cancelReview } = useGrantReview(
    () => departments.data.value?.ids ?? [],
    () => (formData.dataScope === 5 ? formData.deptIds : [])
  )

  const loadDepartments = () => {
    const id = formData.id
    const original = originallyCustom.value
    const baseline = { ...formData }
    if (!props.visible || !needsDepartments.value || (original && id == null)) return
    return departments.run(
      id ?? 'add',
      async () => {
        const [tree, ids] = await Promise.all([
          fetchDeptOptions(),
          original && id != null ? fetchRoleDeptIds(id) : []
        ])
        if (
          !Array.isArray(tree) ||
          !Array.isArray(ids) ||
          !ids.every((key) => typeof key === 'string' || typeof key === 'number')
        ) {
          throw new Error('Invalid department data')
        }
        return { tree, ids }
      },
      {
        onSuccess: ({ ids }) => {
          formData.deptIds = [...ids]
          if (original) markClean({ ...baseline, deptIds: ids })
        }
      }
    )
  }

  watch(
    [() => props.visible, () => props.type, () => props.roleData?.id],
    ([visible]) => {
      departments.reset()
      cancelReview()
      reviewing.value = false
      formData.deptIds = []
      if (!visible) return
      const src = props.type === 'edit' ? (props.roleData ?? {}) : {}
      formData.id = src.id
      formData.roleName = typeof src.roleName === 'string' ? src.roleName : ''
      formData.roleCode = typeof src.roleCode === 'string' ? src.roleCode : ''
      formData.dataScope = typeof src.dataScope === 'number' ? src.dataScope : 1
      formData.sort = typeof src.sort === 'number' ? src.sort : 0
      markClean()
      void loadDepartments()
      beginOpen()
    },
    { immediate: true }
  )
  watch(
    () => formData.dataScope,
    (scope) => {
      if (scope === 5 && departments.status.value === 'idle') void loadDepartments()
    }
  )
  onDeactivated(() => {
    if (props.visible) dialogVisible.value = false
  })

  const handleSubmit = async () => {
    if (!formRef.value || !canEdit.value || props.saving || reviewing.value) return
    const seq = departments.seq.value
    reviewing.value = true
    try {
      if (
        !(await formRef.value.validate().catch(() => false)) ||
        seq !== departments.seq.value ||
        !canEdit.value
      )
        return
      if (!(await review(formData.roleName)) || seq !== departments.seq.value || !canEdit.value)
        return
      emit('submit', {
        ...(formData.id !== undefined ? { id: formData.id } : {}),
        roleName: formData.roleName.trim(),
        roleCode: formData.roleCode.trim(),
        dataScope: formData.dataScope,
        deptIds: formData.dataScope === 5 ? [...formData.deptIds] : [],
        sort: formData.sort ?? 0
      })
    } finally {
      if (seq === departments.seq.value) reviewing.value = false
    }
  }

  defineExpose({ markClean })
</script>

<style scoped>
  .field-hint {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
