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
              v-if="!listLoading && loadError"
              error
              size="compact"
              :description="t('common.session.loadFailed')"
            >
              <template #actions>
                <ElButton data-gate-action="query" size="small" @click="loadList">
                  {{ t('common.session.retry') }}
                </ElButton>
              </template>
            </ArtEmptyState>
            <ArtEmptyState
              v-else-if="!listLoading"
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
      :before-close="beforeConfigClose"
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
        <ElButton data-gate-ignore="shell" @click="cancelConfig">{{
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
  import { ref, computed, onMounted, onDeactivated, onBeforeUnmount } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { namingFields, namingKey } from './codePreviewHelper'
  import { useGenConfig } from './useGenConfig'
  import { useGenPreview, type TableTarget } from './useGenPreview'
  import { useGenSources } from './useGenSources'
  import {
    fetchGenImport,
    fetchGenList,
    fetchGenRemove,
    fetchGenSync,
    downloadGenZip
  } from '@/api/system-manage'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { ElMessageBox } from 'element-plus'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Gen' })

  const { t } = useI18n()
  type GenRow = Awaited<ReturnType<typeof fetchGenList>>[number]
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  const genList = ref<GenRow[]>([])
  const importing = ref(false)
  const listLoading = ref(true)
  const loadError = ref(false)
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

  const {
    datasource,
    sources,
    sourceId,
    scheme,
    selectedSource,
    tables,
    importForm,
    tableLabel,
    loadSourceTables
  } = useGenSources()
  const {
    configSaving,
    configVisible,
    configTable,
    configColumns,
    namingErrors,
    updateName,
    validNames,
    beforeConfigClose,
    closeConfig,
    openConfig: loadConfig,
    saveConfig
  } = useGenConfig()
  const {
    preview,
    previewId,
    previewStatus,
    resetPreview,
    previewQuery,
    previewLayer,
    copied,
    layerCounts,
    visibleFiles,
    tree,
    lines,
    selectFile,
    previewNames,
    openPreview,
    copyActiveCode
  } = useGenPreview(closeConfig)

  const openConfig = (row: Pick<TableTarget, 'id'>) => {
    resetPreview()
    return loadConfig(row)
  }
  const cancelConfig = () => beforeConfigClose(closeConfig)
  const onSourceChange = () => {
    closeConfig()
    resetPreview()
    return loadSourceTables()
  }

  let disposed = false
  let listSeq = 0
  const loadList = async (): Promise<void> => {
    if (disposed) return
    const seq = ++listSeq
    listLoading.value = true
    loadError.value = false
    try {
      const rows = await fetchGenList()
      if (!Array.isArray(rows)) throw new TypeError()
      if (seq === listSeq) genList.value = rows
    } catch {
      if (seq !== listSeq) return
      loadError.value = true
      genList.value = []
    } finally {
      if (seq === listSeq) listLoading.value = false
    }
  }

  let actionSeq = 0
  const doRemove = (row: GenRow): void => {
    const seq = ++actionSeq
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
        if (seq !== actionSeq) return
        if (previewId.value === row.id) resetPreview()
        await fetchGenRemove(row.id)
        await loadList()
      })
      .catch(() => {
        /* cancel */
      })
  }

  const onImport = async (): Promise<void> => {
    if (importing.value || !validNames(importForm)) return
    importing.value = true
    try {
      await fetchGenImport({ ...importForm })
      await loadList()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (!disposed) importing.value = false
    }
  }

  const closeDialogs = () => {
    actionSeq++
    closeConfig()
    resetPreview()
    ElMessageBox.close()
  }

  const doSync = async (row: GenRow): Promise<void> => {
    try {
      if (previewId.value === row.id) resetPreview()
      await fetchGenSync(row.id)
    } catch {
      /* http 拦截器已弹错 */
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

  onMounted(loadList)
  onDeactivated(closeDialogs)
  onBeforeUnmount(() => {
    disposed = true
    actionSeq++
    listSeq++
    closeConfig()
  })
</script>

<style scoped src="./gen.css"></style>
