<!-- 租户独立数据源配置（对接 /system/tenant-datasource）：配置后该租户业务数据落独立库 -->
<template>
  <div class="tds-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElButton
            data-gate-action="create"
            v-perm="'sys:tenant-datasource:save'"
            type="primary"
            @click="showCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.tenantDatasource.create')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:tenant-datasource:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.tenantDatasource.deleteSelected')
            }}</ElButton
          >
        </div>
      </div>

      <ElAlert
        class="tds-info-banner"
        type="info"
        show-icon
        :closable="false"
        :title="$t('pages.system.tenantDatasource.alertTip')"
      />

      <div class="tds-table-wrap">
        <ElTable
          v-loading="loading"
          :data="tableData"
          class="tds-table"
          height="100%"
          @selection-change="onSelectionChange"
        >
          <template #empty>
            <ArtEmptyState
              v-if="!loading"
              :scene="filtering ? 'empty-search' : 'empty-data'"
              size="compact"
              :description="emptyText"
            >
              <template v-if="!filtering" #actions>
                <ElButton
                  data-gate-action="create"
                  v-perm="'sys:tenant-datasource:save'"
                  type="primary"
                  size="small"
                  @click="showCreate"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.tenantDatasource.create')
                  }}</ElButton
                >
              </template>
            </ArtEmptyState>
          </template>
          <ElTableColumn type="selection" width="40" :fixed="narrow ? false : 'left'" />
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="48"
            :fixed="narrow ? false : 'left'"
          />
          <ElTableColumn
            prop="tenantCode"
            :label="$t('pages.system.tenantDatasource.tenantCode')"
            width="84"
            :fixed="narrow ? false : 'left'"
            class-name="font-mono-code"
          />
          <ElTableColumn
            prop="dsUrl"
            :label="$t('pages.system.tenantDatasource.dsUrl')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <div class="tds-url-cell">
                <ElTag
                  v-if="detectDbDialect(row.dsUrl)"
                  :type="detectDbDialect(row.dsUrl)!.type"
                  size="small"
                  class="tds-dialect-tag"
                >
                  {{ detectDbDialect(row.dsUrl)!.label }}
                </ElTag>
                <span class="font-mono-code tds-url-text">{{ row.dsUrl }}</span>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="dsUsername"
            :label="$t('pages.system.tenantDatasource.username')"
            min-width="84"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.tenantDatasource.isolation')" width="112">
            <template #default="{ row }">
              <!-- schema 策略展示「Schema + schema 名」，列宽按内容预留，避免溢出被裁 -->
              <ElTag :type="row.isolationType === 2 ? 'warning' : 'primary'">
                {{
                  row.isolationType === 2
                    ? $t('pages.system.tenantDatasource.schemaTag', { name: row.schemaName || '' })
                    : $t('pages.system.tenantDatasource.isolatedDb')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.tenantDatasource.status')" width="72">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.tenantDatasource.enabled')
                    : $t('pages.system.tenantDatasource.disabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="remark"
            :label="$t('pages.system.tenantDatasource.remark')"
            min-width="84"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.tenantDatasource.actions')"
            width="204"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <div class="tds-op-actions">
                <ElButton
                  data-gate-action="query"
                  v-perm="'sys:tenant-datasource:save'"
                  link
                  type="primary"
                  @click="testRow(row)"
                  ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                    $t('pages.system.tenantDatasource.testConnection')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:tenant-datasource:save'"
                  link
                  type="primary"
                  @click="showEdit(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.tenantDatasource.edit')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:tenant-datasource:remove'"
                  link
                  type="danger"
                  @click="remove(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.tenantDatasource.delete')
                  }}</ElButton
                >
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="total > 0" class="tds-pager">
        <ElPagination
          v-model:current-page="pageNum"
          v-model:page-size="pageSize"
          background
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          @current-change="loadData"
          @size-change="handleSizeChange"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :title="
        form.id
          ? $t('pages.system.tenantDatasource.editTitle')
          : $t('pages.system.tenantDatasource.create')
      "
      width="min(680px, 94vw)"
      align-center
      destroy-on-close
      class="tds-dialog"
      :close-on-click-modal="false"
    >
      <ElForm
        ref="formRef"
        :model="form"
        :rules="rules"
        :label-width="formLabelWidth"
        class="tds-dialog-form"
        autocomplete="off"
      >
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.tenantCode')" prop="tenantCode">
              <ElSelect
                v-model="form.tenantCode"
                filterable
                allow-create
                default-first-option
                :placeholder="$t('pages.system.tenantDatasource.tenantCodePlaceholder')"
                :disabled="!!form.id"
                style="width: 100%"
              >
                <ElOption
                  v-for="item in tenantOptions"
                  :key="item.tenantCode"
                  :label="`${item.tenantCode} · ${item.tenantName}`"
                  :value="item.tenantCode"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.isolation')" prop="isolationType">
              <ElSelect v-model="form.isolationType" style="width: 100%">
                <ElOption :label="$t('pages.system.tenantDatasource.isolationDb')" :value="1" />
                <ElOption :label="$t('pages.system.tenantDatasource.isolationSchema')" :value="2" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.isolationType === 2" :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.schemaName')" prop="schemaName">
              <ElInput
                v-model="form.schemaName"
                :placeholder="$t('pages.system.tenantDatasource.schemaNamePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.dsUrl')" prop="dsUrl">
              <ElInput v-model="form.dsUrl" placeholder="jdbc:postgresql://host:5432/db" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.username')" prop="dsUsername">
              <ElInput
                v-model="form.dsUsername"
                :placeholder="$t('pages.system.tenantDatasource.usernamePlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.password')" prop="dsPassword">
              <ElInput
                v-model="form.dsPassword"
                type="password"
                autocomplete="new-password"
                show-password
                :placeholder="
                  form.id
                    ? $t('pages.system.tenantDatasource.passwordEditPlaceholder')
                    : $t('pages.system.tenantDatasource.passwordPlaceholder')
                "
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.tenantDatasource.status')">
              <ElSwitch v-model="form.status" :active-value="1" :inactive-value="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem :label="$t('pages.system.tenantDatasource.remark')">
              <ElInput
                v-model="form.remark"
                type="textarea"
                :rows="2"
                :placeholder="$t('pages.system.tenantDatasource.remarkPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="query" :loading="testing" @click="testForm"
          ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
            $t('pages.system.tenantDatasource.testConnection')
          }}</ElButton
        >
        <ElButton data-gate-action="edit" type="primary" :loading="dialogSaving" @click="submit">{{
          $t('pages.system.tenantDatasource.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, ref, reactive, onMounted, onDeactivated, onBeforeUnmount } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import {
    fetchTenantDatasourcePage,
    fetchSubmitTenantDatasource,
    fetchTestTenantDatasource,
    fetchRemoveTenantDatasource
  } from '@/api/datasource'
  import { fetchTenantList } from '@/api/system-manage'
  import { confirmDangerAction } from '@/utils/ui/confirmDanger'

  defineOptions({ name: 'TenantDatasource' })

  const { t, locale } = useI18n()
  const formLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '108px'))
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)

  const searchForm = ref({ tenantCode: '' })
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const searchItems = computed(() => [
    {
      key: 'tenantCode',
      label: t('pages.system.tenantDatasource.tenantCode'),
      type: 'input',
      props: {
        placeholder: t('pages.system.tenantDatasource.tenantCodePlaceholder'),
        clearable: true
      }
    }
  ])
  type DialectTag = {
    label: string
    type: 'primary' | 'success' | 'warning' | 'danger' | 'info'
  }

  const detectDbDialect = (jdbcUrl?: string): DialectTag | null => {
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

  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.tenantDatasource.emptySearch')
      : t('pages.system.tenantDatasource.empty')
  )

  const tableData = ref<any[]>([])
  const tenantOptions = ref<any[]>([])
  const loading = ref(true)
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const testing = ref(false)
  const formRef = ref<FormInstance>()

  const form = reactive<Record<string, any>>({
    id: null,
    tenantCode: '',
    isolationType: 1,
    schemaName: '',
    dsUrl: '',
    dsUsername: '',
    dsPassword: '',
    status: 1,
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    tenantCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.tenantCodeRequired'),
        trigger: 'change'
      },
      {
        pattern: /^[0-9A-Za-z]{1,12}$/,
        message: t('pages.system.tenantDatasource.tenantCodeInvalid'),
        trigger: ['blur', 'change']
      }
    ],
    schemaName:
      form.isolationType === 2
        ? [
            {
              required: true,
              whitespace: true,
              message: t('pages.system.tenantDatasource.schemaNameRequired'),
              trigger: 'blur'
            },
            {
              pattern: /^[A-Za-z_][A-Za-z0-9_]{0,63}$/,
              message: t('pages.system.tenantDatasource.schemaNameInvalid'),
              trigger: 'blur'
            }
          ]
        : [],
    dsUrl: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.dsUrlRequired'),
        trigger: 'blur'
      },
      {
        pattern: /^jdbc:/i,
        message: t('pages.system.tenantDatasource.dsUrlInvalid'),
        trigger: 'blur'
      }
    ],
    dsUsername: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.tenantDatasource.usernameRequired'),
        trigger: 'blur'
      }
    ],
    dsPassword: form.id
      ? []
      : [
          {
            required: true,
            whitespace: true,
            message: t('pages.system.tenantDatasource.passwordRequired'),
            trigger: 'blur'
          }
        ]
  }))

  const loadTenants = async (): Promise<void> => {
    try {
      const list = (await fetchTenantList({})) || []
      tenantOptions.value = list.filter((x: any) => x.tenantCode && x.tenantCode !== '000000')
    } catch {
      tenantOptions.value = []
    }
  }

  const loadData = async (): Promise<void> => {
    loading.value = true
    filtering.value = Boolean(searchForm.value.tenantCode)
    try {
      selectedRows.value = []
      const resp = await fetchTenantDatasourcePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        tenantCode: searchForm.value.tenantCode || undefined
      })
      tableData.value = resp?.records ?? []
      total.value = resp?.totalRow ?? resp?.total ?? 0
    } finally {
      loading.value = false
    }
  }

  onMounted(() => {
    void loadData()
    void loadTenants()
  })

  const handleSizeChange = (): void => {
    pageNum.value = 1
    void loadData()
  }

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows
  }

  const handleSearch = async (): Promise<void> => {
    pageNum.value = 1
    await loadData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { tenantCode: '' }
    pageNum.value = 1
    await loadData()
  }

  const showCreate = (): void => {
    Object.assign(form, {
      id: null,
      tenantCode: '',
      isolationType: 1,
      schemaName: '',
      dsUrl: '',
      dsUsername: '',
      dsPassword: '',
      status: 1,
      remark: ''
    })
    dialogVisible.value = true
  }

  const showEdit = (row: any): void => {
    Object.assign(form, {
      id: row.id,
      tenantCode: row.tenantCode,
      isolationType: row.isolationType ?? 1,
      schemaName: row.schemaName ?? '',
      dsUrl: row.dsUrl,
      dsUsername: row.dsUsername,
      dsPassword: '',
      status: row.status,
      remark: row.remark
    })
    dialogVisible.value = true
  }

  const buildPayload = (): Record<string, any> => {
    // 编辑时密码留空 = 不改密码：不带这个字段提交，后端按“不传即保留原密码”处理（不把库密码写空）
    const payload: Record<string, any> = { ...form }
    if (payload.id && (!payload.dsPassword || payload.dsPassword === '******')) {
      delete payload.dsPassword
    }
    return payload
  }

  const testForm = async (): Promise<void> => {
    if (!formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return
    testing.value = true
    try {
      await fetchTestTenantDatasource(buildPayload())
    } catch {
      /* 失败提示由请求层展示 */
    } finally {
      testing.value = false
    }
  }

  const testRow = async (row: any): Promise<void> => {
    try {
      await fetchTestTenantDatasource({ id: row.id })
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value) return
    const valid = await formRef.value.validate().catch(() => false)
    if (!valid) return
    dialogSaving.value = true
    try {
      await fetchSubmitTenantDatasource(buildPayload())
      ElMessage.success(t('pages.system.tenantDatasource.msgSaved'))
      dialogVisible.value = false
      loadData()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正，避免未捕获 [VueError] HttpError */
    } finally {
      dialogSaving.value = false
    }
  }

  const confirmRemove = async (
    message: string,
    ids: (number | string)[],
    expectedText: string
  ): Promise<void> => {
    const confirmed = await confirmDangerAction({
      title: t('pages.system.tenantDatasource.deleteTitle'),
      description: message,
      expectedText
    })
    if (!confirmed) return
    try {
      await fetchRemoveTenantDatasource(ids)
      ElMessage.success(t('pages.system.tenantDatasource.msgDeleted'))
      loadData()
    } catch {
      /* request error toast */
    }
  }

  const remove = (row: any): void => {
    void confirmRemove(
      t('pages.system.tenantDatasource.confirmDelete', { code: row.tenantCode }),
      [row.id],
      String(row.tenantCode || row.id)
    )
  }

  const removeSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.tenantDatasource.selectFirst'))
      return
    }
    const expected =
      selectedRows.value.length === 1
        ? String(selectedRows.value[0].tenantCode || selectedRows.value[0].id)
        : 'DELETE'
    void confirmRemove(
      t('pages.system.tenantDatasource.confirmDeleteSelected', {
        count: selectedRows.value.length
      }),
      selectedRows.value.map((row) => row.id),
      expected
    )
  }

  const closeOverlays = (): void => {
    dialogVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(closeOverlays)
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
  onBeforeUnmount(closeOverlays)
</script>

<style scoped>
  .tds-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .tds-info-banner {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .tds-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .tds-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .tds-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .tds-op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
  }

  .tds-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .tds-url-cell {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
    max-width: 100%;
  }

  .tds-dialect-tag {
    flex-shrink: 0;
  }

  .tds-url-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tds-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .tds-dialog-form :deep(.el-form-item) {
    margin-bottom: 20px;
  }
</style>

<!-- 弹窗内容 teleport 到 body：选 schema 策略后表单项增多超高时需非 scoped 类限定内部滚动（同 notice-dialog 范式），防矮视口下保存按钮挤出视口 -->
<style>
  .tds-dialog .el-dialog__body {
    max-height: 72vh;
    overflow-y: auto;
  }
</style>
