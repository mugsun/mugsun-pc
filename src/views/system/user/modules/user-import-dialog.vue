<!-- 用户导入弹窗：模板下载 + 覆盖开关 + 上传 + 结构化结果（成败计数/失败明细/明细下载） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="$t('pages.system.user.importDialog.title')"
    width="min(680px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <div class="import-tips">
      <span>{{ $t('pages.system.user.importDialog.tips') }}</span>
      <ElButton
        data-gate-action="export"
        link
        type="primary"
        @click="downloadUserImportTemplate()"
        >{{ $t('pages.system.user.importDialog.downloadTemplate') }}</ElButton
      >
    </div>
    <ElCheckbox v-model="updateSupport" :disabled="importing">
      {{ $t('pages.system.user.importDialog.overwrite') }}
    </ElCheckbox>
    <ElUpload
      ref="uploadRef"
      :disabled="importing"
      drag
      :auto-upload="false"
      :limit="1"
      accept=".xlsx,.xls"
      :on-change="handleFileChange"
      :on-remove="handleFileRemove"
      :on-exceed="handleFileExceed"
      style="margin-top: 12px"
    >
      <ArtSvgIcon icon="ri:upload-line" class="el-icon--upload" />
      <div class="el-upload__text">
        {{ $t('pages.system.user.importDialog.uploadText')
        }}<em>{{ $t('pages.system.user.importDialog.uploadLink') }}</em>
      </div>
    </ElUpload>

    <!-- 导入结果：成败计数 + 失败明细 -->
    <div v-if="result" class="import-result">
      <ElAlert
        :type="result.failCount > 0 ? 'warning' : 'success'"
        :closable="false"
        :title="
          $t('pages.system.user.importDialog.resultTitle', {
            success: result.successCount,
            fail: result.failCount
          })
        "
      />
      <template v-if="(result.createdList || []).length > 0">
        <div class="fail-header">
          <span>{{ $t('pages.system.user.importDialog.createdDetail') }}</span>
          <ElButton
            data-gate-action="import"
            link
            type="primary"
            @click="copyAllCreatedPasswords"
            >{{ $t('pages.system.user.importDialog.copyAllPasswords') }}</ElButton
          >
        </div>
        <ElAlert
          type="warning"
          :closable="false"
          :title="$t('pages.system.user.importDialog.createdTip')"
          style="margin-bottom: 8px"
        />
        <ElTable :data="result.createdList" size="small" max-height="240">
          <ElTableColumn
            prop="rowIndex"
            :label="$t('pages.system.user.importDialog.rowIndex')"
            width="80"
            align="center"
          />
          <ElTableColumn
            prop="username"
            :label="$t('pages.system.user.fields.username')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="initialPassword"
            :label="$t('pages.system.user.initialPassword')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
        </ElTable>
      </template>
      <template v-if="result.failList.length > 0">
        <div class="fail-header">
          <span>{{ $t('pages.system.user.importDialog.failDetail') }}</span>
          <ElButton data-gate-action="export" link type="primary" @click="downloadFailList">{{
            $t('pages.system.user.importDialog.downloadFailList')
          }}</ElButton>
        </div>
        <ElTable :data="result.failList" size="small" max-height="240">
          <ElTableColumn
            prop="rowIndex"
            :label="$t('pages.system.user.importDialog.rowIndex')"
            width="80"
            align="center"
          />
          <ElTableColumn
            prop="username"
            :label="$t('pages.system.user.fields.username')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="reason"
            :label="$t('pages.system.user.importDialog.reason')"
            min-width="180"
            show-overflow-tooltip
          />
        </ElTable>
      </template>
    </div>

    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('pages.system.user.importDialog.close')
        }}</ElButton>
        <ElButton
          data-gate-action="import"
          type="primary"
          :loading="importing"
          :disabled="!file"
          @click="handleImport"
          ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
            $t('pages.system.user.importDialog.startImport')
          }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import FileSaver from 'file-saver'
  import { useClipboard } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import type { UploadFile, UploadInstance, UploadRawFile } from 'element-plus'
  import { downloadUserImportTemplate, importUser } from '@/api/user'
  import type { UserImportResult } from '@/api/user/type'
  import { buildCsvContent } from '@/utils/csv'

  interface Props {
    visible: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()
  // legacy: true 兜底非安全上下文（http 内网）下 navigator.clipboard 不可用
  const { copy } = useClipboard({ legacy: true })

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const uploadRef = ref<UploadInstance>()
  const updateSupport = ref(false)
  const file = ref<File | null>(null)
  const importing = ref(false)
  const result = ref<UserImportResult | null>(null)

  const dirtyGuard = useFormDirtyGuard(
    () => ({
      updateSupport: updateSupport.value,
      file: file.value && [file.value.name, file.value.size, file.value.lastModified]
    }),
    {
      enabled: dialogVisible
    }
  )
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  // 关闭时立即失效，避免旧弹窗的离场动画结束后清空新文件。
  watch(
    dialogVisible,
    (visible) => {
      if (visible) {
        beginOpen()
        return
      }
      uploadRef.value?.clearFiles()
      file.value = null
      result.value = null
      updateSupport.value = false
      importing.value = false
      markClean()
    },
    { flush: 'sync' }
  )

  const handleFileChange = (uploadFile: UploadFile): void => {
    file.value = uploadFile.raw ?? null
    result.value = null
  }

  const handleFileRemove = (): void => {
    file.value = null
  }

  // 超出 limit 时替换为新选文件（避免「得先删再选」的两步操作）
  const handleFileExceed = (files: File[]): void => {
    uploadRef.value?.clearFiles()
    const raw = files[0] as UploadRawFile
    if (!raw) return
    uploadRef.value?.handleStart(raw)
    file.value = raw
    result.value = null
  }

  const handleImport = async (): Promise<void> => {
    if (!file.value || importing.value || !dialogVisible.value) return
    const current = captureOpen()
    const source = file.value
    const overwrite = updateSupport.value
    importing.value = true
    try {
      const data = await importUser(source, overwrite)
      if (data?.successCount) emit('success')
      if (!current() || source !== file.value || overwrite !== updateSupport.value) return
      result.value = data ?? { successCount: 0, failCount: 0, failList: [], createdList: [] }
      markClean()
      if (result.value.failCount === 0) {
        ElMessage.success(
          t('pages.system.user.importDialog.importSuccess', { count: result.value.successCount })
        )
      }
    } finally {
      if (current()) importing.value = false
    }
  }

  const copyAllCreatedPasswords = async (): Promise<void> => {
    const rows = result.value?.createdList || []
    if (!rows.length) return
    const payload = rows.map((r) => `${r.username}\t${r.initialPassword}`).join('\n')
    try {
      await copy(payload)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.error(t('common.copyFailed'))
    }
  }

  // 失败明细前端生成 CSV（不引入已停更且有 CVE 的 xlsx）
  const downloadFailList = (): void => {
    if (!result.value?.failList.length) return
    const header = [
      t('pages.system.user.importDialog.rowIndex'),
      t('pages.system.user.fields.username'),
      t('pages.system.user.importDialog.reason')
    ]
    const rows = result.value.failList.map((f) => [f.rowIndex, f.username, f.reason])
    const blob = new Blob([buildCsvContent(header, rows)], { type: 'text/csv;charset=utf-8' })
    FileSaver.saveAs(blob, t('pages.system.user.importDialog.failDetailFileName'))
  }
</script>

<style scoped>
  .import-tips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .import-result {
    margin-top: 16px;
  }

  .fail-header {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin: 12px 0 8px;
    font-size: 13px;
    font-weight: 500;
  }
</style>
