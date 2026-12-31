<!-- 用户角色授权弹窗（对接 /system/user/grant，回显 /role-ids） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeGrantClose"
    :title="dialogTitle"
    width="min(460px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElAlert v-if="failed" type="error" :closable="false" :title="$t('common.session.loadFailed')">
      <ElButton data-gate-action="query" type="primary" link @click="retry">{{
        $t('common.session.retry')
      }}</ElButton>
    </ElAlert>
    <p v-if="changes.added || changes.removed" role="status">{{
      $t('common.session.changes', changes)
    }}</p>
    <div v-if="!failed" v-loading="loading" class="art-tree-panel" :inert="!canSave">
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
        <ElCheckboxGroup
          v-if="roleOptions.length"
          v-model="checkedRoles"
          :disabled="!canSave"
          class="role-list"
        >
          <div
            v-for="opt in roleOptions"
            :key="opt.value"
            class="role-item"
            :class="{ 'is-checked': isRoleChecked(opt.value) }"
          >
            <ElCheckbox :value="opt.value" class="role-checkbox">{{ opt.label }}</ElCheckbox>
          </div>
        </ElCheckboxGroup>
        <div v-else-if="!loading" class="role-empty">{{ $t('common.noData') }}</div>
      </div>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="cancelGrant">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="submitting"
          :disabled="!canSave"
          @click="handleSubmit"
          >{{ $t('pages.system.user.save') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import {
    useGrantEditor,
    useGrantDirtyGuard
  } from '@/views/system/role/modules/role-permission-dialog.vue'
  import { computed, watch, onDeactivated } from 'vue'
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

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => {
      if (!value) close()
      emit('update:visible', value)
    }
  })

  const {
    options: roleOptions,
    checked: checkedRoles,
    loading,
    failed,
    saving: submitting,
    canSave,
    changes,
    generation,
    open,
    retry,
    close,
    submit
  } = useGrantEditor<Awaited<ReturnType<typeof fetchRoleSelect>>[number]>(async (id) => {
    const [options, checked] = await Promise.all([fetchRoleSelect(), fetchUserRoleIds(id)])
    return { options, checked }
  })

  const { beforeGrantClose, cancelGrant } = useGrantDirtyGuard(dialogVisible, changes, generation)
  const dialogTitle = computed(() => {
    const u = props.userData?.username
    return u ? `${t('pages.system.user.grantTitle')} — ${u}` : t('pages.system.user.grantTitle')
  })

  const selectedCountText = computed(() =>
    t('common.session.selected', { count: checkedRoles.value.length })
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
    () => (props.visible ? props.userData?.id : null),
    (id) => {
      if (id == null) close()
      else void open(id)
    },
    { immediate: true, flush: 'sync' }
  )
  onDeactivated(() => {
    if (props.visible) dialogVisible.value = false
  })

  const handleSubmit = async () => {
    if (!props.visible || !canSave.value) return
    if (await submit(props.userData?.username || String(props.userData?.id), grantUser)) {
      ElMessage.success(t('pages.system.user.grantSuccess'))
      dialogVisible.value = false
      emit('success')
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
