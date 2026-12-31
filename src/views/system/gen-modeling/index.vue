<!-- 动态建表 / 规则建模：元数据 → 物理表 DDL，按格式描述 → 人工确认 → 建表 -->
<template>
  <div class="art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="activeTab">
        <ElTabPane :label="$t('pages.system.genModeling.tabModeling')" name="ai">
          <div class="modeling-pane">
            <div class="modeling-composer">
              <ElInput
                v-model="nl"
                type="textarea"
                :rows="3"
                :placeholder="$t('pages.system.genModeling.nlPlaceholder')"
              />
              <div class="modeling-actions">
                <ElButton
                  data-gate-action="edit"
                  type="primary"
                  :loading="drafting"
                  @click="genDraft"
                  ><ArtSvgIcon icon="ri:magic-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.genDraft')
                  }}</ElButton
                >
                <ElButton data-gate-action="edit" @click="startBlank"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.startBlank')
                  }}</ElButton
                >
                <span class="modeling-tip">{{ $t('pages.system.genModeling.ruleTip') }}</span>
              </div>
            </div>

            <div v-if="candidate" class="candidate-box">
              <div class="candidate-head">
                <span class="candidate-badge">
                  <ArtSvgIcon icon="ri:table-line" />
                </span>
                <ElForm
                  ref="candidateFormRef"
                  :model="candidate.table"
                  :rules="candidateRules"
                  inline
                  class="candidate-form"
                >
                  <ElFormItem :label="$t('pages.system.genModeling.tableName')" prop="tableName">
                    <ElInput v-model="candidate.table.tableName" style="width: 200px" />
                  </ElFormItem>
                  <ElFormItem
                    :label="$t('pages.system.genModeling.tableComment')"
                    prop="tableComment"
                  >
                    <ElInput v-model="candidate.table.tableComment" style="width: 220px" />
                  </ElFormItem>
                </ElForm>
              </div>
              <ElTable :data="candidate.columns" size="small" border>
                <ElTableColumn
                  type="index"
                  :label="$t('table.column.index')"
                  width="64"
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colColumnName')"
                  min-width="150"
                  :fixed="fixedLeft"
                >
                  <template #default="{ row }">
                    <ElInput v-model="row.columnName" size="small" />
                  </template>
                </ElTableColumn>
                <ElTableColumn :label="$t('pages.system.genModeling.colComment')" min-width="150">
                  <template #default="{ row }">
                    <ElInput v-model="row.columnComment" size="small" />
                  </template>
                </ElTableColumn>
                <ElTableColumn :label="$t('pages.system.genModeling.colType')" width="140">
                  <template #default="{ row }">
                    <ElSelect v-model="row.javaType" size="small">
                      <ElOption v-for="t in javaTypes" :key="t" :label="t" :value="t" />
                    </ElSelect>
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colList')"
                  width="72"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isList" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colRequired')"
                  width="84"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isRequired" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colQuery')"
                  width="76"
                  align="center"
                >
                  <template #default="{ row }">
                    <ElCheckbox v-model="row.isQuery" :true-value="1" :false-value="0" />
                  </template>
                </ElTableColumn>
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colOperation')"
                  width="96"
                  :fixed="fixedRight"
                >
                  <template #default="{ $index }">
                    <ElButton
                      data-gate-action="delete"
                      link
                      type="danger"
                      size="small"
                      @click="candidate.columns.splice($index, 1)"
                      ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                        $t('pages.system.genModeling.removeShort')
                      }}</ElButton
                    >
                  </template>
                </ElTableColumn>
              </ElTable>
              <div class="candidate-footer">
                <ElButton data-gate-action="edit" @click="addCol"
                  ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.addColumn')
                  }}</ElButton
                >
                <div class="candidate-footer-right">
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:gen:ddl'"
                    :loading="confirming"
                    @click="confirmBuild(false)"
                    ><ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.saveOnly')
                    }}</ElButton
                  >
                  <ElButton
                    data-gate-action="edit"
                    v-perm="'sys:gen:ddl'"
                    type="success"
                    :loading="confirming"
                    @click="confirmBuild(true)"
                    ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.confirmBuild')
                    }}</ElButton
                  >
                </div>
              </div>
            </div>

            <div v-else class="modeling-empty-stage">
              <ArtEmptyState
                scene="empty-data"
                :title="$t('pages.system.genModeling.tabModeling')"
                :description="$t('pages.system.genModeling.emptyManage')"
              >
                <template #actions>
                  <ElButton data-gate-action="edit" type="primary" plain @click="startBlank"
                    ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                      $t('pages.system.genModeling.startBlank')
                    }}</ElButton
                  >
                </template>
              </ArtEmptyState>
            </div>
          </div>
        </ElTabPane>

        <ElTabPane :label="$t('pages.system.genModeling.tabManage')" name="manage">
          <div class="manage-pane">
            <div class="art-page-toolbar">
              <div class="art-page-toolbar__left">
                <ElButton data-gate-action="query" :loading="loading" @click="loadTables"
                  ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                    $t('pages.system.genModeling.refresh')
                  }}</ElButton
                >
              </div>
            </div>
            <div class="manage-table-wrap">
              <ElTable :data="tables" height="100%" v-loading="loading">
                <template #empty>
                  <ArtEmptyState
                    scene="empty-data"
                    size="compact"
                    :description="$t('pages.system.genModeling.emptyManage')"
                  />
                </template>
                <ElTableColumn
                  type="index"
                  :label="$t('table.column.index')"
                  width="64"
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  prop="tableName"
                  :label="$t('pages.system.genModeling.tableName')"
                  min-width="180"
                  class-name="font-mono-code"
                  show-overflow-tooltip
                  :fixed="fixedLeft"
                />
                <ElTableColumn
                  prop="functionName"
                  :label="$t('pages.system.genModeling.colFunction')"
                  min-width="140"
                  show-overflow-tooltip
                />
                <ElTableColumn
                  :label="$t('pages.system.genModeling.colOperation')"
                  width="268"
                  :fixed="fixedRight"
                >
                  <template #default="{ row }">
                    <div class="op-actions">
                      <ElButton
                        data-gate-action="edit"
                        link
                        type="primary"
                        size="small"
                        @click="openColumns(row)"
                        ><ArtSvgIcon icon="ri:settings-3-line" class="btn-icon" />{{
                          $t('pages.system.genModeling.columnsConfig')
                        }}</ElButton
                      >
                      <ElButton
                        data-gate-action="query"
                        v-perm="'sys:gen:preview'"
                        link
                        type="primary"
                        size="small"
                        @click="preview(row)"
                        ><ArtSvgIcon icon="ri:eye-line" class="btn-icon" />{{
                          $t('pages.system.genModeling.previewDdl')
                        }}</ElButton
                      >
                      <ArtButtonMore
                        :list="manageMoreActions"
                        :text="$t('common.more')"
                        @click="(item) => handleManageMore(item, row)"
                      />
                    </div>
                  </template>
                </ElTableColumn>
              </ElTable>
            </div>
          </div>
        </ElTabPane>
      </ElTabs>

      <ElDialog
        v-if="ddlVisible"
        v-model="ddlVisible"
        :title="$t('pages.system.genModeling.ddlPreviewTitle')"
        width="min(680px, 94vw)"
        align-center
        destroy-on-close
        @closed="ddlVisible = false"
        :close-on-click-modal="false"
      >
        <div class="ddl-code-block">
          <pre class="art-code-pre ddl-pre" :class="{ 'has-copy': !!ddlText }">{{ ddlText }}</pre>
          <ElButton
            v-if="ddlText"
            data-gate-action="query"
            link
            type="primary"
            size="small"
            class="ddl-copy-btn"
            @click="copyDdl"
            ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
              $t('common.copy')
            }}</ElButton
          >
        </div>
      </ElDialog>

      <ElDialog
        v-if="colVisible"
        v-model="colVisible"
        :before-close="beforeClose"
        :title="
          $t('pages.system.genModeling.columnsConfigTitle', {
            name: editing?.table?.tableName || ''
          })
        "
        width="min(760px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <div class="modeling-tip">{{ $t('pages.system.genModeling.columnsTip') }}</div>
        <ElTable
          :data="editing?.columns || []"
          size="small"
          max-height="420"
          style="margin-top: 10px"
        >
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            :label="$t('pages.system.genModeling.colColumnName')"
            min-width="160"
            :fixed="fixedLeft"
          >
            <template #default="{ row }">
              <ElInput v-model="row.columnName" size="small" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colComment')" min-width="150">
            <template #default="{ row }">
              <ElInput v-model="row.columnComment" size="small" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colType')" width="150">
            <template #default="{ row }">
              <ElSelect v-model="row.javaType" size="small">
                <ElOption v-for="t in javaTypes" :key="t" :label="t" :value="t" />
              </ElSelect>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colList')" width="72" align="center">
            <template #default="{ row }">
              <ElCheckbox v-model="row.isList" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.genModeling.colRequired')"
            width="84"
            align="center"
          >
            <template #default="{ row }">
              <ElCheckbox v-model="row.isRequired" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.genModeling.colQuery')" width="76" align="center">
            <template #default="{ row }">
              <ElCheckbox v-model="row.isQuery" :true-value="1" :false-value="0" />
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.genModeling.colOperation')"
            width="96"
            :fixed="fixedRight"
          >
            <template #default="{ $index }">
              <ElButton
                data-gate-action="delete"
                link
                type="danger"
                size="small"
                @click="editing.columns.splice($index, 1)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.genModeling.removeShort')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="handleCancel">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton data-gate-action="edit" @click="addEditCol"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.genModeling.addColumn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:gen:edit'"
            type="primary"
            :loading="colSaving"
            @click="saveColumns(false)"
            ><ArtSvgIcon icon="ri:save-line" class="btn-icon" />{{
              $t('pages.system.genModeling.saveConfig')
            }}</ElButton
          >
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:gen:ddl'"
            type="warning"
            :loading="colSaving"
            @click="saveColumns(true)"
            ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
              $t('pages.system.genModeling.saveAndSync')
            }}</ElButton
          >
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { computed, onDeactivated, onMounted, ref } from 'vue'
  import { useClipboard, useWindowSize } from '@vueuse/core'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchGenList,
    fetchGenMeta,
    fetchSaveGenMeta,
    fetchDdlPreview,
    fetchDdlCreate,
    fetchDdlSync,
    fetchAiDraft,
    fetchAiConfirm
  } from '@/api/system-manage'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'GenModeling' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))

  const manageMoreActions = computed<ButtonMoreItem[]>(() => {
    if (!hasPerm('sys:gen:ddl')) return []
    return [
      {
        key: 'createTable',
        label: t('pages.system.genModeling.createTable'),
        icon: 'ri:table-line'
      },
      {
        key: 'syncIncremental',
        label: t('pages.system.genModeling.syncIncremental'),
        icon: 'ri:refresh-line',
        color: 'var(--el-color-warning)'
      },
      {
        key: 'syncForce',
        label: t('pages.system.genModeling.syncForce'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  })

  const handleManageMore = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'createTable') {
      void doCreate(row)
    } else if (item.key === 'syncIncremental') {
      void doSync(row, false)
    } else if (item.key === 'syncForce') {
      void doSync(row, true)
    }
  }

  const javaTypes = [
    'String',
    'Integer',
    'Long',
    'BigDecimal',
    'Double',
    'LocalDateTime',
    'LocalDate'
  ]
  const activeTab = ref('ai')
  const nl = ref('')
  const drafting = ref(false)
  const confirming = ref(false)
  const candidate = ref<any>(null)
  const tables = ref<any[]>([])
  const loading = ref(false)
  const ddlVisible = ref(false)
  const ddlText = ref('')
  const colVisible = ref(false)
  const colSaving = ref(false)
  const editing = ref<any>(null)
  const { markClean, beforeClose } = useFormDirtyGuard(editing, {
    enabled: colVisible,
    watchRouteLeave: true
  })

  const handleCancel = () =>
    beforeClose(() => {
      colVisible.value = false
    })
  const draftGuard = useFormDirtyGuard(() => ({ prompt: nl.value, candidate: candidate.value }), {
    watchRouteLeave: true
  })
  const candidateFormRef = ref<FormInstance>()
  const candidateRules = computed<FormRules>(() => ({
    tableName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.genModeling.tableRequired'),
        trigger: 'blur'
      }
    ],
    tableComment: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.genModeling.tableComment'),
        trigger: 'blur'
      }
    ]
  }))

  const genDraft = async (): Promise<void> => {
    if (drafting.value || confirming.value) return
    if (candidate.value && !(await draftGuard.confirmDiscard())) return
    drafting.value = true
    try {
      candidate.value = await fetchAiDraft(nl.value)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      drafting.value = false
    }
  }

  const startBlank = async (): Promise<void> => {
    if (drafting.value || confirming.value) return
    if (candidate.value && !(await draftGuard.confirmDiscard())) return
    candidate.value = {
      table: { tableName: '', tableComment: '' },
      columns: [
        {
          columnName: 'id',
          columnComment: 'ID',
          javaType: 'Long',
          htmlType: 'input',
          isPk: 1,
          isRequired: 1,
          isInsert: 0,
          isEdit: 0,
          isList: 0,
          isQuery: 0,
          queryType: 'EQ'
        }
      ]
    }
  }

  const addCol = (): void => {
    candidate.value.columns.push({
      columnName: '',
      columnComment: '',
      javaType: 'String',
      htmlType: 'input',
      isPk: 0,
      isInsert: 1,
      isEdit: 1,
      isList: 1,
      isQuery: 0,
      queryType: 'LIKE'
    })
  }

  const confirmBuild = async (build: boolean): Promise<void> => {
    if (drafting.value || confirming.value) return
    if (candidateFormRef.value) {
      const ok = await candidateFormRef.value.validate().catch(() => false)
      if (!ok) {
        ElMessage.warning(t('pages.system.genModeling.tableRequired'))
        return
      }
    }
    const tableName = candidate.value?.table?.tableName?.trim() || ''
    if (!tableName) {
      ElMessage.warning(t('pages.system.genModeling.tableRequired'))
      return
    }
    const named = (candidate.value.columns || []).filter(
      (col: any) => col.columnName && String(col.columnName).trim() && col.columnName !== 'id'
    )
    if (!named.length) {
      ElMessage.warning(t('pages.system.genModeling.columnRequired'))
      return
    }
    confirming.value = true
    try {
      await fetchAiConfirm({
        table: candidate.value.table,
        columns: candidate.value.columns,
        build
      })
      ElMessage.success(
        build
          ? t('pages.system.genModeling.confirmBuilt')
          : t('pages.system.genModeling.saveOnlySuccess')
      )
      candidate.value = null
      nl.value = ''
      draftGuard.markClean()
      activeTab.value = 'manage'
      loadTables()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      confirming.value = false
    }
  }

  const loadTables = async (): Promise<void> => {
    loading.value = true
    try {
      tables.value = (await fetchGenList()) || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const closeDialogs = (): void => {
    ddlVisible.value = false
    colVisible.value = false
    ElMessageBox.close()
  }

  const copyDdl = async (): Promise<void> => {
    if (!ddlText.value) return
    try {
      await copy(ddlText.value)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const preview = async (row: any): Promise<void> => {
    colVisible.value = false
    try {
      const stmts = (await fetchDdlPreview(row.id, false)) || []
      ddlText.value = stmts.length
        ? stmts.join(';\n\n') + ';'
        : t('pages.system.genModeling.noChanges')
      ddlVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const doCreate = async (row: any): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        t('pages.system.genModeling.createConfirm', { name: row.tableName }),
        t('pages.system.genModeling.createTable'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchDdlCreate(row.id)
      ElMessage.success(t('pages.system.genModeling.createSuccess'))
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const doSync = async (row: any, force: boolean): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        force
          ? t('pages.system.genModeling.forceConfirm', { name: row.tableName })
          : t('pages.system.genModeling.incrementalConfirm', { name: row.tableName }),
        force
          ? t('pages.system.genModeling.syncForce')
          : t('pages.system.genModeling.syncIncremental'),
        { type: force ? 'error' : 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchDdlSync(row.id, force, true)
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // 打开字段配置：拉元数据并快照原列名，用于改名追踪
  const openColumns = async (row: any): Promise<void> => {
    ddlVisible.value = false
    try {
      const meta: any = await fetchGenMeta(row.id)
      ;(meta.columns || []).forEach((c: any) => (c._origName = c.columnName))
      editing.value = meta
      markClean()
      colVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  const addEditCol = (): void => {
    editing.value.columns.push({
      columnName: '',
      columnComment: '',
      javaType: 'String',
      htmlType: 'input',
      isPk: 0,
      isInsert: 1,
      isEdit: 1,
      isList: 1,
      isQuery: 0,
      queryType: 'LIKE'
    })
  }

  const saveColumns = async (sync: boolean): Promise<void> => {
    if (colSaving.value) return
    colSaving.value = true
    try {
      const table = editing.value.table
      const columns = editing.value.columns.map((c: any) => {
        const { _origName, ...rest } = c
        // 已有列改了名 → 记录旧名，同步时走 RENAME
        if (rest.id && _origName && _origName !== rest.columnName) {
          rest.columnNameOld = _origName
        }
        return rest
      })
      await fetchSaveGenMeta({ table, columns })
      markClean()
      if (sync) {
        await fetchDdlSync(table.id, false)
        ElMessage.success(t('pages.system.genModeling.saveAndSyncSuccess'))
      } else {
        ElMessage.success(t('pages.system.genModeling.configSaved'))
      }
      colVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      colSaving.value = false
    }
  }

  onMounted(loadTables)
  onDeactivated(closeDialogs)
</script>

<style scoped>
  .modeling-pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 100%;
  }

  .modeling-composer {
    flex-shrink: 0;
    padding: 14px 16px;
    background: color-mix(in srgb, var(--el-fill-color-light) 55%, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 10px;
  }

  .modeling-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 12px;
  }

  .modeling-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .modeling-tip {
    font-size: 12px;
    line-height: 1.5;
    color: var(--art-gray-500);
  }

  @media (width <= 768px) {
    .modeling-actions .modeling-tip {
      flex-basis: 100%;
    }
  }

  .modeling-empty-stage {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 280px;
    padding: 24px;
    margin-top: 16px;
    background: color-mix(in srgb, var(--el-fill-color-light) 35%, transparent);
    border: 1px dashed var(--default-border);
    border-radius: 10px;
  }

  .candidate-box {
    padding: 16px;
    margin-top: 16px;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 10px;
  }

  .candidate-head {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding-bottom: 12px;
    margin-bottom: 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .candidate-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    font-size: 18px;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 20%, transparent);
    border-radius: 8px;
  }

  .candidate-form {
    flex: 1;
    min-width: 0;
  }

  .candidate-form :deep(.el-form-item) {
    margin-bottom: 0;
  }

  .candidate-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding-top: 14px;
    margin-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .candidate-footer-right {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .candidate-footer :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .manage-pane {
    display: flex;
    flex: 1;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .manage-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .op-actions {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .ddl-code-block {
    position: relative;
    width: 100%;
  }

  .ddl-pre {
    max-height: 440px;
  }

  .ddl-pre.has-copy {
    padding-right: 72px;
  }

  .ddl-copy-btn {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 3px 8px;
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--el-bg-color-overlay, var(--default-box-color));
    border: 1px solid var(--default-border);
    border-radius: 5px;
  }

  /* 页签内容自由增长（候选表/管理表行数不定）：卡片体与 tabs 改 flex 列布局，
     el-tabs__content 内部滚动，防矮视口下被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .art-table-card :deep(.el-tabs) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  .art-table-card :deep(.el-tabs__content) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
  }

  .art-table-card :deep(.el-tab-pane) {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 100%;
  }
</style>
