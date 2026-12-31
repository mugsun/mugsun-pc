<!-- 代码生成数据源：登记多套库，口令不回显，连不上用警告说明下一步 -->
<template>
  <div class="gen-ds-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        v-model:columns="columnChecks"
        :loading="loading"
        layout="refresh,size,fullscreen,columns,settings"
        @refresh="refreshData"
      >
        <template #left>
          <div class="art-page-toolbar">
            <div class="art-page-toolbar__left">
              <ElInput
                type="search"
                v-model="name"
                clearable
                class="name-input"
                :placeholder="$t('pages.system.genDatasource.namePlaceholder')"
                @keyup.enter="search"
                @clear="search"
              />
              <ElButton data-gate-action="query" type="primary" plain @click="search"
                ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.search')
                }}</ElButton
              >
              <ElButton data-gate-action="query" @click="resetSearch">{{
                $t('pages.system.genDatasource.reset')
              }}</ElButton>
            </div>
            <div class="art-page-toolbar__right">
              <ElButton
                data-gate-action="create"
                v-perm="'sys:gen-ds:save'"
                type="primary"
                @click="openCreate"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.create')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:gen-ds:remove'"
                type="danger"
                :disabled="!selected.length"
                plain
                @click="removeSelected"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.removeBatch')
                }}</ElButton
              >
            </div>
          </div>
        </template>
      </ArtTableHeader>
      <div class="gen-ds-table-wrap">
        <ArtTable
          :data="rows as CrudRow[]"
          :loading="loading"
          :columns="columns"
          class="gen-ds-table"
          :show-table-header="false"
          :pagination="paginationMobile"
          :pagination-options="
            paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
          "
          :empty-text="$t('pages.system.genDatasource.empty')"
          :has-active-filters="filtering"
          @reset-filters="resetSearch"
          :error-message="error?.message"
          @retry="refreshData"
          @pagination:size-change="handleSizeChange"
          @pagination:current-change="handleCurrentChange"
          @selection-change="handleSelectionChange"
        >
          <template v-if="!error && !filtering" #empty-actions>
            <ElButton
              data-gate-action="create"
              v-perm="'sys:gen-ds:save'"
              type="primary"
              size="small"
              @click="openCreate"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.genDatasource.create')
              }}</ElButton
            >
          </template>
          <template #jdbcUrl="{ row }">
            <div class="ds-url-cell">
              <ElTag
                v-if="detectDbDialect(row.jdbcUrl)"
                :type="detectDbDialect(row.jdbcUrl)!.type"
                size="small"
                class="ds-dialect-tag"
              >
                {{ detectDbDialect(row.jdbcUrl)!.label }}
              </ElTag>
              <span class="font-mono-code ds-url-text">{{ row.jdbcUrl }}</span>
            </div>
          </template>
          <template #status="{ row }">
            <ElTag :type="row.connectStatus === 1 ? 'success' : 'warning'">{{
              statusLabel(row.connectStatus)
            }}</ElTag>
          </template>
          <template #operation="{ row }">
            <div class="gen-ds-op-actions">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:gen-ds:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="query"
                v-perm="'sys:gen-ds:test'"
                link
                type="primary"
                @click="testOne(row)"
                ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.test')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:gen-ds:remove'"
                link
                type="danger"
                @click="removeOne(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.remove')
                }}</ElButton
              >
            </div>
          </template>
        </ArtTable>
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :title="
        form.id ? $t('pages.system.genDatasource.edit') : $t('pages.system.genDatasource.create')
      "
      width="min(520px, 94vw)"
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="96px">
        <ElFormItem :label="$t('pages.system.genDatasource.name')" prop="dsName">
          <ElInput v-model="form.dsName" maxlength="64" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.url')" prop="jdbcUrl">
          <ElInput
            v-model="form.jdbcUrl"
            maxlength="300"
            :placeholder="$t('pages.system.genDatasource.urlPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.username')" prop="username">
          <ElInput v-model="form.username" maxlength="64" />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.genDatasource.password')"
          prop="password"
          :required="!form.id"
        >
          <ElInput
            v-model="form.password"
            type="password"
            show-password
            maxlength="128"
            autocomplete="new-password"
            :placeholder="
              form.id
                ? $t('pages.system.genDatasource.passwordKeepPlaceholder')
                : $t('pages.system.genDatasource.passwordPlaceholder')
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.remark')" prop="remark">
          <ElInput v-model="form.remark" maxlength="200" />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import type { GenDatasource } from '@/api/system-manage'
  import type { ColumnOption } from '@/types/component'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import ArtTable from '@/components/core/tables/art-table/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { computed, onDeactivated, reactive, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchGenDatasourcePage,
    fetchRemoveGenDatasource,
    fetchSaveGenDatasource,
    fetchTestGenDatasource
  } from '@/api/system-manage'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'

  defineOptions({ name: 'GenDatasource' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const name = ref('')
  const visible = ref(false)
  const saving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    dsName: '',
    jdbcUrl: '',
    username: '',
    password: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    dsName: [
      { required: true, message: t('pages.system.genDatasource.nameRequired'), trigger: 'blur' }
    ],
    jdbcUrl: [
      { required: true, message: t('pages.system.genDatasource.urlRequired'), trigger: 'blur' }
    ],
    username: [
      { required: true, message: t('pages.system.genDatasource.usernameRequired'), trigger: 'blur' }
    ],
    password: [
      {
        validator: (_rule, value, callback) => {
          if (!form.id && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.genDatasource.passwordRequired')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  type DialectTag = {
    label: string
    type: 'primary' | 'success' | 'warning' | 'danger' | 'info'
  }

  function detectDbDialect(jdbcUrl?: string): DialectTag | null {
    const raw = (jdbcUrl || '').trim().toLowerCase()
    if (!raw.startsWith('jdbc:')) return null
    if (raw.startsWith('jdbc:postgresql:')) return { label: 'PostgreSQL', type: 'primary' }
    if (raw.startsWith('jdbc:opengauss:')) return { label: 'openGauss', type: 'primary' }
    if (raw.startsWith('jdbc:kingbase')) return { label: 'KingbaseES', type: 'primary' }
    if (raw.startsWith('jdbc:mysql:') || raw.startsWith('jdbc:mariadb:'))
      return { label: 'MySQL', type: 'success' }
    if (raw.startsWith('jdbc:dm:')) return { label: 'DM8', type: 'warning' }
    if (raw.startsWith('jdbc:oracle:')) return { label: 'Oracle', type: 'danger' }
    if (raw.startsWith('jdbc:sqlserver:')) return { label: 'SQL Server', type: 'warning' }
    if (raw.startsWith('jdbc:h2:') || raw.startsWith('jdbc:sqlite:'))
      return { label: 'H2 / SQLite', type: 'info' }
    const match = /^jdbc:([a-z0-9_-]+):/.exec(raw)
    return match ? { label: match[1].toUpperCase(), type: 'info' } : null
  }

  function statusLabel(status?: number) {
    if (status === 1) return t('pages.system.genDatasource.connected')
    if (status === 0) return t('pages.system.genDatasource.disconnected')
    return t('pages.system.genDatasource.pending')
  }

  const columnsFactory = (): ColumnOption[] => [
    { type: 'selection', width: 44, fixed: fixedLeft.value },
    { type: 'index', label: t('table.column.index'), width: 52, fixed: fixedLeft.value },
    {
      prop: 'dsName',
      label: t('pages.system.genDatasource.name'),
      minWidth: 108,
      fixed: fixedLeft.value,
      showOverflowTooltip: true
    },
    {
      prop: 'jdbcUrl',
      label: t('pages.system.genDatasource.url'),
      minWidth: 196,
      showOverflowTooltip: true,
      useSlot: true
    },
    {
      prop: 'username',
      label: t('pages.system.genDatasource.username'),
      minWidth: 88,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    { prop: 'status', label: t('pages.system.genDatasource.status'), width: 84, useSlot: true },
    {
      prop: 'connectMsg',
      label: t('pages.system.genDatasource.message'),
      minWidth: 116,
      showOverflowTooltip: true
    },
    {
      prop: 'operation',
      label: t('table.column.operation'),
      width: 200,
      fixed: fixedRight.value,
      useSlot: true
    }
  ]

  const {
    data: rows,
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
    refreshCreate,
    refreshUpdate,
    selectedRows: selected,
    handleSelectionChange
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      name
    }: {
      pageNum: number
      pageSize: number
      name?: string
    }) => {
      const page = await fetchGenDatasourcePage({ pageNum, pageSize, name })
      return { pageNumber: pageNum, ...page }
    },
    apiParams: { pageNum: 1, pageSize: 20 },
    urlSync: true,
    persistKey: 'sys:gen-datasource',
    shortcuts: true,
    columnsFactory
  })

  const filtering = computed(() => !!searchParams.name)
  watch(
    () => [searchParams.name] as const,
    ([queryName]) => {
      name.value = queryName ?? ''
    },
    { immediate: true }
  )
  function search() {
    replaceSearchParams({ name: name.value.trim() || undefined })
    return fetchData()
  }
  function resetSearch() {
    name.value = ''
    return resetSearchParams()
  }

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: visible,
    watchRouteLeave: true
  })
  const handleCancel = () =>
    beforeClose(() => {
      visible.value = false
    })

  function openCreate() {
    Object.assign(form, { id: '', dsName: '', jdbcUrl: '', username: '', password: '', remark: '' })
    markClean()
    visible.value = true
  }

  function openEdit(row: GenDatasource) {
    Object.assign(form, {
      id: String(row.id),
      dsName: row.dsName,
      jdbcUrl: row.jdbcUrl,
      username: row.username,
      password: '',
      remark: row.remark || ''
    })
    markClean()
    visible.value = true
  }

  async function submit() {
    if (!formRef.value || saving.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        const result = await fetchSaveGenDatasource({ ...form, id: form.id || undefined })
        visible.value = false
        if (result?.connected) ElMessage.success(t('pages.system.genDatasource.savedConnected'))
        else ElMessage.warning(result?.message || t('pages.system.genDatasource.disconnected'))
        await (!form.id ? refreshCreate() : refreshUpdate())
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  async function testOne(row: GenDatasource) {
    try {
      const result = await fetchTestGenDatasource(String(row.id))
      if (result?.connected)
        ElMessage.success(result.message || t('pages.system.genDatasource.connected'))
      else ElMessage.warning(result?.message || t('pages.system.genDatasource.disconnected'))
      await refreshData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function removeIds(ids: string[], expectedText: string) {
    const confirmed = await confirmDangerAction({
      title: t('pages.system.genDatasource.removeTitle'),
      description: t('pages.system.genDatasource.removeConfirm', { count: ids.length }),
      expectedText
    })
    if (!confirmed) return
    try {
      await fetchRemoveGenDatasource(ids)
    } catch {
      return
    }
    await refreshRemove()
  }

  function removeOne(row: GenDatasource) {
    void removeIds([String(row.id)], String(row.dsName || row.id))
  }

  function removeSelected() {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.genDatasource.selectDelete'))
      return
    }
    const expected =
      selected.value.length === 1
        ? String(selected.value[0].dsName || selected.value[0].id)
        : 'DELETE'
    void removeIds(
      selected.value.map((row) => String(row.id)),
      expected
    )
  }

  onDeactivated(() => {
    visible.value = false
    ElMessageBox.close()
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .name-input {
    width: min(220px, 100%);
  }

  .gen-ds-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .gen-ds-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .gen-ds-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .gen-ds-op-actions {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .gen-ds-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ds-url-cell {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .ds-dialect-tag {
    flex-shrink: 0;
  }

  .ds-url-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
