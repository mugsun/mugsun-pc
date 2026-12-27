<!-- 在线代码生成（元数据驱动·对齐平台规约全栈产物） -->
<template>
  <div class="gen-page art-full-height">
    <ElCard class="art-table-card">
      <ElDescriptions
        :title="$t('pages.system.gen.datasource')"
        :column="narrow ? 1 : 4"
        label-width="72px"
        border
        size="small"
        class="gen-ds"
      >
        <!-- 后端读不到连接配置时字段为 null，统一 '—' 兜底，避免出现无标题空白格 -->
        <ElDescriptionsItem :label="$t('pages.system.gen.dsName')">{{
          selectedSource ? selectedSource.dsName : datasource.name || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.gen.dsDriver')">{{
          datasource.driver || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.gen.dsUsername')">{{
          datasource.username || '—'
        }}</ElDescriptionsItem>
        <ElDescriptionsItem :label="$t('pages.system.gen.dsUrl')" :span="1">{{
          selectedSource ? $t('pages.system.gen.registeredSource') : datasource.url || '—'
        }}</ElDescriptionsItem>
      </ElDescriptions>
      <ElAlert
        class="gen-ds"
        :type="scheme ? 'success' : 'info'"
        :closable="false"
        show-icon
        :title="
          scheme
            ? $t('pages.system.genScheme.using', {
                name: scheme.schemeName,
                module: scheme.moduleName,
                pkg: scheme.basePackage,
                author: scheme.author
              })
            : $t('pages.system.genScheme.none')
        "
      />

      <div class="gen-form">
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.source') }}</span>
          <ElSelect
            v-model="sourceId"
            :aria-label="$t('pages.system.gen.source')"
            class="gen-select"
            @change="onSourceChange"
          >
            <ElOption :label="$t('pages.system.gen.primarySource')" value="primary" />
            <ElOption
              v-for="item in sources"
              :key="item.id"
              :label="item.dsName"
              :value="String(item.id)"
            />
          </ElSelect>
        </div>
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.table') }}</span>
          <ElSelect
            v-model="importForm.tableName"
            :aria-label="$t('pages.system.gen.table')"
            filterable
            :placeholder="$t('pages.system.gen.tablePlaceholder')"
            class="gen-select"
          >
            <ElOption v-for="t in tables" :key="t.name" :label="tableLabel(t)" :value="t.name" />
          </ElSelect>
        </div>
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.module') }}</span>
          <ElInput
            v-model="importForm.moduleName"
            class="gen-input-sm"
            :placeholder="$t('pages.system.gen.modulePlaceholder')"
          />
        </div>
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.basePackage') }}</span>
          <ElInput
            v-model="importForm.basePackage"
            class="gen-input-md"
            placeholder="com.mugsun.boot"
          />
        </div>
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.prefix') }}</span>
          <ElInput
            v-model="importForm.tablePrefix"
            class="gen-input-xs"
            :placeholder="$t('pages.system.gen.prefixPlaceholder')"
          />
        </div>
        <div class="gen-field">
          <span class="gen-label">{{ $t('pages.system.gen.author') }}</span>
          <ElInput v-model="importForm.author" class="gen-input-xs" placeholder="mugsun" />
        </div>
        <ElButton
          data-gate-action="import"
          v-perm="'sys:gen:import'"
          type="primary"
          class="gen-import-btn"
          :loading="importing"
          :disabled="!importForm.tableName"
          @click="onImport"
        >
          <ArtSvgIcon icon="ri:download-line" class="btn-icon" />
          {{ $t('pages.system.gen.importBtn') }}
        </ElButton>
      </div>

      <!-- 列表自由增长：包一层 flex:1 定高壳，表格 height="100%" 内部滚动，防矮视口裁切 -->
      <div class="gen-list-wrap">
        <ElTable v-loading="listLoading" :data="genList" size="small" height="100%">
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="tableName"
            :label="$t('pages.system.gen.colTableName')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="entityName"
            :label="$t('pages.system.gen.colEntity')"
            min-width="140"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="moduleName"
            :label="$t('pages.system.gen.module')"
            min-width="100"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="functionName"
            :label="$t('pages.system.gen.colFunction')"
            min-width="140"
            show-overflow-tooltip
          />
          <template #empty>
            <ArtEmptyState
              scene="empty-data"
              size="compact"
              :description="$t('pages.system.gen.emptyList')"
            />
          </template>
          <ElTableColumn
            :label="$t('pages.system.gen.colOperation')"
            width="236"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <div class="op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:gen:edit'"
                  link
                  type="primary"
                  size="small"
                  @click="openConfig(row)"
                  ><ArtSvgIcon icon="ri:settings-3-line" class="btn-icon" />{{
                    $t('pages.system.gen.config')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="query"
                  v-perm="'sys:gen:preview'"
                  link
                  type="primary"
                  size="small"
                  @click="openPreview(row)"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    $t('pages.system.gen.preview')
                  }}</ElButton
                >
                <ElDropdown trigger="click">
                  <ElButton data-gate-action="query" link type="primary" size="small">
                    {{ $t('common.more') }}
                    <ArtSvgIcon icon="ri:arrow-down-wide-fill" class="ml-0.5 text-xs" />
                  </ElButton>
                  <template #dropdown>
                    <ElDropdownMenu>
                      <ElDropdownItem v-perm="'sys:gen:preview'" @click="doDownload(row)">
                        {{ $t('pages.system.gen.download') }}
                      </ElDropdownItem>
                      <ElDropdownItem v-perm="'sys:gen:edit'" @click="doSync(row)">
                        {{ $t('pages.system.gen.sync') }}
                      </ElDropdownItem>
                      <ElDropdownItem
                        v-perm="'sys:gen:edit'"
                        divided
                        class="!text-danger"
                        @click="doRemove(row)"
                      >
                        {{ $t('pages.system.gen.delete') }}
                      </ElDropdownItem>
                    </ElDropdownMenu>
                  </template>
                </ElDropdown>
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <!-- 字段级配置 -->
    <ElDialog
      v-if="configVisible"
      v-model="configVisible"
      :title="$t('pages.system.gen.configTitle')"
      width="min(920px, 94vw)"
      align-center
      destroy-on-close
      @closed="configVisible = false"
      :close-on-click-modal="false"
    >
      <div v-if="configTable" class="gen-config-bar">
        <span class="gen-label">{{ $t('pages.system.gen.tpl') }}</span>
        <ElSelect v-model="configTable.tplCategory" style="width: 120px">
          <ElOption :label="$t('pages.system.gen.tplCrud')" value="crud" />
          <ElOption :label="$t('pages.system.gen.tplTree')" value="tree" />
          <ElOption :label="$t('pages.system.gen.tplMaster')" value="master" />
        </ElSelect>
        <template v-if="configTable.tplCategory === 'tree'">
          <span class="gen-label">{{ $t('pages.system.gen.treeParentField') }}</span>
          <ElInput
            v-model="configTable.treeParentField"
            style="width: 130px"
            placeholder="parent_id"
          />
        </template>
        <template v-if="configTable.tplCategory === 'master'">
          <span class="gen-label">{{ $t('pages.system.gen.subTable') }}</span>
          <ElInput
            v-model="configTable.subTableName"
            style="width: 170px"
            :placeholder="$t('pages.system.gen.subTablePlaceholder')"
          />
          <span class="gen-label">{{ $t('pages.system.gen.subJoinField') }}</span>
          <ElInput
            v-model="configTable.subJoinField"
            style="width: 130px"
            :placeholder="$t('pages.system.gen.subJoinPlaceholder')"
          />
        </template>
      </div>
      <ElTable :data="configColumns" size="small" max-height="420">
        <ElTableColumn
          prop="javaField"
          :label="$t('pages.system.gen.colField')"
          min-width="140"
          class-name="font-mono-code"
          show-overflow-tooltip
          :fixed="fixedLeft"
        />
        <ElTableColumn
          prop="javaType"
          :label="$t('pages.system.gen.colType')"
          min-width="100"
          class-name="font-mono-code"
          show-overflow-tooltip
        />
        <ElTableColumn :label="$t('pages.system.gen.colComment')" min-width="130">
          <template #default="{ row }">
            <ElInput v-model="row.columnComment" size="small" />
          </template>
        </ElTableColumn>
        <ElTableColumn :label="$t('pages.system.gen.colControl')" width="130">
          <template #default="{ row }">
            <ElSelect v-model="row.htmlType" size="small">
              <ElOption v-for="h in htmlTypes" :key="h" :label="h" :value="h" />
            </ElSelect>
          </template>
        </ElTableColumn>
        <ElTableColumn :label="$t('pages.system.gen.colDict')" width="130">
          <template #default="{ row }">
            <ElInput
              v-model="row.dictType"
              size="small"
              :placeholder="$t('pages.system.gen.dictPlaceholder')"
            />
          </template>
        </ElTableColumn>
        <ElTableColumn :label="$t('pages.system.gen.colList')" width="84" align="center">
          <template #default="{ row }">
            <ElSwitch v-model="row.isList" :active-value="1" :inactive-value="0" />
          </template>
        </ElTableColumn>
        <ElTableColumn :label="$t('pages.system.gen.colForm')" width="84" align="center">
          <template #default="{ row }">
            <ElSwitch v-model="row.isEdit" :active-value="1" :inactive-value="0" />
          </template>
        </ElTableColumn>
        <ElTableColumn :label="$t('pages.system.gen.colQuery')" width="84" align="center">
          <template #default="{ row }">
            <ElSwitch v-model="row.isQuery" :active-value="1" :inactive-value="0" />
          </template>
        </ElTableColumn>
      </ElTable>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="configVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="configSaving"
          @click="saveConfig"
          >{{ $t('pages.system.gen.saveConfig') }}</ElButton
        >
      </template>
    </ElDialog>

    <!-- 代码预览 -->
    <ElDialog
      v-if="previewVisible"
      v-model="previewVisible"
      :title="$t('pages.system.gen.previewTitle')"
      width="min(1000px, 94vw)"
      align-center
      destroy-on-close
      @closed="previewVisible = false"
      :close-on-click-modal="false"
    >
      <ElTabs v-model="activeTab">
        <ElTabPane v-for="tab in codeTabs" :key="tab.key" :label="tab.label" :name="tab.key">
          <pre class="gen-code">{{ code[tab.key] }}</pre>
        </ElTabPane>
      </ElTabs>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="previewVisible = false">{{
          $t('pages.system.gen.close')
        }}</ElButton>
        <ElButton data-gate-action="query" @click="copyActiveCode">{{
          $t('common.copy')
        }}</ElButton>
        <ElButton data-gate-action="export" type="success" @click="doDownload(previewRow)"
          ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
            $t('pages.system.gen.downloadZip')
          }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { ref, reactive, computed, onMounted, onDeactivated } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchGenDatasource,
    fetchGenDatasourceOptions,
    fetchGenTables,
    fetchEnabledGenScheme,
    fetchGenImport,
    fetchGenList,
    fetchGenRemove,
    fetchGenMeta,
    fetchSaveGenMeta,
    fetchGenSync,
    fetchGenPreviewMeta,
    downloadGenZip
  } from '@/api/system-manage'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Gen' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  const datasource = ref<Record<string, any>>({})
  const sources = ref<Array<{ id: string; dsName: string }>>([])
  const sourceId = ref('primary')
  const scheme = ref<any>(null)
  const selectedSource = computed(
    () => sources.value.find((item) => String(item.id) === sourceId.value) || null
  )
  const tables = ref<any[]>([])
  const genList = ref<any[]>([])
  const importing = ref(false)
  const listLoading = ref(false)
  const configSaving = ref(false)

  const importForm = reactive({
    tableName: '',
    moduleName: 'system',
    basePackage: 'com.mugsun.boot',
    tablePrefix: '',
    author: 'mugsun'
  })

  const htmlTypes = [
    'input',
    'textarea',
    'select',
    'radio',
    'checkbox',
    'number',
    'datetime',
    'switch'
  ]
  const codeTabs = computed(() => {
    const labels: Record<string, string> = {
      entity: 'Entity',
      mapper: 'Mapper',
      childEntity: 'ChildEntity',
      childMapper: 'ChildMapper',
      service: 'Service',
      controller: 'Controller',
      vue: t('pages.system.gen.tabVue'),
      api: 'api.ts',
      type: 'type.ts',
      menu: t('pages.system.gen.tabMenu')
    }
    const keys = Object.keys(code.value)
    const ordered = keys.length
      ? keys
      : ['entity', 'mapper', 'controller', 'vue', 'api', 'type', 'menu']
    return ordered.map((key) => ({ key, label: labels[key] || key }))
  })

  // 字段配置
  const configVisible = ref(false)
  const configTable = ref<any>(null)
  const configColumns = ref<any[]>([])
  // 预览
  const previewVisible = ref(false)
  const previewRow = ref<any>(null)
  const code = ref<Record<string, string>>({})
  const activeTab = ref('entity')

  const tableLabel = (tb: any): string =>
    tb.comment
      ? t('pages.system.gen.tableLabelFmt', { name: tb.name, comment: tb.comment })
      : tb.name

  const loadList = async (): Promise<void> => {
    listLoading.value = true
    try {
      genList.value = (await fetchGenList()) || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      listLoading.value = false
    }
  }

  const doRemove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.gen.deleteConfirm', { name: row.tableName }),
      t('pages.system.gen.deleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
      .then(async () => {
        await fetchGenRemove(row.id)
        await loadList()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const onImport = async (): Promise<void> => {
    importing.value = true
    try {
      await fetchGenImport({ ...importForm })
      await loadList()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      importing.value = false
    }
  }

  const closeDialogs = () => {
    configVisible.value = false
    previewVisible.value = false
    ElMessageBox.close()
  }

  const openConfig = async (row: any): Promise<void> => {
    previewVisible.value = false
    try {
      const meta = await fetchGenMeta(row.id)
      configTable.value = meta?.table ?? null
      configColumns.value = meta?.columns ?? []
      configVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const saveConfig = async (): Promise<void> => {
    configSaving.value = true
    try {
      await fetchSaveGenMeta({ table: configTable.value, columns: configColumns.value })
      configVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      configSaving.value = false
    }
  }

  const doSync = async (row: any): Promise<void> => {
    try {
      await fetchGenSync(row.id)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const openPreview = async (row: any): Promise<void> => {
    configVisible.value = false
    previewRow.value = row
    try {
      code.value = (await fetchGenPreviewMeta(row.id)) || {}
      activeTab.value = Object.keys(code.value)[0] || 'entity'
      previewVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const copyActiveCode = async (): Promise<void> => {
    const content = code.value[activeTab.value] || ''
    if (!content) return
    try {
      await navigator.clipboard.writeText(content)
      ElMessage.success(t('common.copySuccess'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const doDownload = async (row: any): Promise<void> => {
    if (!row) return
    try {
      await downloadGenZip(row.id)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const onSourceChange = async (): Promise<void> => {
    importForm.tableName = ''
    try {
      tables.value =
        (await fetchGenTables(sourceId.value === 'primary' ? undefined : sourceId.value)) || []
    } catch {
      tables.value = []
    }
  }

  onMounted(async () => {
    const [ds, opts, enabled, tbs] = await Promise.allSettled([
      fetchGenDatasource(),
      fetchGenDatasourceOptions(),
      fetchEnabledGenScheme(),
      fetchGenTables()
    ])
    if (ds.status === 'fulfilled') datasource.value = ds.value || {}
    if (opts.status === 'fulfilled') sources.value = opts.value || []
    if (enabled.status === 'fulfilled' && enabled.value) {
      scheme.value = enabled.value
      importForm.moduleName = scheme.value.moduleName || importForm.moduleName
      importForm.basePackage = scheme.value.basePackage || importForm.basePackage
      importForm.tablePrefix = scheme.value.tablePrefix || ''
      importForm.author = scheme.value.author || importForm.author
    }
    if (tbs.status === 'fulfilled') tables.value = tbs.value || []
    await loadList()
  })

  onDeactivated(closeDialogs)
</script>

<style scoped>
  .gen-ds {
    flex-shrink: 0;
    margin-bottom: 8px;
  }

  .gen-ds :deep(.el-descriptions__header) {
    margin-bottom: 6px;
  }

  .gen-ds :deep(.el-descriptions__label) {
    white-space: nowrap;
  }

  .gen-ds :deep(.el-descriptions__content) {
    font-family: var(--art-font-mono);
    font-size: 12px;
    word-break: break-all;
  }

  .gen-form {
    display: grid;
    flex-shrink: 0;
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
    gap: 10px 14px;
    align-items: center;
    padding: 12px 14px;
    margin-bottom: 10px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;

    @media (width <= 1024px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (width <= 640px) {
      grid-template-columns: 1fr;
    }
  }

  .gen-field {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }

  .gen-select,
  .gen-input-sm,
  .gen-input-md,
  .gen-input-xs {
    flex: 1;
    width: 100%;
    min-width: 0;
  }

  .gen-import-btn {
    grid-row: 1 / span 2;
    grid-column: 4;
    align-self: stretch;
    min-width: 88px;

    @media (width <= 1024px) {
      grid-row: auto;
      grid-column: 1 / -1;
      justify-self: end;
    }
  }

  .gen-label {
    flex-shrink: 0;
    min-width: 60px;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--art-gray-600);
    text-align: right;
    white-space: nowrap;
  }

  /* 列表自由增长：卡片体改 flex 列布局 + 列表壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .gen-config-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    padding: 10px 14px;
    margin-bottom: 12px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .gen-list-wrap {
    flex: 1;
    min-height: 0;
  }

  .gen-code {
    max-height: 480px;
    padding: 12px;
    margin: 0;
    overflow: auto;
    font-family: var(--art-font-mono);
    font-size: 12px;
    line-height: 1.6;
    white-space: pre;
    background: var(--art-main-bg-color);
    border-radius: 6px;
  }
</style>
