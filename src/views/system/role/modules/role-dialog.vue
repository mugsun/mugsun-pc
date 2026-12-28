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
    <ElForm ref="formRef" :model="formData" :rules="rules" :label-width="formLabelWidth">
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
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import { fetchDeptOptions } from '@/api/system-manage'
  import { fetchRoleDeptIds } from '@/api/role'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'

  interface Props {
    visible: boolean
    type: string
    roleData?: Record<string, any>
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: Record<string, any>): void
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
  const deptTree = ref<any[]>([])

  const formData = reactive({
    id: undefined as number | string | undefined,
    roleName: '',
    roleCode: '',
    dataScope: 1,
    deptIds: [] as (number | string)[],
    sort: 0
  })

  const { markClean, beforeClose } = useFormDirtyGuard(() => formData, {
    enabled: () => props.visible
  })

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

  const loadDeptTree = async () => {
    if (!deptTree.value.length) {
      deptTree.value = (await fetchDeptOptions()) || []
    }
  }

  watch(
    () => [props.visible, props.roleData] as const,
    async ([visible]) => {
      if (visible) {
        const src = props.roleData || {}
        // 仅显式回填白名单字段，杜绝编辑切新增时残留 tenantId/createTime/updateTime/isDeleted/customSql 等元数据
        formData.id = src.id
        formData.roleName = typeof src.roleName === 'string' ? src.roleName : ''
        formData.roleCode = typeof src.roleCode === 'string' ? src.roleCode : ''
        formData.dataScope = typeof src.dataScope === 'number' ? src.dataScope : 1
        formData.sort = typeof src.sort === 'number' ? src.sort : 0
        formData.deptIds = []
        markClean()
        loadDeptTree()
        // 编辑态且为自定义部门：回显已配置的可见部门
        if (formData.id && formData.dataScope === 5) {
          formData.deptIds = (await fetchRoleDeptIds(formData.id)) || []
        }
        nextTick(() => {
          formRef.value?.clearValidate()
          markClean()
        })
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
          roleName: formData.roleName.trim(),
          roleCode: formData.roleCode.trim(),
          dataScope: formData.dataScope,
          deptIds: formData.dataScope === 5 ? [...formData.deptIds] : [],
          sort: formData.sort ?? 0
        })
      }
    })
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
