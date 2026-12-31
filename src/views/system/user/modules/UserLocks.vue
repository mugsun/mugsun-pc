<template>
  <ElDialog
    v-model="lockVisible"
    :before-close="beforeClose"
    :title="$t('pages.system.user.lockTitle')"
    width="min(440px, 94vw)"
    :close-on-click-modal="false"
  >
    <ElForm
      ref="lockFormRef"
      :disabled="lockSaving"
      :model="lockForm"
      :rules="lockRules"
      label-width="96px"
      autocomplete="off"
    >
      <ElFormItem :label="$t('pages.system.user.fields.username')">
        <ElInput :model-value="lockForm.username" disabled />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.user.lockReason')" prop="reason">
        <ElInput
          v-model="lockForm.reason"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          :placeholder="$t('pages.system.user.lockReasonPlaceholder')"
        />
      </ElFormItem>
      <ElFormItem :label="$t('pages.system.user.lockMinutes')" prop="minutes">
        <ElInputNumber
          v-model="lockForm.minutes"
          :min="1"
          :max="43200"
          :placeholder="$t('pages.system.user.lockMinutesPlaceholder')"
          controls-position="right"
          style="width: 100%"
        />
      </ElFormItem>
    </ElForm>
    <template #footer>
      <ElButton data-gate-ignore="shell" @click="handleCancel">{{ $t('common.cancel') }}</ElButton>
      <ElButton data-gate-action="toggle" type="primary" :loading="lockSaving" @click="submitLock"
        ><ArtSvgIcon icon="ri:lock-2-line" class="btn-icon" />{{ $t('common.confirm') }}</ElButton
      >
    </template>
  </ElDialog>

  <ElDrawer
    v-model="locksVisible"
    :title="$t('pages.system.user.lockList')"
    size="min(560px, 100vw)"
  >
    <ElTable v-loading="locksLoading" :data="lockRows">
      <template #empty>
        <span v-if="!locksLoading" role="status">{{ $t('common.noData') }}</span>
        <span v-else aria-hidden="true"></span>
      </template>
      <ElTableColumn
        prop="username"
        :label="$t('pages.system.user.fields.username')"
        min-width="120"
        show-overflow-tooltip
      />
      <ElTableColumn
        prop="reason"
        :label="$t('pages.system.user.lockReason')"
        min-width="150"
        show-overflow-tooltip
      />
      <ElTableColumn :label="$t('pages.system.user.lockRemain')" width="110">
        <template v-slot:default="{ row }">
          {{
            row.permanent
              ? $t('pages.system.user.lockUntilUnlock')
              : $t('pages.system.user.lockRemainMinutes', { minutes: row.remainMinutes })
          }}
        </template>
      </ElTableColumn>
      <ElTableColumn :label="$t('pages.system.user.fields.operation')" width="112">
        <template v-slot:default="{ row }">
          <ElButton link type="primary" data-gate-action="toggle" @click="unlockRow(row.lockKey)"
            ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
              $t('pages.system.user.unlock')
            }}</ElButton
          >
        </template>
      </ElTableColumn>
    </ElTable>
  </ElDrawer>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
  import { lockUser, unlockUser, fetchUserLocks } from '@/api/user'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import type { UserTarget } from '../userOrgTreeUtils'

  type LockRow = Awaited<ReturnType<typeof fetchUserLocks>>[number]
  const { t } = useI18n()
  const lockFormRef = ref<FormInstance>()
  const lockVisible = ref(false)
  const lockSaving = ref(false)
  const locksVisible = ref(false)
  const locksLoading = ref(false)
  const lockRows = ref<LockRow[]>([])
  const lockForm = ref<{ id: string; username: string; reason: string; minutes?: number }>({
    id: '',
    username: '',
    reason: ''
  })
  const dirtyGuard = useFormDirtyGuard(lockForm, {
    enabled: lockVisible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    lockVisible,
    dirtyGuard,
    lockFormRef
  )
  const handleCancel = () =>
    beforeClose(() => {
      lockVisible.value = false
    })

  const lockRules = computed<FormRules>(() => ({
    reason: [
      {
        required: true,
        validator: (_rule, val, cb) => {
          if (!String(val ?? '').trim()) {
            cb(new Error(t('pages.system.user.lockReasonRequired')))
            return
          }
          cb()
        },
        trigger: ['blur', 'change']
      }
    ]
  }))

  const openLock = (row: UserTarget): void => {
    lockForm.value = {
      id: String(row.id),
      username: row.username ?? '',
      reason: '',
      minutes: undefined
    }
    markClean()
    lockVisible.value = true
    lockSaving.value = false
    beginOpen()
  }

  const submitLock = async (): Promise<void> => {
    if (!lockVisible.value || lockSaving.value) return
    const current = captureOpen()
    const valid = await lockFormRef.value?.validate().catch(() => false)
    if (!valid || !current() || lockSaving.value) return
    lockSaving.value = true
    try {
      await lockUser({
        id: lockForm.value.id,
        reason: lockForm.value.reason.trim(),
        minutes: lockForm.value.minutes
      })
      if (!current()) return
      lockVisible.value = false
      ElMessage.success(t('pages.system.user.lockSuccess'))
    } catch {
      // HTTP 拦截器已弹出错误提示
    } finally {
      if (current()) lockSaving.value = false
    }
  }

  let locksSeq = 0
  const loadLocks = async (open: boolean): Promise<void> => {
    const seq = ++locksSeq
    locksLoading.value = true
    try {
      const rows = await fetchUserLocks()
      if (seq !== locksSeq) return
      lockRows.value = rows || []
      if (open) locksVisible.value = true
    } catch {
      // HTTP 拦截器已弹出错误提示
    } finally {
      if (seq === locksSeq) locksLoading.value = false
    }
  }

  const openLocks = () => loadLocks(true)

  const unlockRow = async (lockKey: string): Promise<void> => {
    try {
      if (!lockKey) return
      await unlockUser({ lockKey })
      ElMessage.success(t('pages.system.user.unlockSuccess'))
      if (locksVisible.value) await loadLocks(false)
    } catch {
      // HTTP 拦截器已弹出错误提示
    }
  }

  defineExpose({ openLock, openLocks })
</script>
