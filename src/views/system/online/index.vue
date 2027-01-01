<!-- 在线会话管理：枚举当前所有在线终端（多端），支持强制下线 / 清理失效会话；会话落 Redis，重启不失效 -->
<template>
  <div class="online-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="online-toolbar">
            <span class="online-title">{{ $t('pages.system.online.pageTitle') }}</span>
            <div class="online-actions">
              <ElTag type="info" size="small" class="online-hint">{{
                $t('pages.system.online.redisHint')
              }}</ElTag>
              <div class="online-actions">
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:session:kickout'"
                  type="danger"
                  plain
                  :disabled="!selectedSessions.length || loading || cleaning"
                  :loading="kicking"
                  @click="kickout(selectedSessions)"
                >
                  <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />
                  {{ t('c6LogsSec.online.batch', { count: selectedSessions.length }) }}
                </ElButton>
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:session:kickout'"
                  v-if="staleCount > 0"
                  :disabled="kicking"
                  type="warning"
                  plain
                  :loading="cleaning"
                  @click="cleanupStale"
                >
                  {{ $t('pages.system.online.cleanupStaleBtn', { count: staleCount }) }}
                </ElButton>
              </div>
              <ElButton
                class="sm:!hidden"
                data-gate-action="query"
                :loading="loading"
                @click="refreshData"
              >
                <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                  $t('pages.system.online.refreshBtn')
                }}
              </ElButton>
            </div>
          </div>
        </template>
      </ArtTableHeader>

      <div class="online-table-scroll">
        <ArtTable
          :data="tableData as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :show-table-header="false"
          :error-message="error?.message"
          @retry="refreshData"
          @selection-change="handleSelectionChange"
        >
          <template #username="{ row }">
            <span>{{ row.username }}</span>
            <ElTag v-if="row.stale" type="danger" size="small" class="stale-tag">{{
              $t('pages.system.online.staleTag')
            }}</ElTag>
          </template>
          <template #loginTime="{ row }">{{ formatTableTime(row.loginTime) }}</template>
          <template #operation="{ row }">
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:session:kickout'"
              link
              type="danger"
              size="small"
              :disabled="kicking || cleaning || loading || !canSelect(row)"
              :title="
                isCurrentUserSession(row, currentUser) ? t('c6LogsSec.online.self') : undefined
              "
              @click="kickout([row])"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.online.kickoutBtn')
              }}</ElButton
            >
          </template>
        </ArtTable>
      </div>

      <div class="online-count">
        {{ $t('pages.system.online.totalText', { count: tableData.length }) }}
        <template v-if="staleCount > 0">
          · {{ $t('pages.system.online.staleText', { count: staleCount }) }}
        </template>
      </div>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onActivated, onBeforeUnmount, onDeactivated, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useUserStore } from '@/store/modules/user'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { evaluateForceLogoutSelection, isCurrentUserSession } from './onlineSessionGuard'
  import {
    type OnlineSession,
    fetchOnlineList,
    fetchKickoutOnline,
    fetchCleanupStaleOnline
  } from '@/api/system-manage'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Online' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const cleaning = ref(false)
  const kicking = ref(false)
  const user = useUserStore()
  const currentUser = computed(() => ({
    userId: user.info?.userId,
    userName: user.info?.userName,
    accessToken: user.accessToken
  }))
  const canSelect = (row: OnlineSession) =>
    row.loginId != null &&
    String(row.loginId).trim() !== '' &&
    !isCurrentUserSession(row, currentUser.value)

  const staleCount = computed(() =>
    Array.isArray(tableData.value)
      ? tableData.value.filter((r) => r.stale === true || r.stale === 1).length
      : 0
  )

  const {
    data: tableData,
    loading,
    error,
    columns,
    columnChecks,
    selectedRows,
    handleSelectionChange,
    clearSelection,
    refreshData
  } = useCrud({
    listApi: fetchOnlineList,
    urlSync: true,
    persistKey: 'sys-online',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 40, fixed: narrow.value ? false : 'left', selectable: canSelect },
      {
        type: 'index',
        label: t('pages.system.online.colIndex'),
        width: 48,
        fixed: narrow.value ? false : 'left'
      },
      {
        prop: 'username',
        label: t('pages.system.online.colUsername'),
        minWidth: 96,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true,
        useSlot: true
      },
      {
        prop: 'nickname',
        label: t('pages.system.online.colNickname'),
        minWidth: 84,
        showOverflowTooltip: true
      },
      { prop: 'deviceType', label: t('pages.system.online.colDevice'), width: 72 },
      {
        prop: 'ip',
        label: t('pages.system.online.colIp'),
        minWidth: 108,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'userAgent',
        label: t('pages.system.online.colUa'),
        minWidth: 120,
        showOverflowTooltip: true
      },
      {
        prop: 'tokenMask',
        label: t('pages.system.online.colToken'),
        minWidth: 112,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'loginTime',
        label: t('pages.system.online.colLoginTime'),
        width: 168,
        className: 'tabular-nums',
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.online.colOperation'),
        width: 108,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  const selectedSessions = computed(() => {
    const selected = new Set(selectedRows.value)
    return tableData.value.filter((row) => selected.has(row))
  })

  let generation = 0
  async function kickout(rows: readonly OnlineSession[]) {
    if (kicking.value || cleaning.value || loading.value) return
    const identity = currentUser.value
    const { kickable, blockedSelf, summary, canProceed } = evaluateForceLogoutSelection(
      rows,
      identity
    )
    if (blockedSelf.length) ElMessage.warning(t('c6LogsSec.online.self'))
    if (
      !canProceed ||
      !kickable.every(canSelect) ||
      (!identity.userName && identity.userId == null)
    ) {
      if (kickable.length) ElMessage.warning(t('c6LogsSec.online.unavailable'))
      return
    }

    const mine = generation
    const targets = kickable.map(({ loginId, deviceType, tokenMask }) => ({
      loginId: String(loginId),
      deviceType,
      tokenMask
    }))
    const action = t('pages.system.online.kickoutBtn')
    kicking.value = true
    try {
      const confirmed = await confirmDangerAction({
        title: action,
        description: t('c6LogsSec.online.confirm', { count: targets.length, targets: summary }),
        expectedText:
          targets.length === 1
            ? kickable[0].username || targets[0].loginId
            : String(targets.length),
        confirmButtonText: action
      })
      if (!confirmed || mine !== generation) return

      let failed = 0
      for (const target of targets) {
        if (mine !== generation || identity !== currentUser.value) return
        try {
          await fetchKickoutOnline(target)
        } catch {
          failed++
        }
      }
      if (mine !== generation || identity !== currentUser.value) return
      if (failed) ElMessage.warning(t('c6LogsSec.online.failed', { failed, total: targets.length }))
      else ElMessage.success(t('pages.system.online.kickoutSuccess'))
      clearSelection()
      await refreshData()
    } finally {
      kicking.value = false
    }
  }

  const cleanupStale = (): void => {
    ElMessageBox.confirm(
      t('pages.system.online.cleanupStaleConfirm', { count: staleCount.value }),
      t('pages.system.online.cleanupStaleTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        cleaning.value = true
        try {
          const n = (await fetchCleanupStaleOnline()) ?? 0
          ElMessage.success(t('pages.system.online.cleanupStaleSuccess', { count: n }))
          await refreshData()
        } finally {
          cleaning.value = false
        }
      })
      .catch(() => {})
  }

  let seenOnline = false
  onActivated(() => {
    if (!seenOnline) {
      seenOnline = true
      return
    }
    refreshData()
  })

  function invalidate() {
    generation++
    clearSelection()
    ElMessageBox.close()
  }
  onBeforeUnmount(invalidate)
  onDeactivated(invalidate)
</script>

<style scoped>
  /* 在线终端列表无分页、行数无上限：.art-table-card 定高 + .el-card__body 裁剪下
     表格须自备内部滚动，否则矮视口/多会话时底部行被切断不可达（范式同 monitor/track-user） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .online-toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .online-title {
    font-size: 15px;
    font-weight: 500;
    white-space: nowrap;
  }

  .online-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .online-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .online-hint {
    margin-right: 4px;
  }

  .stale-tag {
    margin-left: 6px;
    vertical-align: middle;
  }

  .online-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .online-count {
    flex-shrink: 0;
    margin-top: 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    text-align: right;
  }
</style>
