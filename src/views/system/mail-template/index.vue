<!-- 邮件模板管理页面（对接后端 /system/mail-template） -->
<template>
  <div class="mail-template-page art-full-height">
    <ElCard class="art-table-card">
      <!-- 列布局容器：工具栏/分页器固定，表格区 flex:1 + height:100% 内部滚动，
           防卡片体 overflow:hidden 裁掉分页器（同全局 .art-table-card 契约） -->
      <div class="mail-template-body">
        <div class="mt-toolbar">
          <div class="mt-filters">
            <ElInput
              v-model="keyword"
              clearable
              class="mt-search"
              :placeholder="$t('pages.system.mailTemplate.searchPlaceholder')"
              @keyup.enter="search"
              @clear="resetSearch"
            />
            <ElButton data-gate-action="query" type="primary" plain @click="search"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.system.mailTemplate.search')
              }}</ElButton
            >
            <ElButton data-gate-action="query" @click="resetSearch">{{
              $t('pages.system.mailTemplate.reset')
            }}</ElButton>
          </div>
          <div class="mt-actions">
            <ElButton
              data-gate-action="create"
              v-perm="'sys:mail-template:save'"
              type="primary"
              @click="showDialog('add')"
              v-ripple
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('pages.system.mailTemplate.addBtn')
              }}</ElButton
            >
            <ElButton
              data-gate-action="delete"
              v-perm="'sys:mail-template:remove'"
              type="danger"
              :disabled="!selectedRows.length"
              plain
              @click="deleteSelected"
              ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                $t('pages.system.mailTemplate.deleteSelected')
              }}</ElButton
            >
          </div>
        </div>

        <div class="mt-table-wrap">
          <ElTable
            v-loading="loading"
            :data="tableData"
            height="100%"
            :empty-text="emptyText"
            @selection-change="onSelectionChange"
          >
            <ElTableColumn
              type="selection"
              width="48"
              :fixed="narrow ? false : 'left'"
              :selectable="canSelect"
            />
            <ElTableColumn
              type="index"
              :label="$t('pages.system.mailTemplate.colIndex')"
              width="64"
              :fixed="narrow ? false : 'left'"
            />
            <ElTableColumn
              prop="code"
              :label="$t('pages.system.mailTemplate.colCode')"
              min-width="148"
              :fixed="narrow ? false : 'left'"
              class-name="font-mono-code"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="name"
              :label="$t('pages.system.mailTemplate.colName')"
              min-width="160"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="subject"
              :label="$t('pages.system.mailTemplate.colSubject')"
              min-width="180"
              show-overflow-tooltip
            />
            <ElTableColumn
              prop="status"
              :label="$t('pages.system.mailTemplate.colStatus')"
              width="92"
            >
              <template #default="{ row }">
                <ElTag :type="row.status === 1 ? 'success' : 'info'">
                  {{
                    row.status === 1
                      ? $t('pages.system.mailTemplate.statusEnabled')
                      : $t('pages.system.mailTemplate.statusDisabled')
                  }}
                </ElTag>
              </template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('pages.system.mailTemplate.colOperation')"
              width="244"
              :fixed="narrow ? false : 'right'"
            >
              <template #default="{ row }">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:mail-template:save'"
                  link
                  type="primary"
                  @click="showDialog('edit', row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.editBtn')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:mail-template:send'"
                  link
                  type="success"
                  @click="sendTest(row)"
                  ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.sendTestBtn')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-if="canSelect(row)"
                  v-perm="'sys:mail-template:remove'"
                  link
                  type="danger"
                  @click="deleteRow(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.mailTemplate.deleteBtn')
                  }}</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <div class="mt-pager">
          <ElPagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50, 100]"
            :total="total"
            :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
            background
            @current-change="loadData"
            @size-change="handleSizeChange"
          />
        </div>
      </div>

      <MailTemplateDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :template-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, onMounted } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchMailTemplatePage,
    fetchSaveMailTemplate,
    fetchRemoveMailTemplate,
    fetchSendTestMail
  } from '@/api/system-manage'
  import MailTemplateDialog from './modules/mail-template-dialog.vue'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'MailTemplate' })

  const { t } = useI18n()
  const { width: winWidth } = useWindowSize()
  const narrow = computed(() => winWidth.value <= 768)

  const BUILTIN = new Set(['login_2fa', 'forget_password'])
  const tableData = ref<any[]>([])
  const loading = ref(false)
  const keyword = ref('')
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const emptyText = computed(() =>
    filtering.value
      ? t('pages.system.mailTemplate.emptySearch')
      : t('pages.system.mailTemplate.emptyList')
  )
  const canSelect = (row: { code?: string }): boolean => !BUILTIN.has(row.code || '')
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<Record<string, any>>({})

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const res = await fetchMailTemplatePage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: filtering.value ? keyword.value.trim() : undefined
      })
      tableData.value = res?.records || []
      total.value = res?.totalRow ?? 0
    } finally {
      loading.value = false
    }
  }

  onMounted(loadData)

  const search = (): void => {
    filtering.value = !!keyword.value.trim()
    pageNum.value = 1
    loadData()
  }

  const resetSearch = (): void => {
    keyword.value = ''
    filtering.value = false
    pageNum.value = 1
    loadData()
  }

  const handleSizeChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows || []
  }

  const showDialog = (type: DialogType, row?: Record<string, any>): void => {
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const deleteRow = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.mailTemplate.deleteConfirm', { name: row.name }),
      t('pages.system.mailTemplate.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveMailTemplate(row.id)
        selectedRows.value = []
        loadData()
      })
      .catch(() => {})
  }

  const deleteSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.mailTemplate.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.mailTemplate.deleteBatchConfirm', { count: selectedRows.value.length }),
      t('pages.system.mailTemplate.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveMailTemplate(selectedRows.value.map((row) => row.id))
        selectedRows.value = []
        loadData()
      })
      .catch(() => {})
  }

  const sendTest = async (row: any): Promise<void> => {
    let value: string
    try {
      const res = await ElMessageBox.prompt(
        t('pages.system.mailTemplate.sendTestPrompt'),
        t('pages.system.mailTemplate.sendTestBtn'),
        {
          confirmButtonText: t('pages.system.mailTemplate.sendBtn'),
          cancelButtonText: t('common.cancel'),
          inputValue: 'demo@mugsun.local',
          inputPattern: /^[\w.-]+@[\w.-]+\.[a-zA-Z]{2,}$/,
          inputErrorMessage: t('pages.system.mailTemplate.emailInvalid')
        }
      )
      value = res.value
    } catch {
      return
    }
    try {
      const content = await fetchSendTestMail({ code: row.code, to: value })
      ElMessageBox.alert(String(content), t('pages.system.mailTemplate.sentTitle'), {
        confirmButtonText: t('pages.system.mailTemplate.gotItBtn')
      }).catch(() => {})
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  const handleDialogSubmit = async (form: Record<string, any>): Promise<void> => {
    dialogSaving.value = true
    try {
      await fetchSaveMailTemplate(form)
      dialogVisible.value = false
      loadData()
    } catch {
      /* 失败提示由请求层展示，弹窗保持打开方便修正 */
    } finally {
      dialogSaving.value = false
    }
  }
</script>

<style lang="scss" scoped>
  .mail-template-body {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .mt-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .mt-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .mt-filters,
  .mt-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .mt-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .mt-search {
    width: 220px;
  }

  .mt-pager {
    display: flex;
    justify-content: flex-end;
    margin-top: 12px;
  }
</style>
