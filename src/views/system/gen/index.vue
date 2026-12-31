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
            <ElOption
              v-for="t in tables"
              :key="t.name || t.tableName"
              :label="tableLabel(t)"
              :value="t.name || t.tableName"
            />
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
          <ArtSvgIcon icon="ri:upload-line" class="btn-icon" />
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
                  @click="openConfig(row as TableTarget)"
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
                  :loading="previewStatus === 'loading' && previewId === row.id"
                  @click="openPreview(row as TableTarget)"
                  ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                    previewStatus === 'error' && previewId === row.id
                      ? $t('pages.system.gen.retryPreview')
                      : $t('pages.system.gen.preview')
                  }}</ElButton
                >
                <ElDropdown trigger="click">
                  <ElButton data-gate-action="query" link type="primary" size="small">
                    {{ $t('common.more') }}
                    <ArtSvgIcon icon="ri:arrow-down-wide-fill" class="ml-0.5 text-xs" />
                  </ElButton>
                  <template #dropdown>
                    <ElDropdownMenu>
                      <ElDropdownItem
                        v-perm="'sys:gen:preview'"
                        @click="doDownload(row as TableTarget)"
                      >
                        {{ $t('pages.system.gen.download') }}
                      </ElDropdownItem>
                      <ElDropdownItem v-perm="'sys:gen:edit'" @click="doSync(row as GenRow)">
                        {{ $t('pages.system.gen.sync') }}
                      </ElDropdownItem>
                      <ElDropdownItem
                        v-perm="'sys:gen:edit'"
                        divided
                        class="!text-danger"
                        @click="doRemove(row as GenRow)"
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
      :model-value="true"
      @update:model-value="closeConfig"
      :title="$t('pages.system.gen.configTitle')"
      width="min(920px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <section v-if="configTable" class="gen-names">
        <strong role="status">{{
          namingErrors.length
            ? t('c5LowcodeGen.gen.invalid', { n: namingErrors.length })
            : t('c5LowcodeGen.gen.valid')
        }}</strong>
        <div class="naming-grid">
          <label v-for="key in namingFields" :key="key">
            {{ t('c5LowcodeGen.fields.' + key) }}
            <ElInput
              :model-value="configTable[namingKey(configTable, key)] ?? ''"
              @update:model-value="updateName(key, $event)"
              :disabled="configSaving"
              :aria-invalid="namingErrors.includes(key)"
            />
            <span v-if="namingErrors.includes(key)" class="naming-error">{{
              t('c5LowcodeGen.validation.' + key)
            }}</span>
          </label>
        </div>
      </section>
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
        <ElButton data-gate-ignore="shell" @click="closeConfig">{{ $t('common.cancel') }}</ElButton>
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
      v-if="preview"
      :model-value="true"
      @update:model-value="resetPreview()"
      :title="$t('pages.system.gen.tablePreview', { name: preview.tableName })"
      width="min(1000px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElInput
        v-model="previewQuery"
        clearable
        type="search"
        :aria-label="t('c5LowcodeGen.gen.search')"
        :placeholder="t('c5LowcodeGen.gen.search')"
      />
      <ElTabs v-model="previewLayer">
        <ElTabPane
          v-for="entry in layerCounts"
          :key="entry.layer"
          :name="entry.layer"
          :label="t('c5LowcodeGen.gen.' + entry.layer) + ' (' + entry.count + ')'"
        />
      </ElTabs>
      <div v-if="visibleFiles.length" class="preview-layout">
        <ElTree
          class="file-tree"
          :data="tree"
          node-key="id"
          :current-node-key="preview.activeTab"
          highlight-current
          default-expand-all
          @node-click="selectFile"
        >
          <template #default="{ data }"
            ><span :title="data.key || data.label">{{ data.label }}</span></template
          >
        </ElTree>
        <div class="gen-code" :key="preview.activeTab" tabindex="0" :aria-label="preview.activeTab">
          <pre><span v-for="(line, index) in lines" :key="index" class="code-line"><span aria-hidden="true" class="line-number">{{ index + 1 }}</span><code>{{ line }}</code></span></pre>
        </div>
      </div>
      <ArtEmptyState
        v-else
        scene="empty-search"
        size="compact"
        :description="t('c5LowcodeGen.gen.empty')"
      />
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="resetPreview()">{{
          $t('pages.system.gen.close')
        }}</ElButton>
        <ElButton
          data-gate-action="query"
          :disabled="!preview.code[preview.activeTab]"
          @click="copyActiveCode"
          ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
            copied ? t('common.copied') : t('common.copy')
          }}</ElButton
        >
        <ElButton data-gate-action="export" type="success" @click="doDownload(preview)"
          ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
            $t('pages.system.gen.downloadZip')
          }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { ref, reactive, computed, watch, onMounted, onDeactivated, onBeforeUnmount } from 'vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'
  import { cloneFormValue } from '@/utils/form/deepClone'
  import { useWindowSize } from '@vueuse/core'
  import { copyText } from '@/utils/clipboard'
  import {
    codeLines,
    fileLayer,
    fileTree,
    filterFiles,
    layers,
    namingFields,
    namingKey,
    setNamingValue,
    validateNaming,
    type Layer,
    type Naming,
    type NamingField,
    type FileNode
  } from './codePreviewHelper'
  import {
    type GenMeta,
    type GenScheme,
    type GenDatasource,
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
  type GenRow = Awaited<ReturnType<typeof fetchGenList>>[number]
  type TableOption = Awaited<ReturnType<typeof fetchGenTables>>[number]
  type Config = GenMeta['table'] & Naming
  const updateName = (key: NamingField, value: string) => {
    if (configTable.value) setNamingValue(configTable.value, key, value)
  }
  const namingErrors = computed(() => validateNaming(configTable.value ?? {}))
  const validNames = (data: Naming) => {
    const errors = validateNaming(data)
    if (!errors.length) return true
    ElMessage.warning(errors.map((key) => t('c5LowcodeGen.validation.' + key)).join(' '))
    return false
  }
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  const datasource = ref<GenDatasource>({})
  const sources = ref<Array<{ id: string; dsName: string }>>([])
  const sourceId = ref('primary')
  const scheme = ref<GenScheme | null>(null)
  const selectedSource = computed(
    () => sources.value.find((item) => String(item.id) === sourceId.value) || null
  )
  const tables = ref<TableOption[]>([])
  const genList = ref<GenRow[]>([])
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
    return Object.keys(preview.value?.code ?? {}).map((key) => ({
      key,
      label: Object.hasOwn(labels, key) ? labels[key] : key,
      layer: fileLayer(key)
    }))
  })

  // 字段配置
  const configVisible = ref(false)
  const configTable = ref<Config | null>(null)
  const configColumns = ref<GenMeta['columns']>([])
  interface TableTarget extends Naming {
    id: string | number
    tableName: string
  }
  let configSeq = 0
  let configId: TableTarget['id'] | null = null
  interface CodePreview extends TableTarget {
    code: Record<string, string>
    activeTab: string
  }
  const previewSession = useAsyncSession<CodePreview, TableTarget['id']>()
  const {
    data: preview,
    targetKey: previewId,
    status: previewStatus,
    reset: resetPreview
  } = previewSession

  const previewQuery = ref('')
  const previewLayer = ref<Layer>('all')
  const copied = ref(false)
  let copyTimer: ReturnType<typeof setTimeout> | undefined
  let copyVersion = 0
  const clearCopy = () => {
    copyVersion++
    clearTimeout(copyTimer)
    copyTimer = undefined
    copied.value = false
  }
  const layerCounts = computed(() =>
    layers.map((layer) => ({
      layer,
      count: filterFiles(codeTabs.value, previewQuery.value, layer).length
    }))
  )
  const visibleFiles = computed(() =>
    filterFiles(codeTabs.value, previewQuery.value, previewLayer.value)
  )
  const tree = computed(() => fileTree(visibleFiles.value))
  const lines = computed(() => codeLines(preview.value?.code[preview.value.activeTab] ?? ''))
  const selectFile = (file: FileNode) => {
    if (preview.value && file.key) preview.value.activeTab = file.key
  }
  watch(
    preview,
    () => {
      previewQuery.value = ''
      previewLayer.value = 'all'
      clearCopy()
    },
    { flush: 'sync' }
  )
  watch(visibleFiles, (files) => {
    if (preview.value) preview.value.activeTab = files[0]?.key ?? ''
  })
  watch(() => preview.value?.activeTab, clearCopy, { flush: 'sync' })
  onBeforeUnmount(clearCopy)
  const previewNames = ref<Naming>({})

  const tableLabel = (tb: TableOption): string =>
    tb.comment
      ? t('pages.system.gen.tableLabelFmt', { name: tb.name || tb.tableName, comment: tb.comment })
      : tb.name || tb.tableName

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

  const doRemove = (row: GenRow): void => {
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
        if (previewId.value === row.id) resetPreview()
        await fetchGenRemove(row.id)
        await loadList()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const onImport = async (): Promise<void> => {
    if (!validNames(importForm)) return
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

  const closeConfig = () => {
    configSeq++
    configId = null
    configVisible.value = false
    configSaving.value = false
  }

  const closeDialogs = () => {
    closeConfig()
    resetPreview()
    ElMessageBox.close()
  }

  const openConfig = async ({ id }: Pick<TableTarget, 'id'>): Promise<void> => {
    closeConfig()
    resetPreview()
    const seq = configSeq
    try {
      const meta = await fetchGenMeta(id)
      if (seq !== configSeq || !meta?.table) return
      configId = id
      configTable.value = meta.table
      configColumns.value = meta.columns ?? []
      configVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const saveConfig = async (): Promise<void> => {
    if (!configVisible.value || configSaving.value || configId === null) return
    if (!configTable.value || !validNames(configTable.value)) return
    const seq = configSeq
    const id = configId
    const isCurrent = () => seq === configSeq && configId === id && configVisible.value
    configSaving.value = true
    try {
      const payload = cloneFormValue({ table: configTable.value, columns: configColumns.value })
      for (const key of ['packageName', 'className'] as const) {
        const value = payload.table[namingKey(payload.table, key)]
        if (value != null) setNamingValue(payload.table, key, value)
      }
      await fetchSaveGenMeta(payload)
      if (isCurrent()) closeConfig()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (isCurrent()) configSaving.value = false
    }
  }

  const doSync = async (row: GenRow): Promise<void> => {
    try {
      if (previewId.value === row.id) resetPreview()
      await fetchGenSync(row.id)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const openPreview = async (row: TableTarget): Promise<void> => {
    const { id, tableName } = row
    if (previewStatus.value === 'loading' && previewId.value === id) return
    closeConfig()
    previewNames.value = { ...row }
    await previewSession.run(id, async () => {
      const code = await fetchGenPreviewMeta(id)
      const [activeTab] = Object.keys(code ?? {})
      if (
        typeof code !== 'object' ||
        !activeTab ||
        Array.isArray(code) ||
        !Object.values(code).every((text) => typeof text === 'string')
      ) {
        throw new TypeError(t('pages.system.gen.retryPreview'))
      }
      return { id, tableName, code, activeTab }
    })
  }

  const copyActiveCode = async (): Promise<void> => {
    const current = preview.value
    const content = current?.code[current.activeTab]
    if (!content) return
    clearCopy()
    const version = copyVersion
    try {
      const ok = await copyText(content)
      if (version !== copyVersion) return
      if (!ok) {
        ElMessage.warning(t('common.copyFailed'))
        return
      }
      copied.value = true
      copyTimer = setTimeout(clearCopy, 2000)
      ElMessage.success(t('common.copied'))
    } catch {
      if (version === copyVersion) ElMessage.warning(t('common.copyFailed'))
    }
  }

  const doDownload = async (row: TableTarget): Promise<void> => {
    if (!row || !validNames(row === preview.value ? { ...previewNames.value, ...row } : row)) return
    try {
      await downloadGenZip(row.id)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const onSourceChange = async (): Promise<void> => {
    closeConfig()
    resetPreview()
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
  onBeforeUnmount(closeConfig)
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

  .gen-names {
    padding: 12px;
    margin-bottom: 12px;
    background: var(--el-fill-color-light);
    border-radius: 8px;
  }

  .naming-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
    gap: 12px;
    margin-top: 8px;
  }

  .naming-error {
    display: block;
    font-size: 12px;
    color: var(--el-color-danger);
  }

  .preview-layout {
    display: grid;
    grid-template-columns: minmax(160px, 24%) minmax(0, 1fr);
    overflow: hidden;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  .file-tree,
  .gen-code {
    max-height: min(52vh, 480px);
    overflow: auto;
  }

  .file-tree {
    padding: 8px;
  }

  .gen-code {
    padding: 12px 0;
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-light);
  }

  .gen-code pre {
    width: max-content;
    min-width: 100%;
    margin: 0;
    font: 13px/1.7 monospace;
    white-space: pre;
  }

  .code-line {
    display: block;
    padding-right: 12px;
  }

  .code-line:hover {
    background: var(--el-fill-color);
  }

  .line-number {
    position: sticky;
    left: 0;
    display: inline-block;
    width: 5em;
    padding-right: 12px;
    margin-right: 12px;
    color: var(--el-text-color-regular);
    text-align: right;
    user-select: none;
    background: var(--el-fill-color-light);
    border-right: 1px solid var(--el-border-color);
  }

  @media (width <= 768px) {
    .preview-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .file-tree {
      max-height: 16vh;
    }

    .gen-code {
      max-height: 36vh;
    }
  }
</style>
