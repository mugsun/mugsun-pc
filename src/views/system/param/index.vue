<!-- 参数管理页面（useCrud 组合式收敛：列表+弹窗+删除+保存一体，见 hooks/core/useCrud） -->
<template>
  <div class="param-page art-full-height">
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
            v-perm="'sys:param:save'"
            @click="showDialog('add')"
            v-ripple
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.param.addParam')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:param:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="deleteSelected"
            v-ripple
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.param.deleteSelectedBtn')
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
        <template #paramValue="{ row }">
          <div v-if="isSensitiveParam(row)" class="param-secret rr-block" data-track-mask>
            <span>{{
              row.paramValue
                ? maskParamValue(row, revealedId === row.id)
                : t('pages.system.param.hiddenValue')
            }}</span>
            <ElButton
              v-if="row.paramValue"
              data-gate-action="toggle"
              link
              type="primary"
              :aria-pressed="revealedId === row.id"
              @click.stop="revealedId = revealedId === row.id ? undefined : row.id"
            >
              <ArtSvgIcon
                :icon="revealedId === row.id ? 'ri:lock-line' : 'ri:eye-line'"
                class="btn-icon"
              />
              {{ t(revealedId === row.id ? 'c6JobOss.param.hide' : 'c6JobOss.param.show') }}
            </ElButton>
          </div>
          <span v-else class="param-text" :title="row.paramValue">{{ row.paramValue || '—' }}</span>
        </template>
      </ArtTable>

      <ParamDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :param-data="currentRow"
        :saving="dialogSaving"
        @submit="onDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { computed, h, onDeactivated, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { isSensitiveParam, maskParamValue, type ParamForm, type ParamRow } from './paramGuard'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import { fetchParamPage, fetchSaveParam, fetchRemoveParam } from '@/api/system-manage'
  import ParamDialog from './modules/param-dialog.vue'
  import { ElButton } from 'element-plus'
  import { hasPerm } from '@/utils/permission'
  import type { ColumnOption } from '@/types/component'

  defineOptions({ name: 'SysParam' })

  const { t } = useI18n()
  const dialogSaving = ref(false)

  // ===== 查询栏 =====
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const revealedId = ref<ParamRow['id']>()
  const { width } = useWindowSize()
  const narrow = computed(() => width.value <= 768)
  const conceal = () => {
    revealedId.value = undefined
  }
  onDeactivated(conceal)
  const selectedRows = ref<ParamRow[]>([])
  const searchForm = ref({
    paramName: '',
    paramKey: '',
    paramValue: ''
  })
  const searchItems = computed(() => [
    {
      key: 'paramName',
      label: t('pages.system.param.fields.paramName'),
      type: 'input',
      props: { placeholder: t('pages.system.param.placeholder.paramName'), clearable: true }
    },
    {
      key: 'paramKey',
      label: t('pages.system.param.fields.paramKey'),
      type: 'input',
      props: { placeholder: t('pages.system.param.placeholder.paramKey'), clearable: true }
    },
    {
      key: 'paramValue',
      label: t('pages.system.param.fields.paramValue'),
      type: 'input',
      props: { placeholder: t('pages.system.param.placeholder.paramValue'), clearable: true }
    }
  ])
  const searched = computed(
    () =>
      !!searchForm.value.paramName || !!searchForm.value.paramKey || !!searchForm.value.paramValue
  )
  const emptyText = computed(() =>
    searched.value ? t('pages.system.param.emptySearch') : t('pages.system.param.emptyList')
  )

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 48, fixed: narrow.value ? false : 'left' },
    {
      type: 'index',
      width: 64,
      fixed: narrow.value ? false : 'left',
      label: t('table.column.index')
    },
    {
      prop: 'paramName',
      label: t('pages.system.param.fields.paramName'),
      minWidth: 160,
      fixed: narrow.value ? false : 'left',
      showOverflowTooltip: true
    },
    {
      prop: 'paramKey',
      label: t('pages.system.param.fields.paramKey'),
      minWidth: 180,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'paramValue',
      label: t('pages.system.param.fields.paramValue'),
      minWidth: 180,
      showOverflowTooltip: false,
      useSlot: true
    },
    {
      prop: 'remark',
      label: t('pages.system.param.fields.remark'),
      minWidth: 160,
      showOverflowTooltip: true
    },
    {
      prop: 'operation',
      label: t('pages.system.param.fields.operation'),
      width: 168,
      fixed: narrow.value ? false : 'right',
      // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
      formatter: (row: ParamRow) =>
        h('div', [
          hasPerm('sys:param:save')
            ? h(
                ElButton,
                {
                  'data-gate-action': 'edit',
                  link: true,
                  type: 'primary',
                  size: 'small',
                  onClick: () => showDialog('edit', row)
                },
                () => [
                  h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }),
                  t('pages.system.param.edit')
                ]
              )
            : null,
          hasPerm('sys:param:remove')
            ? h(
                ElButton,
                {
                  'data-gate-action': 'delete',
                  link: true,
                  type: 'danger',
                  size: 'small',
                  onClick: () => deleteRow(row)
                },
                () => [
                  h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
                  t('pages.system.param.delete')
                ]
              )
            : null
        ])
    }
  ]

  // 列表+弹窗+删除+保存 全由 useCrud 收敛（删后页码自动回退复用 useTable.refreshRemove）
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
    dialogVisible,
    dialogType,
    currentRow,
    showDialog,
    fetchData,
    refreshData,
    refreshRemove,
    refreshCreate,
    refreshUpdate,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    urlSync: true,
    persistKey: 'sys-param',
    shortcuts: true,
    listApi: fetchParamPage,
    saveApi: fetchSaveParam,
    removeApi: fetchRemoveParam,
    columnsFactory,
    label: t('pages.system.param.label'),
    rowName: (row) => row.paramName
  })

  watch([data, loading, dialogVisible], conceal, { flush: 'sync' })
  watch(
    () => [searchParams.paramName, searchParams.paramKey, searchParams.paramValue],
    () => {
      searchForm.value = {
        paramName: searchParams.paramName ?? '',
        paramKey: searchParams.paramKey ?? '',
        paramValue: searchParams.paramValue ?? ''
      }
    },
    { immediate: true }
  )

  // ===== 查询栏联动 =====
  const handleSearch = async (
    params: Pick<ParamForm, 'paramName' | 'paramKey' | 'paramValue'>
  ): Promise<void> => {
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      paramName: '',
      paramKey: '',
      paramValue: ''
    }
    await resetSearchParams()
  }

  const onDialogSubmit = async (form: ParamForm): Promise<void> => {
    if (dialogSaving.value) return
    dialogSaving.value = true
    try {
      await fetchSaveParam(form)
      dialogVisible.value = false
      ElMessage.success(t('pages.system.param.saveSuccess'))
      await (dialogType.value === 'add' ? refreshCreate() : refreshUpdate())
    } catch {
      // 业务冲突或服务异常已由 HTTP 拦截器统一提示，保持弹窗开启不丢稿
    } finally {
      dialogSaving.value = false
    }
  }

  const onSelectionChange = (rows: CrudRow[]): void => {
    selectedRows.value = rows.filter(
      (row): row is ParamRow => typeof row.id === 'number' || typeof row.id === 'string'
    )
  }

  const deleteRow = (row: ParamRow): void => {
    ElMessageBox.confirm(
      t('pages.system.param.deleteConfirm', { name: row.paramName }),
      t('pages.system.param.label'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveParam(row.id)
        ElMessage.success(t('pages.system.param.deleteSuccess'))
        selectedRows.value = []
        tableRef.value?.elTableRef?.clearSelection()
        await refreshRemove()
      })
      .catch(() => {})
  }

  const deleteSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.param.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.param.deleteBatchConfirm', { count: selectedRows.value.length }),
      t('pages.system.param.label'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveParam(selectedRows.value.map((row) => row.id))
        ElMessage.success(t('pages.system.param.deleteSuccess'))
        selectedRows.value = []
        tableRef.value?.elTableRef?.clearSelection()
        await refreshRemove()
      })
      .catch(() => {})
  }
</script>

<style scoped>
  .param-secret {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .param-text {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
