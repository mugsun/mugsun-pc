<!-- 通知公告管理页面：CRUD + 可见范围 + 阅读记录/UV -->
<template>
  <div class="notice-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="'sys:notice:manage'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.notice.addBtn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:notice:manage'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            v-ripple
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.notice.deleteSelectedBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtTable
        ref="tableRef"
        :loading="loading"
        :data="data as CrudRow[]"
        :error-message="error?.message"
        @retry="refreshData"
        :has-active-filters="searched"
        @reset-filters="handleResetSearch"
        :columns="columns"
        :pagination="paginationMobile"
        :pagination-options="
          paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
        "
        :empty-text="emptyText"
        @selection-change="onSelectionChange"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <NoticeDialog
        v-if="dialogVisible"
        v-model:visible="dialogVisible"
        :type="dialogType"
        :notice-data="currentData"
        :saving="dialogSaving"
        @submit="onDialogSubmit"
      />

      <ReadRecordDialog v-model:visible="readVisible" :notice="currentData" />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import {
    h,
    ref,
    nextTick,
    watch,
    computed,
    onActivated,
    onDeactivated,
    onBeforeUnmount
  } from 'vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtDictTag from '@/components/core/base/art-dict-tag/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import { fetchNoticePage, fetchSaveNotice, fetchRemoveNotice } from '@/api/system-manage'
  import NoticeDialog from './modules/notice-dialog.vue'
  import ReadRecordDialog from './modules/read-record-dialog.vue'
  import { ElButton, ElTag, ElMessage } from 'element-plus'
  import { DICT_CODE } from '@/utils/constants'
  import { formatTableTime } from '@/utils/date'
  import { hasPerm } from '@/utils/permission'
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'
  import { useDeleteConfirmation } from '../shared/useDeleteConfirmation'

  defineOptions({ name: 'Notice' })

  type NoticeRow = Awaited<ReturnType<typeof fetchNoticePage>>['records'][number]
  type NoticeForm = Parameters<typeof fetchSaveNotice>[0]

  const { t } = useI18n()

  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const readVisible = ref(false)
  const currentData = ref<NoticeForm>({})
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const selectedRows = ref<NoticeRow[]>([])
  const searchForm = ref({
    title: '',
    category: undefined as string | undefined,
    timeRange: undefined as string[] | undefined
  })
  const searchItems = computed(() => [
    {
      key: 'title',
      label: t('pages.system.notice.colTitle'),
      type: 'input',
      props: { placeholder: t('pages.system.notice.searchTitlePlaceholder'), clearable: true }
    },
    {
      key: 'category',
      label: t('pages.system.notice.colCategory'),
      type: 'select',
      props: {
        placeholder: t('pages.system.notice.formCategoryPlaceholder'),
        clearable: true,
        options: [
          { label: t('pages.system.notice.categoryNotice'), value: 'notice' },
          { label: t('pages.system.notice.categoryAnnouncement'), value: 'announcement' },
          { label: t('pages.system.notice.categoryWarning'), value: 'warning' }
        ]
      }
    },
    {
      key: 'timeRange',
      label: t('pages.system.notice.colReleaseTime'),
      type: 'datetimerange',
      span: 8,
      props: {
        type: 'datetimerange',
        valueFormat: 'YYYY-MM-DD HH:mm:ss',
        startPlaceholder: t('pages.system.notice.beginTime'),
        endPlaceholder: t('pages.system.notice.endTime'),
        clearable: true
      }
    }
  ])
  const searched = computed(
    () =>
      !!searchForm.value.title ||
      !!searchForm.value.category ||
      (Array.isArray(searchForm.value.timeRange) && searchForm.value.timeRange.length === 2)
  )
  const emptyText = computed(() =>
    searched.value ? t('pages.system.notice.emptySearch') : t('pages.system.notice.emptyList')
  )

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    paginationMobile,
    error,
    searchParams,
    refreshCreate,
    refreshRemove,
    refreshUpdate,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      title,
      category,
      beginTime,
      endTime
    }: {
      pageNum: number
      pageSize: number
      title?: string
      category?: string
      beginTime?: string
      endTime?: string
    }) => {
      const page = await fetchNoticePage({ pageNum, pageSize, title, category, beginTime, endTime })
      return { pageNumber: pageNum, ...page }
    },
    persistKey: 'sys-notice',
    urlSync: true,
    shortcuts: true,
    apiParams: { pageNum: 1, pageSize: 20 },
    columnsFactory: () => [
      { type: 'selection', width: 40, fixed: 'left' },
      { type: 'index', width: 52, fixed: 'left', label: t('pages.system.notice.colIndex') },
      {
        prop: 'title',
        label: t('pages.system.notice.colTitle'),
        minWidth: 128,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'category',
        label: t('pages.system.notice.colCategory'),
        width: 74,
        showOverflowTooltip: false,
        // 字典运行时驱动标签渲染
        formatter: (row: NoticeRow) =>
          h(ArtDictTag, { code: DICT_CODE.NOTICE_CATEGORY, value: row.category })
      },
      {
        prop: 'isTop',
        label: t('pages.system.notice.colTop'),
        width: 66,
        showOverflowTooltip: false,
        formatter: (row: NoticeRow) =>
          row.isTop === 1
            ? h(ElTag, { type: 'danger' }, () => t('pages.system.notice.colTop'))
            : h(ElTag, { type: 'info' }, () => t('pages.system.notice.tagNormal'))
      },
      {
        prop: 'allVisible',
        label: t('pages.system.notice.colScope'),
        width: 80,
        showOverflowTooltip: false,
        formatter: (row: NoticeRow) =>
          row.allVisible === 0
            ? h(ElTag, { type: 'warning' }, () => t('pages.system.notice.scopeCustom'))
            : h(ElTag, { type: 'success' }, () => t('pages.system.notice.scopeAll'))
      },
      {
        prop: 'viewUv',
        label: t('pages.system.notice.colViewUv'),
        width: 82,
        align: 'right',
        className: 'tabular-nums'
      },
      {
        prop: 'viewPv',
        label: t('pages.system.notice.colViewPv'),
        width: 82,
        align: 'right',
        className: 'tabular-nums'
      },
      {
        prop: 'releaseTime',
        label: t('pages.system.notice.colReleaseTime'),
        width: 148,
        className: 'tabular-nums',
        formatter: (row: NoticeRow) => formatTableTime(row.releaseTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.notice.colOperation'),
        width: 202,
        fixed: 'right',
        // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
        formatter: (row: NoticeRow) =>
          h('div', [
            hasPerm('sys:notice:manage')
              ? h(
                  ElButton,
                  {
                    'data-gate-action': 'edit',
                    size: 'small',
                    link: true,
                    type: 'primary',
                    onClick: () => showDialog('edit', row)
                  },
                  () => [
                    h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }),
                    t('common.edit')
                  ]
                )
              : null,
            hasPerm('sys:notice:manage')
              ? h(
                  ElButton,
                  {
                    'data-gate-action': 'query',
                    size: 'small',
                    link: true,
                    type: 'primary',
                    onClick: () => showRead(row)
                  },
                  () => [
                    h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
                    t('pages.system.notice.readRecord')
                  ]
                )
              : null,
            hasPerm('sys:notice:manage')
              ? h(
                  ElButton,
                  {
                    'data-gate-action': 'delete',
                    size: 'small',
                    link: true,
                    type: 'danger',
                    onClick: () => deleteRow(row)
                  },
                  () => [
                    h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
                    t('common.delete')
                  ]
                )
              : null
          ])
      }
    ]
  })
  watch(
    () =>
      [
        searchParams.title,
        searchParams.category,
        searchParams.beginTime,
        searchParams.endTime
      ] as const,
    ([title, category, beginTime, endTime]) => {
      searchForm.value = {
        title: title ?? '',
        category,
        timeRange: beginTime && endTime ? [beginTime, endTime] : undefined
      }
    },
    { immediate: true }
  )

  let editorSeq = 0
  const invalidateEditor = () => {
    editorSeq++
    dialogSaving.value = false
  }
  const closeDialogs = () => {
    invalidateEditor()
    dialogVisible.value = false
    readVisible.value = false
  }
  onDeactivated(closeDialogs)
  onBeforeUnmount(invalidateEditor)
  watch(
    dialogVisible,
    (visible) => {
      if (!visible) invalidateEditor()
    },
    { flush: 'sync' }
  )

  const showDialog = (type: DialogType, row?: NoticeRow): void => {
    closeDialogs()
    const seq = editorSeq
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    nextTick(() => {
      if (seq === editorSeq) dialogVisible.value = true
    })
  }

  const showRead = (row: NoticeRow): void => {
    closeDialogs()
    const seq = editorSeq
    currentData.value = { ...row }
    nextTick(() => {
      if (seq === editorSeq) readVisible.value = true
    })
  }

  const onSelectionChange = (rows: NoticeRow[]): void => {
    selectedRows.value = rows || []
  }

  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    const { timeRange, ...rest } = params
    const query: Record<string, unknown> = { ...rest, pageNum: 1, pageSize: pagination.size || 20 }
    if (Array.isArray(timeRange) && timeRange.length === 2) {
      query.beginTime = timeRange[0]
      query.endTime = timeRange[1]
    }
    replaceSearchParams(query)
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { title: '', category: undefined, timeRange: undefined }
    await resetSearchParams()
  }

  const confirmRemoval = useDeleteConfirmation('pages.system.notice.deleteTitle')
  const afterRemove = () => {
    ElMessage.success(t('pages.system.notice.deleteSuccess'))
    selectedRows.value = []
    tableRef.value?.elTableRef?.clearSelection()
    return refreshRemove()
  }

  const deleteRow = ({ id, title }: NoticeRow): void => {
    if (id == null) return
    void confirmRemoval(
      t('pages.system.notice.deleteConfirm', { name: title }),
      () => fetchRemoveNotice(id),
      afterRemove
    )
  }

  const deleteSelected = (): void => {
    const ids = selectedRows.value.map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.notice.deleteEmpty'))
      return
    }
    void confirmRemoval(
      t('pages.system.notice.deleteBatchConfirm', { count: ids.length }),
      () => fetchRemoveNotice(ids),
      afterRemove
    )
  }

  const onDialogSubmit = async (form: NoticeForm): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const seq = editorSeq
    dialogSaving.value = true
    try {
      await fetchSaveNotice(form)
      if (seq !== editorSeq) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.notice.saveSuccess'))
      await (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      if (seq === editorSeq) dialogSaving.value = false
    }
  }

  let seenNotice = false
  onActivated(() => {
    if (!seenNotice) {
      seenNotice = true
      return
    }
    refreshData()
  })
</script>
