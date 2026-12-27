<!-- 用户角色授权弹窗（对接 /system/user/grant，回显 /role-ids） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="min(460px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <div v-loading="loading" class="art-tree-panel">
      <div class="art-tree-panel__header role-panel-header">
        <div class="role-panel-actions">
          <ElButton
            data-gate-ignore="shell"
            size="small"
            link
            type="primary"
            :disabled="!roleOptions.length"
            @click="selectAllRoles"
            >{{ $t('pages.system.topMenu.selectAll') }}</ElButton
          >
          <ElButton
            data-gate-ignore="shell"
            size="small"
            link
            :disabled="!checkedRoles.length"
            @click="clearAllRoles"
            >{{ $t('pages.system.topMenu.clearChecked') }}</ElButton
          >
        </div>
        <span class="art-tree-panel__count">{{ selectedCountText }}</span>
      </div>
      <div class="art-tree-panel__body role-panel-body">
        <ElCheckboxGroup v-if="roleOptions.length" v-model="checkedRoles" class="role-list">
          <div
            v-for="opt in roleOptions"
            :key="opt.value"
            class="role-item"
            :class="{ 'is-checked': isRoleChecked(opt.value) }"
          >
            <ElCheckbox :value="opt.value" class="role-checkbox">{{ opt.label }}</ElCheckbox>
          </div>
        </ElCheckboxGroup>
        <div v-else class="role-empty">{{ $t('common.noData') }}</div>
      </div>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="submitting"
          @click="handleSubmit"
          >{{ $t('pages.system.user.save') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { fetchRoleSelect } from '@/api/role'
  import { fetchUserRoleIds, grantUser } from '@/api/user'

  interface Props {
    visible: boolean
    userData?: Record<string, any>
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const roleOptions = ref<Array<{ label: string; value: string }>>([])
  const checkedRoles = ref<Array<string | number>>([])
  const loading = ref(false)
  const submitting = ref(false)

  const dialogTitle = computed(() => {
    const u = props.userData?.username
    return u ? `${t('pages.system.user.grantTitle')} — ${u}` : t('pages.system.user.grantTitle')
  })

  const selectedCountText = computed(() =>
    locale.value === 'en'
      ? `${checkedRoles.value.length} selected`
      : `已选 ${checkedRoles.value.length} 项`
  )

  const isRoleChecked = (val: string | number): boolean =>
    checkedRoles.value.some((item) => String(item) === String(val))

  const selectAllRoles = (): void => {
    checkedRoles.value = roleOptions.value.map((opt) => opt.value)
  }

  const clearAllRoles = (): void => {
    checkedRoles.value = []
  }

  watch(
    () => props.visible,
    async (visible) => {
      if (visible && props.userData?.id) {
        checkedRoles.value = []
        loading.value = true
        try {
          const [roles, assigned] = await Promise.all([
            fetchRoleSelect(),
            fetchUserRoleIds(props.userData.id)
          ])
          roleOptions.value = roles || []
          checkedRoles.value = assigned || []
        } catch {
          // HTTP 拦截器已提示错误
        } finally {
          loading.value = false
        }
      }
    }
  )

  const handleSubmit = async (): Promise<void> => {
    if (!props.userData?.id) return
    submitting.value = true
    try {
      await grantUser(props.userData.id, checkedRoles.value)
      ElMessage.success(t('pages.system.user.grantSuccess'))
      dialogVisible.value = false
      emit('success')
    } finally {
      submitting.value = false
    }
  }
</script>

<style scoped>
  .role-panel-header {
    justify-content: space-between;
  }

  .role-panel-actions {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }

  .role-panel-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  /* 角色多时列表限高内滚，底边距留足防末行被裁 */
  .role-panel-body {
    max-height: 320px;
    padding-bottom: 12px;
  }

  .role-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .role-item {
    display: flex;
    align-items: center;
    height: 34px;
    border-radius: var(--art-radius-sm, 6px);
    transition: background-color 0.15s ease;
  }

  .role-item:hover {
    background-color: var(--art-hover-color);
  }

  .role-item.is-checked {
    background-color: var(--art-el-active-color);
  }

  .role-checkbox {
    display: flex;
    align-items: center;
    width: 100%;
    height: 34px;
    padding: 0 10px;
    margin-right: 0;
  }

  .role-empty {
    padding: 20px 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }
</style>
