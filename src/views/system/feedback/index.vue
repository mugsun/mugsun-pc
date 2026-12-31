<!-- 意见反馈：按内容查找，点附件看用户传的图，处理状态和删除会说明下一步 -->
<template>
  <div class="feedback-page art-full-height">
    <ElCard class="art-table-card">
      <div class="fb-body">
        <ArtTableHeader
          v-model:columns="columnChecks"
          :loading="loading"
          layout="refresh,size,fullscreen,columns,settings"
          @refresh="refreshData"
        >
          <template #left>
            <div class="fb-toolbar">
              <div class="fb-filters">
                <ElInput
                  type="search"
                  v-model="keyword"
                  clearable
                  class="fb-search"
                  :placeholder="$t('pages.system.feedback.searchPlaceholder')"
                  @keyup.enter="search"
                  @clear="search"
                />
                <ElSelect
                  v-model="status"
                  clearable
                  class="fb-status"
                  :placeholder="$t('pages.system.feedback.colStatus')"
                  @change="search"
                >
                  <ElOption :value="0" :label="$t('pages.system.feedback.statusPending')" />
                  <ElOption :value="1" :label="$t('pages.system.feedback.statusHandled')" />
                </ElSelect>
                <ElButton data-gate-action="query" type="primary" plain @click="search"
                  ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                    $t('pages.system.feedback.search')
                  }}</ElButton
                >
                <ElButton data-gate-action="query" @click="resetSearch">{{
                  $t('pages.system.feedback.reset')
                }}</ElButton>
              </div>
              <div class="fb-actions">
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:feedback:manage'"
                  type="danger"
                  :disabled="!selectedRows.length"
                  plain
                  @click="deleteSelected"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.feedback.deleteSelected')
                  }}</ElButton
                >
              </div>
            </div>
          </template>
        </ArtTableHeader>

        <div class="fb-table-wrap">
          <ArtTable
            :data="tableData as CrudRow[]"
            :loading="loading"
            :columns="columns"
            :show-table-header="false"
            :pagination="paginationMobile"
            :pagination-options="
              paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
            "
            :empty-text="emptyText"
            :has-active-filters="filtering"
            @reset-filters="resetSearch"
            :error-message="error?.message"
            @retry="refreshData"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
            @selection-change="handleSelectionChange"
          >
            <template #attachment="{ row }">
              <ElButton
                data-gate-action="export"
                v-if="row.attachId"
                link
                type="primary"
                class="fb-attach"
                :title="row.attachName"
                :loading="openingId === row.id"
                @click="openAttachment(row)"
              >
                <span class="fb-attach-name">{{
                  row.attachName || $t('pages.system.feedback.downloadAttach')
                }}</span>
              </ElButton>
              <span v-else class="fb-attach-none">—</span>
            </template>
            <template #status="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'warning'">
                {{
                  row.status === 1
                    ? $t('pages.system.feedback.statusHandled')
                    : $t('pages.system.feedback.statusPending')
                }}
              </ElTag>
            </template>
            <template #createTime="{ row }">{{ formatTableTime(row.createTime) }}</template>
            <template #operation="{ row }">
              <div class="fb-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:feedback:manage'"
                  link
                  type="primary"
                  @click="toggleStatus(row)"
                  ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                    row.status === 1
                      ? $t('pages.system.feedback.markPending')
                      : $t('pages.system.feedback.markHandled')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="getFeedbackMoreItems()"
                  @click="(item) => handleFeedbackMore(item, row)"
                />
              </div>
            </template>
          </ArtTable>
        </div>
      </div>
    </ElCard>
    <ElImageViewer
      v-if="viewerUrl"
      :url-list="[viewerUrl]"
      teleported
      hide-on-click-modal
      @close="closeViewer"
    />
  </div>
</template>

<script setup lang="ts">
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onBeforeUnmount, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { ElImageViewer, ElMessage, ElMessageBox } from 'element-plus'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { formatTableTime } from '@/utils/date'
  import {
    downloadFeedbackAttachment,
    fetchFeedbackAttachment,
    fetchFeedbackPage,
    fetchFeedbackStatus,
    fetchRemoveFeedback
  } from '@/api/feedback'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Feedback' })

  type FeedbackRow = Awaited<ReturnType<typeof fetchFeedbackPage>>['records'][number]

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const keyword = ref('')
  const status = ref<number | undefined>()

  const emptyText = computed(() =>
    filtering.value ? t('pages.system.feedback.emptySearch') : t('pages.system.feedback.emptyList')
  )

  const binaryFilter = (value: unknown) => {
    if (value === '0' || value === 0) return 0
    if (value === '1' || value === 1) return 1
    return undefined
  }

  const {
    data: tableData,
    loading,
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
    selectedRows,
    handleSelectionChange
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      name,
      status
    }: {
      pageNum: number
      pageSize: number
      name?: string
      status?: number | string
    }) => {
      const page = await fetchFeedbackPage({
        pageNum,
        pageSize,
        name,
        status: binaryFilter(status)
      })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 10 },
    urlSync: true,
    persistKey: 'sys:feedback',
    shortcuts: true,
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: narrow.value ? false : 'left' },
      {
        prop: 'content',
        label: t('pages.system.feedback.colContent'),
        minWidth: 180,
        fixed: narrow.value ? false : 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'contact',
        label: t('pages.system.feedback.colContact'),
        width: 124,
        showOverflowTooltip: true
      },
      {
        prop: 'attachment',
        label: t('pages.system.feedback.colAttach'),
        width: 112,
        useSlot: true
      },
      { prop: 'status', label: t('pages.system.feedback.colStatus'), width: 88, useSlot: true },
      {
        prop: 'createTime',
        label: t('pages.system.feedback.colCreateTime'),
        width: 170,
        className: 'tabular-nums',
        useSlot: true
      },
      {
        prop: 'operation',
        label: t('pages.system.feedback.colOperation'),
        width: 200,
        fixed: narrow.value ? false : 'right',
        useSlot: true
      }
    ]
  })

  const filtering = computed(
    () => !!searchParams.name || binaryFilter(searchParams.status) !== undefined
  )
  watch(
    () => [searchParams.name, searchParams.status] as const,
    ([queryName, queryStatus]) => {
      keyword.value = queryName ?? ''
      status.value = binaryFilter(queryStatus)
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: keyword.value.trim() || undefined, status: status.value })
    return fetchData()
  }
  function resetSearch() {
    keyword.value = ''
    status.value = undefined
    return resetSearchParams()
  }

  // 图片附件通过受鉴权的下载接口预览。
  const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']
  const openingId = ref<number | string>()
  const viewerUrl = ref('')

  const isImageName = (name?: string) =>
    IMAGE_EXTS.includes(
      String(name || '')
        .split('.')
        .pop()!
        .toLowerCase()
    )

  const closeViewer = () => {
    if (viewerUrl.value) URL.revokeObjectURL(viewerUrl.value)
    viewerUrl.value = ''
  }

  const openAttachment = async (row: FeedbackRow) => {
    if (openingId.value !== undefined) return
    openingId.value = row.id
    try {
      if (!isImageName(row.attachName)) {
        await downloadFeedbackAttachment(row.id, row.attachName)
        return
      }
      const blob = await fetchFeedbackAttachment(row.id)
      // 出错时后端回的不是图片字节，这种内容不拿来显示
      if (!(blob instanceof Blob) || !blob.type.startsWith('image/'))
        throw new Error('not an image')
      closeViewer()
      viewerUrl.value = URL.createObjectURL(blob)
    } catch {
      ElMessage.error(t('pages.system.feedback.attachOpenFailed'))
    } finally {
      openingId.value = undefined
    }
  }

  onBeforeUnmount(closeViewer)

  const toggleStatus = async (row: FeedbackRow) => {
    try {
      await fetchFeedbackStatus(row.id)
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteRow = async (row: FeedbackRow) => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.feedback.removeConfirm', { content: row.content }),
        t('pages.system.feedback.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveFeedback([row.id])
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const deleteSelected = async () => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.feedback.deleteEmpty'))
      return
    }
    try {
      await ElMessageBox.confirm(
        t('pages.system.feedback.deleteBatchConfirm', { count: selectedRows.value.length }),
        t('pages.system.feedback.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveFeedback(selectedRows.value.map((row) => row.id as string | number))
      await refreshRemove()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const getFeedbackMoreItems = (): ButtonMoreItem[] => {
    if (!hasPerm('sys:feedback:manage')) return []
    return [
      {
        key: 'delete',
        label: t('common.delete'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  }

  const handleFeedbackMore = (item: ButtonMoreItem, row: FeedbackRow) => {
    if (item.key === 'delete') void deleteRow(row)
  }
</script>

<style lang="scss" scoped>
  .fb-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .fb-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .fb-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .fb-filters,
  .fb-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .fb-search {
    width: 220px;
  }

  .fb-status {
    width: 140px;
  }

  .fb-attach {
    max-width: 100%;
  }

  .fb-attach-name {
    display: inline-block;
    max-width: 88px;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: bottom;
    white-space: nowrap;
  }

  .fb-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;

    :deep(.el-button + .el-button) {
      margin-left: 0;
    }
  }

  .fb-attach-none {
    color: var(--el-text-color-secondary);
  }
</style>
