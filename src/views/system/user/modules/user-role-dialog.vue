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
    <ElAlert
      v-if="batchUsers?.length"
      type="info"
      :closable="false"
      :title="$t('c6OrgDict.user.appendHint')"
      :description="preview(batchUsers)"
    />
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
        <div v-else-if="!loading" class="role-empty" role="status">{{ $t('common.noData') }}</div>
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
  import { computed, watch, onDeactivated, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import { fetchRoleSelect } from '@/api/role'
  import { fetchUserRoleIds, grantUser } from '@/api/user'

  import type { UserTarget } from '../userOrgTreeUtils'
  import { useUserImpact } from '../useUserBatchActions'

  interface Props {
    visible: boolean
    userData?: UserTarget
    batchUsers?: UserTarget[]
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const { preview, confirmChange, applyToUsers } = useUserImpact()
  const batchSaving = ref(false)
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
    saving,
    canSave: ready,
    changes,
    generation,
    open,
    retry,
    close,
    submit
  } = useGrantEditor<Awaited<ReturnType<typeof fetchRoleSelect>>[number]>(async (id) => {
    if (props.batchUsers?.length) return { options: await fetchRoleSelect(), checked: [] }
    const [options, checked] = await Promise.all([fetchRoleSelect(), fetchUserRoleIds(id)])
    return { options, checked }
  })

  const submitting = computed(() => saving.value || batchSaving.value)
  const canSave = computed(() => ready.value && !batchSaving.value)
  const { beforeGrantClose, cancelGrant } = useGrantDirtyGuard(dialogVisible, changes, generation)
  const dialogTitle = computed(() => {
    if (props.batchUsers?.length) return t('c6OrgDict.user.addRoles')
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
    () => (props.visible ? (props.batchUsers?.[0]?.id ?? props.userData?.id) : null),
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
    if (props.batchUsers?.length) {
      const users = [...props.batchUsers]
      const roles = [...checkedRoles.value]
      if (!roles.length) {
        ElMessage.warning(t('c6OrgDict.user.selectRoles'))
        return
      }
      const seq = generation.value
      const active = () => props.visible && generation.value === seq
      const names = roleOptions.value
        .filter((opt) => isRoleChecked(opt.value))
        .map((opt) => opt.label)
      batchSaving.value = true
      try {
        const ok = await confirmChange(
          users,
          t('c6OrgDict.user.addRoles'),
          t('c6OrgDict.user.roles', { roles: names.join(', ') })
        )
        if (!ok || !active()) return
        await applyToUsers(
          users,
          async (id) => {
            const current = await fetchUserRoleIds(id)
            if (!active()) return
            const existing = new Set(current.map(String))
            const additions = roles.filter((role) => !existing.has(String(role)))
            if (additions.length) await grantUser(id, [...current, ...additions])
          },
          active
        )
        if (!active()) return
        dialogVisible.value = false
        emit('success')
      } finally {
        batchSaving.value = false
      }
      return
    }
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
