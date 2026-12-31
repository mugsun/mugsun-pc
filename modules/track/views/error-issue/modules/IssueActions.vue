<template>
  <div class="track-issue-actions">
    <ElButton data-gate-action="edit" v-if="canEdit" type="primary" @click="openAssign">
      <ArtSvgIcon icon="ri:user-add-line" class="btn-icon" />
      {{ $t('pages.track.errorIssue.assign') }}
    </ElButton>
    <ElButton
      data-gate-action="edit"
      v-if="canEdit && detail.status !== 'RESOLVED'"
      type="success"
      @click="save('resolve')"
    >
      <ArtSvgIcon icon="ri:check-line" class="btn-icon" />
      {{ $t('pages.track.errorIssue.resolve') }}
    </ElButton>
    <ElButton
      data-gate-action="edit"
      v-if="canEdit && detail.status === 'RESOLVED'"
      @click="save('reopen')"
    >
      <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
      {{ $t('pages.track.errorIssue.reopen') }}
    </ElButton>
    <ElButton
      data-gate-action="query"
      v-if="canReplay && detail.latestSessionId?.trim()"
      type="primary"
      link
      @click="emit('replay')"
    >
      <ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />
      {{ $t('pages.track.errorIssue.openReplay') }}
    </ElButton>
    <ElTooltip
      v-else-if="canReplay"
      :content="$t('pages.track.errorIssue.noSession')"
      placement="top"
    >
      <span>
        <ElButton data-gate-action="query" type="primary" link disabled
          ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
            $t('pages.track.errorIssue.openReplay')
          }}</ElButton
        >
      </span>
    </ElTooltip>
    <ElButton
      data-gate-action="query"
      v-if="canViewUser && hasUser"
      type="primary"
      link
      @click="emit('user')"
    >
      <ArtSvgIcon icon="ri:user-search-line" class="btn-icon" />
      {{ $t('pages.track.errorIssue.openUser') }}
    </ElButton>
    <ElTooltip
      v-else-if="canViewUser"
      :content="$t('pages.track.errorIssue.noUser')"
      placement="top"
    >
      <span>
        <ElButton data-gate-action="query" type="primary" link disabled
          ><ArtSvgIcon icon="ri:user-search-line" class="btn-icon" />{{
            $t('pages.track.errorIssue.openUser')
          }}</ElButton
        >
      </span>
    </ElTooltip>
  </div>
  <ElDialog
    class="rr-block"
    data-track-mask
    v-model="assignVisible"
    :title="$t('pages.track.errorIssue.assignTitle')"
    width="min(420px, 94vw)"
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElSelect
      v-model="assignUserId"
      filterable
      remote
      clearable
      :remote-method="searchAssignees"
      :loading="assignSearching"
      :placeholder="$t('pages.track.errorIssue.assigneePlaceholder')"
      class="track-assign-select"
    >
      <ElOption v-for="u in assignOptions" :key="u.id" :label="u.label" :value="u.id" />
    </ElSelect>
    <p class="track-assign-hint">{{ $t('pages.track.errorIssue.assignClearHint') }}</p>
    <template #footer>
      <ElButton data-gate-ignore="shell" @click="assignVisible = false">{{
        $t('pages.track.errorIssue.cancel')
      }}</ElButton>
      <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save('assign')">{{
        $t('pages.track.errorIssue.confirmAssign')
      }}</ElButton>
    </template>
  </ElDialog>
</template>
<script setup lang="ts">
  import { ref, computed, onBeforeUnmount } from 'vue'
  import { useI18n } from 'vue-i18n'
  import {
    ElButton,
    ElDialog,
    ElOption,
    ElSelect,
    ElTooltip,
    ElMessageBox,
    ElMessage
  } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import {
    fetchAssignTrackErrorIssue,
    fetchResolveTrackErrorIssue,
    fetchReopenTrackErrorIssue
  } from '@/api/track'
  import { fetchUserPage } from '@/api/user'
  import { hasPerm } from '@/utils/permission'
  import { isHttpError } from '@/utils/http/error'
  import { type ErrorIssueDetail, isErrorIssueBackendMissing } from '../../../error-issue'

  const props = defineProps<{
    detail: ErrorIssueDetail
    appKey: string
    canReplay: boolean
    canViewUser: boolean
    hasUser: boolean
  }>()
  const emit = defineEmits<{ updated: []; replay: []; user: [] }>()
  const { t } = useI18n()
  const canEdit = computed(() => hasPerm('sys:track-error-issue:edit'))
  const saving = ref(false)
  let active = true
  let searchId = 0
  onBeforeUnmount(() => {
    active = false
    searchId++
  })
  const assignVisible = ref(false)
  const assignUserId = ref<string | undefined>(undefined)
  const assignOptions = ref<Array<{ id: string; label: string }>>([])
  const assignSearching = ref(false)

  function openAssign() {
    const { assigneeId, assigneeName } = props.detail
    assignUserId.value = assigneeId == null ? undefined : String(assigneeId)
    assignOptions.value =
      assignUserId.value && assigneeName ? [{ id: assignUserId.value, label: assigneeName }] : []
    assignVisible.value = true
  }

  async function searchAssignees(keyword: string) {
    const id = ++searchId
    assignSearching.value = true
    try {
      const resp = await fetchUserPage({ pageNum: 1, pageSize: 20, username: keyword || undefined })
      if (id !== searchId) return
      assignOptions.value = (resp?.records ?? []).flatMap((user) =>
        user.id == null
          ? []
          : [
              {
                id: String(user.id),
                label: t('pages.track.user.userOptionLabel', {
                  name: user.nickname || user.username,
                  account: `@${user.username}`
                })
              }
            ]
      )
    } catch {
      if (id === searchId) assignOptions.value = []
    } finally {
      if (id === searchId) assignSearching.value = false
    }
  }

  async function save(action: 'assign' | 'resolve' | 'reopen') {
    if (!canEdit.value || saving.value) return
    const target = { id: props.detail.id, appKey: props.appKey }
    if (!target.appKey) {
      ElMessage.warning(t('pages.track.errorIssue.needAppKey'))
      return
    }
    saving.value = true
    try {
      if (action === 'assign') {
        await fetchAssignTrackErrorIssue({ ...target, assigneeId: assignUserId.value ?? null })
        assignVisible.value = false
      } else {
        const confirmed = await ElMessageBox.confirm(
          t(`pages.track.errorIssue.${action}Confirm`),
          t(`pages.track.errorIssue.${action}`),
          { type: 'warning' }
        ).then(
          () => true,
          () => false
        )
        if (!confirmed || !active || !canEdit.value) return
        const change =
          action === 'resolve' ? fetchResolveTrackErrorIssue : fetchReopenTrackErrorIssue
        await change(target)
      }
      if (active) emit('updated')
    } catch (err) {
      if (isErrorIssueBackendMissing(err) || (isHttpError(err) && err.code === 404)) {
        ElMessage.warning(t('pages.track.errorIssue.backendMissing'))
      }
    } finally {
      saving.value = false
    }
  }
</script>
<style scoped lang="scss">
  .track-issue-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin: 16px 0;

    .el-button {
      margin: 0;
    }
  }

  .track-assign-select {
    width: 100%;
  }

  .track-assign-hint {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--el-text-color-regular);
  }
</style>
