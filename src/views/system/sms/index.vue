<!-- 短信平台配置页面（对接后端 /system/sms，启用渠道运行时切换） -->
<template>
  <div class="sms-page art-full-height">
    <ElCard class="art-table-card">
      <div class="sms-toolbar">
        <ElInput
          v-model="keyword"
          clearable
          :placeholder="$t('pages.system.sms.colName')"
          style="width: 220px"
          @keyup.enter="loadData"
          @clear="loadData"
        />
        <ElButton data-gate-action="query" @click="loadData"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('table.searchBar.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="resetSearch">{{ $t('common.reset') }}</ElButton>
        <ElButton
          data-gate-action="create"
          type="primary"
          v-perm="'sys:sms:save'"
          @click="showDialog('add')"
          v-ripple
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.sms.addBtn')
          }}</ElButton
        >
      </div>
      <ElAlert
        v-if="!loading && tableData.length === 0"
        :title="$t('pages.system.sms.empty')"
        type="info"
        show-icon
        :closable="false"
        style="margin-bottom: 12px"
      />

      <div class="sms-table-scroll">
        <ElTable :data="tableData" border v-loading="loading">
          <ElTableColumn type="index" :label="$t('pages.system.sms.colIndex')" width="64" />
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.sms.colName')"
            min-width="115"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="smsCode"
            :label="$t('pages.system.sms.colCode')"
            min-width="115"
            show-overflow-tooltip
          />
          <ElTableColumn prop="category" :label="$t('pages.system.sms.colCategory')" width="105">
            <template #default="{ row }">{{ categoryLabel(row.category) }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="signature"
            :label="$t('pages.system.sms.colSignature')"
            min-width="100"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="templateId"
            :label="$t('pages.system.sms.colTemplate')"
            min-width="115"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.sms.colStatus')" width="84">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">
                {{
                  row.status === 1
                    ? $t('pages.system.sms.statusEnabled')
                    : $t('pages.system.sms.statusDisabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.sms.colOperation')"
            width="268"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:sms:edit'"
                link
                type="primary"
                @click="openDebug(row)"
                ><ArtSvgIcon icon="ri:shield-keyhole-line" class="btn-icon" />{{
                  $t('pages.system.sms.debugBtn')
                }}</ElButton
              >
              <!-- 启用互斥切换：已启用行提供「禁用」（走 submit 全量更新 status），未启用行提供「启用」 -->
              <ElButton
                data-gate-action="edit"
                v-if="row.status === 1"
                v-perm="'sys:sms:edit'"
                link
                type="warning"
                @click="disableRow(row)"
                ><ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />{{
                  $t('pages.system.sms.statusDisabled')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-else
                v-perm="'sys:sms:edit'"
                link
                type="primary"
                @click="enableRow(row)"
                ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                  $t('pages.system.sms.statusEnabled')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:sms:save'"
                link
                type="primary"
                @click="showDialog('edit', row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.sms.editBtn')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:sms:remove'"
                link
                type="danger"
                @click="deleteRow(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.sms.deleteBtn')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>

      <ElDialog
        v-model="debugVisible"
        :title="$t('pages.system.sms.debugTitle')"
        width="min(420px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElForm label-width="auto">
          <ElFormItem :label="$t('pages.system.sms.debugPhone')">
            <ElInput
              v-model="debugPhone"
              maxlength="11"
              :placeholder="$t('pages.system.sms.debugPhonePlaceholder')"
            />
          </ElFormItem>
        </ElForm>
        <template #footer>
          <ElButton data-gate-ignore="shell" @click="debugVisible = false">{{
            $t('common.cancel')
          }}</ElButton>
          <ElButton
            data-gate-action="edit"
            type="primary"
            :loading="debugSending"
            @click="submitDebug"
            >{{ $t('pages.system.sms.debugBtn') }}</ElButton
          >
        </template>
      </ElDialog>

      <SmsDialog
        v-if="dialogVisible"
        v-model:visible="dialogVisible"
        :type="dialogType"
        :sms-data="currentData"
        :saving="dialogSaving"
        @submit="handleDialogSubmit"
      />
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref, onMounted, onDeactivated } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import {
    fetchSmsPage,
    fetchSaveSms,
    fetchRemoveSms,
    fetchEnableSms,
    fetchDebugSms
  } from '@/api/system-manage'
  import SmsDialog from './modules/sms-dialog.vue'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { DialogType } from '@/types'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'Sms' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)

  const categoryLabel = (category: string): string => {
    switch (category) {
      case 'alibaba':
        return t('pages.system.sms.categoryAlibaba')
      case 'tencent':
        return t('pages.system.sms.categoryTencent')
      case 'huawei':
        return t('pages.system.sms.categoryHuawei')
      case 'qiniu':
        return t('pages.system.sms.categoryQiniu')
      case 'yunpian':
        return t('pages.system.sms.categoryYunpian')
      case 'ctyun':
        return t('pages.system.sms.categoryCtyun')
      default:
        return category || '-'
    }
  }

  const tableData = ref<any[]>([])
  const keyword = ref('')
  const loading = ref(false)
  const dialogType = ref<DialogType>('add')
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const currentData = ref<Record<string, any>>({})
  const debugVisible = ref(false)
  const debugSending = ref(false)
  const debugPhone = ref('')
  const debugRow = ref<Record<string, any> | null>(null)

  const loadData = async (): Promise<void> => {
    loading.value = true
    try {
      const resp = await fetchSmsPage({
        pageNum: 1,
        pageSize: 50,
        name: keyword.value.trim() || undefined
      })
      tableData.value = resp?.records ?? []
    } finally {
      loading.value = false
    }
  }

  const resetSearch = (): void => {
    keyword.value = ''
    loadData()
  }

  onMounted(loadData)

  onDeactivated(() => {
    dialogVisible.value = false
    debugVisible.value = false
  })

  const openDebug = (row: Record<string, any>): void => {
    debugRow.value = row
    debugPhone.value = ''
    debugVisible.value = true
  }

  const submitDebug = async (): Promise<void> => {
    if (debugSending.value || !debugRow.value) return
    if (!/^1\d{10}$/.test(debugPhone.value.trim())) {
      ElMessage.warning(t('pages.system.sms.debugPhonePlaceholder'))
      return
    }
    debugSending.value = true
    try {
      const message = await fetchDebugSms({ id: debugRow.value.id, phone: debugPhone.value.trim() })
      ElMessage.success(
        typeof message === 'string' && message ? message : t('pages.system.sms.debugBtn')
      )
      debugVisible.value = false
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      debugSending.value = false
    }
  }

  const showDialog = (type: DialogType, row?: Record<string, any>): void => {
    dialogType.value = type
    currentData.value = row ? { ...row } : {}
    dialogVisible.value = true
  }

  const enableRow = async (row: any): Promise<void> => {
    try {
      await fetchEnableSms(row.id)
      ElMessage.success(t('pages.system.sms.enableSuccess'))
      loadData()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  // 后端无独立禁用端点：submit 按 id 全量更新，置 status=0 即禁用
  // 禁用后短信发送将不可用，属危险操作，须二次确认（启用无风险直接执行）
  const disableRow = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.sms.disableConfirm', { name: row.name }),
      t('pages.system.sms.disableTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchSaveSms({ ...row, status: 0 })
        ElMessage.success(t('pages.system.sms.disableSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const deleteRow = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.sms.deleteConfirm', { name: row.name }),
      t('pages.system.sms.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveSms(row.id)
        ElMessage.success(t('pages.system.sms.deleteSuccess'))
        loadData()
      })
      .catch(() => {})
  }

  const handleDialogSubmit = async (form: Record<string, any>): Promise<void> => {
    dialogSaving.value = true
    try {
      await fetchSaveSms(form)
      dialogVisible.value = false
      ElMessage.success(t('pages.system.sms.saveSuccess'))
      loadData()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }
</script>

<style scoped>
  /* 表格为自由增长内容：.art-table-card 定高 + .el-card__body 裁剪，
     须自备内部滚动，否则矮视口多行时底部行被切断不可达（范式同 monitor/track-user） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .sms-toolbar {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .sms-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
</style>
