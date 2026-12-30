<!-- 登录客户端差异化策略：验证码开关 / 并发在线数 / 令牌有效期，一 client 一套 -->
<template>
  <div class="client-page art-full-height">
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="6"
      :button-left-limit="0"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="client-header"
        @refresh="loadData"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:client:save'"
            type="primary"
            @click="openCreate"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.client.addBtn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:client:remove'"
            type="danger"
            :disabled="!selectedRows.length"
            plain
            @click="removeSelected"
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.client.deleteSelected')
            }}</ElButton
          >
        </template>
      </ArtTableHeader>

      <div class="client-table-scroll">
        <ElTable
          :data="tableData"
          height="100%"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          v-loading="loading"
          @selection-change="onSelectionChange"
        >
          <template #empty>
            <span>{{ emptyText }}</span>
          </template>
          <ElTableColumn
            type="selection"
            width="44"
            :fixed="narrow ? false : 'left'"
            :selectable="canSelect"
          />
          <ElTableColumn
            prop="clientId"
            :label="$t('pages.system.client.colClientId')"
            min-width="120"
            :fixed="narrow ? false : 'left'"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="clientName"
            :label="$t('pages.system.client.colName')"
            min-width="130"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.client.colCaptcha')" width="92" align="center">
            <template #default="{ row }">
              <ElTag :type="row.captchaEnabled === 1 ? 'success' : 'info'" size="small">
                {{
                  row.captchaEnabled === 1
                    ? $t('pages.system.client.captchaOn')
                    : $t('pages.system.client.captchaOff')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="maxOnline"
            :label="$t('pages.system.client.colMaxOnline')"
            width="128"
            align="right"
            class-name="tabular-nums"
          />
          <ElTableColumn
            :label="$t('pages.system.client.colTokenTimeout')"
            width="108"
            align="right"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatSecondsDuration(row.tokenTimeout) }}</template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.client.colStatus')" width="84" align="center">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'danger'" size="small">
                {{
                  row.status === 1
                    ? $t('pages.system.client.statusEnabled')
                    : $t('pages.system.client.statusDisabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.client.colOperation')"
            width="124"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <div class="client-row-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:client:save'"
                  link
                  type="primary"
                  @click="openEdit(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('pages.system.client.editBtn')
                  }}</ElButton
                >
                <ArtButtonMore
                  v-if="!isBuiltin(row)"
                  :list="getClientMoreItems(row)"
                  @click="(item) => handleClientMore(item, row)"
                />
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>

      <div class="client-pager">
        <ElPagination
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          :total="total"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :current-page="pageNum"
          @size-change="onSizeChange"
          @current-change="onPage"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="dialogVisible"
      :title="
        dialogType === 'add'
          ? $t('pages.system.client.addBtn')
          : $t('pages.system.client.editTitle')
      "
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem :label="$t('pages.system.client.colClientId')" prop="clientId">
          <ElInput
            v-model="form.clientId"
            :disabled="dialogType === 'edit'"
            :placeholder="$t('pages.system.client.clientIdPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colName')" prop="clientName">
          <ElInput v-model="form.clientName" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colCaptcha')">
          <div class="flex flex-col gap-1">
            <ElSwitch v-model="form.captchaEnabled" :active-value="1" :inactive-value="0" />
            <span class="text-xs text-g-500">{{ $t('pages.system.client.captchaHint') }}</span>
          </div>
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.colMaxOnline')">
          <ElInputNumber v-model="form.maxOnline" :min="0" class="w-full" style="width: 100%" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.client.formTokenTimeout')">
          <ElInputNumber
            v-model="form.tokenTimeout"
            :min="60"
            :step="600"
            class="w-full"
            style="width: 100%"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <div class="dialog-footer">
          <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="submitLoading"
            @click="submit"
            >{{ $t('pages.system.client.saveBtn') }}</ElButton
          >
        </div>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, onDeactivated, onMounted, reactive, ref } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchClientPage,
    fetchSaveClient,
    fetchRemoveClient,
    fetchEnableClient,
    fetchDisableClient
  } from '@/api/client'
  import { formatSecondsDuration } from '@/utils/date'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Client' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  const searchForm = ref({ clientId: '', clientName: '' })
  const filtering = ref(false)
  const selectedRows = ref<any[]>([])
  const searchItems = computed(() => [
    {
      key: 'clientId',
      label: t('pages.system.client.colClientId'),
      type: 'input',
      props: { placeholder: t('pages.system.client.clientIdPlaceholder'), clearable: true }
    },
    {
      key: 'clientName',
      label: t('pages.system.client.colName'),
      type: 'input',
      props: { placeholder: t('pages.system.client.ruleName'), clearable: true }
    }
  ])
  const emptyText = computed(() =>
    filtering.value ? t('pages.system.client.emptySearch') : t('pages.system.client.empty')
  )
  const isBuiltin = (row: { clientId?: string }): boolean =>
    row.clientId === 'web' || row.clientId === 'app'
  const canSelect = (row: { clientId?: string }): boolean => !isBuiltin(row)

  const tableData = ref<any[]>([])
  const loading = ref(false)
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = ref(10)

  const dialogVisible = ref(false)
  const dialogType = ref<'add' | 'edit'>('add')
  const submitLoading = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive<any>({
    id: undefined,
    clientId: '',
    clientName: '',
    captchaEnabled: 1,
    maxOnline: 0,
    tokenTimeout: 2592000
  })

  const rules = computed<FormRules>(() => ({
    clientId: [{ required: true, message: t('pages.system.client.ruleClientId'), trigger: 'blur' }],
    clientName: [{ required: true, message: t('pages.system.client.ruleName'), trigger: 'blur' }]
  }))

  const loadData = async (): Promise<void> => {
    loading.value = true
    filtering.value = Boolean(searchForm.value.clientId || searchForm.value.clientName)
    try {
      selectedRows.value = []
      const res: any = await fetchClientPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        clientId: searchForm.value.clientId || undefined,
        clientName: searchForm.value.clientName || undefined
      })
      tableData.value = res?.records ?? []
      total.value = res?.totalRow ?? 0
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows
  }

  const handleSearch = async (): Promise<void> => {
    pageNum.value = 1
    await loadData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = { clientId: '', clientName: '' }
    pageNum.value = 1
    await loadData()
  }

  const onPage = (p: number): void => {
    pageNum.value = p
    loadData()
  }

  const onSizeChange = (): void => {
    pageNum.value = 1
    loadData()
  }

  const closeDialog = (): void => {
    dialogVisible.value = false
  }

  const openCreate = (): void => {
    dialogType.value = 'add'
    Object.assign(form, {
      id: undefined,
      clientId: '',
      clientName: '',
      captchaEnabled: 1,
      maxOnline: 0,
      tokenTimeout: 2592000
    })
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const openEdit = (row: any): void => {
    dialogType.value = 'edit'
    Object.assign(form, row)
    dialogVisible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value || submitLoading.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      submitLoading.value = true
      try {
        // 提交只带表单字段：编辑时整行带进来的 status/remark/创建时间等不许借道进新建
        // （先编辑一条停用的客户端再新增，会把启停与备注一起带过去）
        const payload: Record<string, any> = {
          clientId: form.clientId,
          clientName: form.clientName,
          captchaEnabled: form.captchaEnabled,
          maxOnline: form.maxOnline,
          tokenTimeout: form.tokenTimeout
        }
        if (form.id) payload.id = form.id
        await fetchSaveClient(payload)
        ElMessage.success(t('pages.system.client.saveSuccess'))
        dialogVisible.value = false
        loadData()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        submitLoading.value = false
      }
    })
  }

  const toggleStatus = async (row: any): Promise<void> => {
    // 启用无风险直接执行；停用后该客户端将无法登录，属危险操作须二次确认
    if (row.status !== 1) {
      try {
        await fetchEnableClient(row.id)
        ElMessage.success(t('pages.system.client.operateSuccess'))
        loadData()
      } catch {
        /* http 拦截器已弹错 */
      }
      return
    }
    ElMessageBox.confirm(
      t('pages.system.client.disableConfirm', { name: row.clientName }),
      t('pages.system.client.disableTitle'),
      {
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchDisableClient(row.id)
        ElMessage.success(t('pages.system.client.operateSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const confirmRemove = (message: string, ids: Array<number | string>): void => {
    ElMessageBox.confirm(message, t('pages.system.client.deleteTitle'), { type: 'warning' })
      .then(async () => {
        await fetchRemoveClient(ids)
        ElMessage.success(t('pages.system.client.deleteSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const remove = (row: any): void => {
    confirmRemove(t('pages.system.client.deleteConfirm', { name: row.clientName }), [row.id])
  }

  const removeSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.client.selectFirst'))
      return
    }
    confirmRemove(
      t('pages.system.client.deleteSelectedConfirm', { count: selectedRows.value.length }),
      selectedRows.value.map((row) => row.id)
    )
  }

  const getClientMoreItems = (row: any): ButtonMoreItem[] => {
    const items: ButtonMoreItem[] = []
    if (hasPerm('sys:client:edit')) {
      items.push({
        key: 'toggle',
        label:
          row.status === 1
            ? t('pages.system.client.statusDisabled')
            : t('pages.system.client.statusEnabled'),
        icon: row.status === 1 ? 'ri:close-circle-line' : 'ri:check-line'
      })
    }
    if (hasPerm('sys:client:remove')) {
      items.push({
        key: 'delete',
        label: t('pages.system.client.deleteBtn'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      })
    }
    return items
  }

  const handleClientMore = (item: ButtonMoreItem, row: any): void => {
    if (item.key === 'toggle') void toggleStatus(row)
    else if (item.key === 'delete') remove(row)
  }

  onDeactivated(() => {
    ElMessageBox.close()
    closeDialog()
  })

  onMounted(loadData)
</script>

<style scoped>
  /* 表格为自由增长内容：.art-table-card 定高 + .el-card__body 裁剪，
     须自备内部滚动，否则矮视口多行时底部行被切断不可达（范式同 monitor/track-user） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .client-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .client-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .client-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .client-row-ops {
    display: inline-flex;
    flex-wrap: nowrap;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .client-row-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>
