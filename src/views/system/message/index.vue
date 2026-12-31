<!-- 我的消息：站内信收件箱，查看详情自动标已读 -->
<template>
  <div class="my-message-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="toolbar">
            <div class="toolbar-filters">
              <ElInput
                type="search"
                v-model="keyword"
                clearable
                :placeholder="$t('pages.system.message.searchPlaceholder')"
                style="width: 240px"
                @keyup.enter="search"
                @clear="search"
              />
              <ElSelect
                v-model="readFilter"
                clearable
                :placeholder="$t('pages.system.message.statusPlaceholder')"
                style="width: 140px"
                @change="search"
              >
                <ElOption :label="$t('pages.system.message.statusUnread')" :value="0" />
                <ElOption :label="$t('pages.system.message.statusRead')" :value="1" />
              </ElSelect>
              <ElButton data-gate-action="query" type="primary" plain @click="search"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('pages.system.message.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetSearch">{{
                $t('pages.system.message.reset')
              }}</ElButton>
            </div>
            <div class="toolbar-actions">
              <ElTooltip
                :content="$t('pages.system.message.noUnreadTip')"
                :disabled="!noUnread"
                placement="top"
              >
                <span class="toolbar-btn-wrap">
                  <ElButton
                    data-gate-action="edit"
                    :loading="readingAll"
                    :disabled="readingAll || noUnread"
                    @click="readAll"
                    ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                      $t('pages.system.message.readAllBtn')
                    }}</ElButton
                  >
                </span>
              </ElTooltip>
              <ElButton
                data-gate-action="delete"
                type="danger"
                :disabled="!selected.length"
                plain
                @click="removeSelected"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.message.deleteSelected')
                }}</ElButton
              >
            </div>
          </div>
        </template>
      </ArtTableHeader>

      <div class="msg-table-wrap">
        <ArtTable
          :data="rows as CrudRow[]"
          :loading="loading"
          :columns="columns"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="
            filtering
              ? $t('pages.system.message.emptySearch')
              : $t('pages.system.message.emptyList')
          "
          :has-active-filters="filtering"
          @reset-filters="resetSearch"
          :error-message="error?.message"
          @retry="refreshData"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
          @selection-change="handleSelectionChange"
        >
          <template #msgType="{ row }">{{ typeLabel(row.msgType) }}</template>
          <template #isRead="{ row }">
            <ElTag :type="row.isRead === 1 ? 'info' : 'danger'">
              {{
                row.isRead === 1
                  ? $t('pages.system.message.statusRead')
                  : $t('pages.system.message.statusUnread')
              }}
            </ElTag>
          </template>
          <template #sendTime="{ row }">{{ formatTimeOrDash(row.sendTime) }}</template>
          <template #operation="{ row }">
            <ElButton data-gate-action="query" link type="primary" @click="view(row)"
              ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                $t('pages.system.message.viewBtn')
              }}</ElButton
            >
            <ElButton data-gate-action="delete" link type="danger" @click="removeOne(row)"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.message.deleteBtn')
              }}</ElButton
            >
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="viewVisible"
      :title="current.title"
      width="min(560px, 94vw)"
      align-center
      :close-on-click-modal="false"
    >
      <div class="msg-meta">{{ formatTimeOrDash(current.sendTime) }}</div>
      <div class="msg-content" v-safe-html="current.content"></div>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onActivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useMessageStore } from '@/store/modules/message'
  import {
    fetchMyMessagePage,
    fetchReadAllMessage,
    fetchReadMessage,
    fetchRemoveMyMessage
  } from '@/api/message'
  import { formatTableTime } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Message' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)
  const messageStore = useMessageStore()
  const viewVisible = ref(false)
  type MessageRow = NonNullable<Awaited<ReturnType<typeof fetchMyMessagePage>>['records']>[number]
  const current = reactive({ title: '', content: '', sendTime: '' })
  const keyword = ref('')
  const readFilter = ref<number | undefined>(undefined)
  const readingAll = ref(false)

  const noUnread = computed(
    () => messageStore.unreadCount <= 0 && !rows.value.some((r) => (r as CrudRow).isRead === 0)
  )

  const formatTimeOrDash = (v?: string | number | null): string => {
    const formatted = formatTableTime(v)
    return formatted === '-' ? '—' : formatted
  }

  const typeLabel = (type: string) => {
    if (type === 'system') return t('pages.system.message.typeSystem')
    if (type === 'notice') return t('pages.system.message.typeNotice')
    if (type === 'todo') return t('pages.system.message.typeTodo')
    return type
  }

  const binaryFilter = (value: unknown) => {
    if (value === '0' || value === 0) return 0
    if (value === '1' || value === 1) return 1
    return undefined
  }

  const {
    data: rows,
    loading: tableLoading,
    error,
    columns,
    columnChecks,
    refreshData,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    searchParams,
    replaceSearchParams,
    resetSearchParams,
    fetchData,
    refreshRemove,
    selectedRows: selected,
    handleSelectionChange
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      name,
      isRead
    }: {
      pageNum: number
      pageSize: number
      name?: string
      isRead?: number | string
    }) => {
      const page = await fetchMyMessagePage({
        pageNum,
        pageSize,
        name,
        isRead: binaryFilter(isRead)
      })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:message',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: narrow.value ? false : 'left' },
      {
        prop: 'title',
        label: t('pages.system.message.colTitle'),
        minWidth: 220,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      { prop: 'msgType', label: t('pages.system.message.colType'), width: 96, useSlot: true },
      { prop: 'isRead', label: t('pages.system.message.colStatus'), width: 92, useSlot: true },
      {
        prop: 'sendTime',
        label: t('pages.system.message.colSendTime'),
        width: 176,
        className: 'tabular-nums',
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.message.colOperation'),
        width: 164,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  // 首次挂载前也显示骨架，避免闪现空状态。
  const loading = ref(true)
  watch(
    tableLoading,
    (pending) => {
      loading.value = pending
    },
    { flush: 'sync' }
  )

  const filtering = computed(
    () => !!searchParams.name || binaryFilter(searchParams.isRead) !== undefined
  )
  watch(
    () => [searchParams.name, searchParams.isRead] as const,
    ([queryName, queryIsRead]) => {
      keyword.value = queryName ?? ''
      readFilter.value = binaryFilter(queryIsRead)
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: keyword.value.trim() || undefined, isRead: readFilter.value })
    return fetchData()
  }
  function resetSearch() {
    keyword.value = ''
    readFilter.value = undefined
    return resetSearchParams()
  }

  const view = async (row: MessageRow) => {
    current.title = row.title ?? ''
    current.content = row.content ?? ''
    current.sendTime = row.sendTime ?? ''
    viewVisible.value = true
    if (row.isRead === 0 && row.messageId != null) {
      try {
        await fetchReadMessage(row.messageId)
        row.isRead = 1
        messageStore.refreshUnread()
      } catch {
        /* 失败提示由请求层展示 */
      }
    }
  }

  const readAll = async () => {
    if (readingAll.value || noUnread.value) return
    readingAll.value = true
    try {
      await fetchReadAllMessage()
      messageStore.refreshUnread()
      await refreshData()
    } catch {
      /* 失败提示由请求层展示 */
    } finally {
      readingAll.value = false
    }
  }

  const removeRows = async (list: CrudRow[]) => {
    const ids = list.map((row) => row.id)
    if (
      !ids.length ||
      !ids.every((id): id is MessageRow['id'] => typeof id === 'string' || typeof id === 'number')
    )
      return
    try {
      await fetchRemoveMyMessage(ids)
      messageStore.refreshUnread()
      await refreshRemove()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const removeOne = (row: MessageRow) => {
    ElMessageBox.confirm(
      t('pages.system.message.deleteConfirm', { title: row.title || '' }),
      t('pages.system.message.deleteBtn'),
      { type: 'warning' }
    )
      .then(() => removeRows([row]))
      .catch(() => {})
  }

  const removeSelected = () => {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.message.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.message.deleteBatchConfirm', { count: selected.value.length }),
      t('pages.system.message.deleteSelected'),
      { type: 'warning' }
    )
      .then(() => removeRows(selected.value))
      .catch(() => {})
  }

  let seenMessage = false
  onActivated(() => {
    if (!seenMessage) {
      seenMessage = true
      return
    }
    refreshData()
  })
</script>

<style lang="scss" scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .msg-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .toolbar-filters,
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .toolbar-btn-wrap {
    display: inline-flex;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .msg-meta {
    margin-bottom: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .msg-content {
    max-height: 50vh;
    overflow-y: auto;
    line-height: 1.7;
  }
</style>
