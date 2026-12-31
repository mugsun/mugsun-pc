<!-- 岗位管理页面 -->
<template>
  <div class="post-page art-full-height">
    <!-- 查询栏：条件实时生效、重置回默认 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElButton
            data-gate-action="create"
            type="primary"
            v-perm="'sys:post:save'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.post.addPost')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:post:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            v-ripple
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.post.deleteSelectedBtn')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <ArtTable
        ref="tableRef"
        :loading="loading"
        :data="data as CrudRow[]"
        :columns="columns"
        :pagination="paginationMobile"
        :empty-text="emptyText"
        :error-message="error?.message"
        :has-active-filters="searched"
        @retry="refreshData"
        @reset-filters="handleResetSearch"
        @selection-change="onSelectionChange"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
      </ArtTable>

      <PostDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :post-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { h, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import { fetchGetPostList, fetchSavePost, fetchRemovePost } from '@/api/system-manage'
  import PostDialog from './modules/post-dialog.vue'
  import { ElMessage } from 'element-plus'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'
  import { analyzePostDeleteImpact, type PostForm, type PostRow } from '../dept/deptTreeUtils'
  import { hasPerm } from '@/utils/permission'
  import { DialogType } from '@/types'

  defineOptions({ name: 'Post' })

  const { t } = useI18n()

  // ===== 查询栏 =====
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const selectedRows = ref<PostRow[]>([])
  const searchForm = ref({
    postName: '',
    postCode: '',
    category: undefined as string | undefined
  })
  const categoryOptions = computed(() => [
    { label: t('pages.system.post.categoryManage'), value: 'manage' },
    { label: t('pages.system.post.categoryTech'), value: 'tech' },
    { label: t('pages.system.post.categoryBiz'), value: 'biz' }
  ])
  const searchItems = computed(() => [
    {
      key: 'postName',
      label: t('pages.system.post.fields.postName'),
      type: 'input',
      props: { placeholder: t('pages.system.post.placeholder.postName'), clearable: true }
    },
    {
      key: 'postCode',
      label: t('pages.system.post.fields.postCode'),
      type: 'input',
      props: { placeholder: t('pages.system.post.placeholder.postCode'), clearable: true }
    },
    {
      key: 'category',
      label: t('pages.system.post.fields.category'),
      type: 'select',
      props: {
        placeholder: t('pages.system.post.placeholder.category'),
        clearable: true,
        options: categoryOptions.value
      }
    }
  ])
  const searched = computed(
    () => !!searchForm.value.postName || !!searchForm.value.postCode || !!searchForm.value.category
  )
  const emptyText = computed(() =>
    searched.value ? t('pages.system.post.emptySearch') : t('pages.system.post.emptyList')
  )
  const categoryLabel = (value: string) =>
    categoryOptions.value.find((item) => item.value === value)?.label || '—'

  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const currentData = ref<PostForm>({})
  const dialogSaving = ref(false)

  const {
    columns,
    columnChecks,
    searchParams,
    data,
    loading,
    error,
    pagination,
    paginationMobile,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    refreshCreate,
    refreshUpdate,
    refreshRemove,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    urlSync: true,
    persistKey: 'sys-post',
    shortcuts: true,
    listApi: fetchGetPostList,
    columnsFactory: () => [
      { type: 'selection', width: 48, fixed: 'left' },
      { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
      {
        prop: 'postName',
        label: t('pages.system.post.fields.postName'),
        minWidth: 180,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'postCode',
        label: t('pages.system.post.fields.postCode'),
        minWidth: 160,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'category',
        label: t('pages.system.post.fields.category'),
        width: 120,
        formatter: (row: PostRow) => categoryLabel(String(row.category ?? ''))
      },
      {
        prop: 'sort',
        label: t('pages.system.post.fields.sort'),
        width: 96,
        align: 'right'
      },
      {
        prop: 'operation',
        label: t('pages.system.post.fields.operation'),
        width: 168,
        fixed: 'right',
        // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
        formatter: (row: PostRow) =>
          h('div', [
            hasPerm('sys:post:save')
              ? h(ArtButtonTable, {
                  type: 'edit',
                  ariaLabel: `${t('common.edit')} ${row.postName || ''}`.trim(),
                  onClick: () => showDialog('edit', row)
                })
              : null,
            hasPerm('sys:post:remove')
              ? h(ArtButtonTable, {
                  type: 'delete',
                  ariaLabel: `${t('common.delete')} ${row.postName || ''}`.trim(),
                  onClick: () => deleteRow(row)
                })
              : null
          ])
      }
    ]
  })

  watch(
    () => [searchParams.postName, searchParams.postCode, searchParams.category],
    () => {
      searchForm.value = {
        postName: searchParams.postName ?? '',
        postCode: searchParams.postCode ?? '',
        category: searchParams.category || undefined
      }
    },
    { immediate: true }
  )

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, unknown>): Promise<void> => {
    // 替换全部查询参数（防旧条件残留），回到第一页并保留用户所选每页条数
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      postName: '',
      postCode: '',
      category: undefined
    }
    // resetSearchParams 内部已异步拉取首屏数据，避免重复调用 fetchData 导致首请求被中止
    await resetSearchParams()
  }

  let editSeq = 0
  const showDialog = (type: DialogType, row?: PostRow): void => {
    editSeq++
    dialogSaving.value = false
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const onSelectionChange = (rows: PostRow[]): void => {
    selectedRows.value = rows || []
  }

  const deleteRow = (row: PostRow) => removePosts([row])
  const deleteSelected = () => removePosts(selectedRows.value)
  const removePosts = async (rows: PostRow[]) => {
    if (!rows.length) {
      ElMessage.warning(t('pages.system.post.deleteEmpty'))
      return
    }
    const ids = rows.map((row) => row.id)
    const names = analyzePostDeleteImpact(rows).map(({ name, memberCount: count }) => {
      const members =
        count === undefined ? t('c6OrgDict.post.unknown') : t('c6OrgDict.post.members', { count })
      return `${name} (${members})`
    })
    if (
      !(await confirmDangerAction({
        title: t('pages.system.post.deletePost'),
        description: t('c6OrgDict.post.impact', { count: ids.length, names: names.join(', ') }),
        expectedText:
          ids.length === 1
            ? rows[0].postCode || rows[0].postName || String(ids[0])
            : `DELETE ${ids.length}`
      }))
    )
      return
    try {
      await fetchRemovePost(ids)
      ElMessage.success(t('pages.system.post.deleteSuccess'))
      selectedRows.value = []
      tableRef.value?.elTableRef?.clearSelection()
      await refreshRemove()
    } catch {
      // The HTTP interceptor reports server-side dependency conflicts.
    }
  }

  const handleDialogSubmit = async (form: PostForm): Promise<void> => {
    if (!dialogVisible.value || dialogSaving.value) return
    const seq = editSeq
    dialogSaving.value = true
    try {
      await fetchSavePost(form)
      if (seq !== editSeq) return
      dialogVisible.value = false
      ElMessage.success(t('pages.system.post.saveSuccess'))
      if (dialogType.value === 'add') {
        await refreshCreate()
      } else {
        await refreshUpdate()
      }
    } catch {
      // 业务冲突（如重复编码）或 500 故障已由 HTTP 拦截器提示，保持弹窗开启不丢稿
    } finally {
      if (seq === editSeq) dialogSaving.value = false
    }
  }
</script>
