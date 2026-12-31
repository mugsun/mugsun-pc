<!-- 附件管理页面 -->
<template>
  <div class="attach-page art-full-height">
    <!-- 查询栏：文件名模糊 / 类型精确，条件实时生效、重置回默认 -->
    <ArtSearchBar
      v-model="searchForm"
      :items="searchItems"
      :span="8"
      @search="handleSearch"
      @reset="handleResetSearch"
    />
    <ElCard class="art-table-card">
      <ArtTableHeader v-model:columns="columnChecks" :loading="loading" @refresh="refreshData">
        <template #left>
          <ElButton
            data-gate-action="import"
            type="primary"
            :loading="uploading"
            :title="t('c6JobOss.upload.limit', { limit: formatSize(MAX_UPLOAD_BYTES) })"
            @click="triggerUpload"
            v-ripple
            ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
              $t('pages.system.attach.uploadBtn')
            }}</ElButton
          >
          <ElButton
            data-gate-action="delete"
            v-perm="'sys:file:remove'"
            type="danger"
            :disabled="removing || !selectedRows.length"
            plain
            @click="deleteSelected"
            v-ripple
            ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
              $t('pages.system.attach.deleteSelectedBtn')
            }}</ElButton
          >
          <input ref="uploadInput" type="file" style="display: none" @change="handleUpload" />
          <ElProgress
            v-if="uploading && directUploading"
            :percentage="uploadPercent"
            class="attach-progress"
          />
        </template>
      </ArtTableHeader>

      <ArtTable
        ref="tableRef"
        :loading="loading"
        :data="data as CrudRow[]"
        :error-message="error?.message"
        @retry="refreshData"
        :has-active-filters="!!(searchParams.filename || searchParams.ext)"
        @reset-filters="handleResetSearch"
        :columns="columns"
        :pagination="paginationMobile"
        :pagination-options="
          paginationMobile.small ? { layout: 'prev, pager, next', pagerCount: 5 } : {}
        "
        :empty-text="emptyText"
        @selection-change="onSelectionChange"
        @pagination:size-change="handleSizeChange"
        @pagination:current-change="handleCurrentChange"
      >
        <template #preview="{ row }">
          <div class="preview-actions">
            <ElImage
              v-if="thumbnails.has(row.id)"
              :src="thumbnails.get(row.id)"
              :preview-src-list="previewSrcList(row)"
              :alt="row.name || row.filename"
              fit="cover"
              preview-teleported
              class="thumbnail"
            />
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              :title="t('c6JobOss.preview.open')"
              :aria-label="t('c6JobOss.preview.open') + ' ' + (row.name || row.filename || '')"
              @click="previewRow = row"
            >
              <ArtSvgIcon icon="ri:eye-line" />
            </ElButton>
          </div>
        </template>
      </ArtTable>
    </ElCard>
    <AttachPreviewDrawer
      v-if="previewRow"
      :key="previewRow.id"
      :row="previewRow"
      :thumbnail="thumbnails.get(previewRow.id)"
      @close="previewRow = undefined"
      @download="download"
    />
  </div>
</template>

<script setup lang="ts">
  import { computed, reactive, ref, watch, onActivated, onBeforeUnmount, onDeactivated } from 'vue'
  import ArtSearchBar from '@/components/core/forms/art-search-bar/index.vue'
  import { useCrud, type CrudRow } from '@/hooks/core/useCrud'
  import { fetchAttachPage } from '@/api/attach'
  import {
    fetchUploadFile,
    fetchPresignedPut,
    fetchCreateAttach,
    fetchRemoveAttach
  } from '@/api/system-manage'
  import request from '@/utils/http'
  import { formatTableTime } from '@/utils/date'
  import { ElMessageBox, ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { renderAttachRowActions } from './row-actions'
  import { useWindowSize } from '@vueuse/core'
  import AttachPreviewDrawer from './modules/attach-preview-drawer.vue'
  import {
    preflightFile,
    formatFileSize as formatSize,
    isSafeUrl,
    MAX_UPLOAD_BYTES
  } from './filePreflight'
  import {
    attachmentKind,
    imageObjectUrl,
    readPreview,
    streamPath,
    type AttachmentRow
  } from './previewFile'

  defineOptions({ name: 'Attach' })

  const { t, locale } = useI18n()
  const { width } = useWindowSize()
  const narrow = computed(() => width.value <= 768)
  const previewRow = ref<AttachmentRow>()

  // ===== 查询栏 =====
  const searchForm = ref({
    filename: '',
    ext: ''
  })
  const searchItems = computed(() => [
    {
      key: 'filename',
      label: t('pages.system.attach.filenameLabel'),
      type: 'input',
      props: { placeholder: t('pages.system.attach.filenamePlaceholder'), clearable: true }
    },
    {
      key: 'ext',
      label: t('pages.system.attach.extLabel'),
      type: 'input',
      props: { placeholder: t('pages.system.attach.extPlaceholder'), clearable: true }
    }
  ])

  const uploadInput = ref<HTMLInputElement>()
  const tableRef = ref<{ elTableRef?: { clearSelection: () => void } }>()
  const selectedRows = ref<AttachmentRow[]>([])
  const uploading = ref(false)
  /** 是否命中两段式直传（云存储平台），决定进度条可见性 */
  const directUploading = ref(false)
  const uploadPercent = ref(0)

  // 临时地址只来自当前页的鉴权图片响应，不信任接口中同名的字段。
  const thumbnails = reactive(new Map<AttachmentRow['id'], string>())
  const previewSrcList = (row: AttachmentRow) => {
    const src = thumbnails.get(row.id)
    return src ? [src] : []
  }
  let previewController: AbortController | undefined
  let isActive = true
  let activatedOnce = false

  function clearPreviews() {
    previewRow.value = undefined
    previewController?.abort()
    thumbnails.forEach((url) => URL.revokeObjectURL(url))
    thumbnails.clear()
  }

  function loadPreviews(rows: AttachmentRow[]) {
    if (!isActive) return
    clearPreviews()
    previewController = new AbortController()
    const { signal } = previewController
    const queue = rows.filter(
      (row) => row.downloadable !== false && attachmentKind(row) === 'image'
    )
    // 防止大分页同时发起大量图片请求。
    async function loadNext() {
      while (queue.length && !signal.aborted && isActive) {
        const row = queue.shift()
        if (!row) return
        try {
          const blob = await readPreview(row, signal)
          if (isActive && !signal.aborted && !thumbnails.has(row.id))
            thumbnails.set(row.id, imageObjectUrl(blob))
        } catch {
          /* 缩略图失败时仍允许在抽屉中重试或下载 */
        }
      }
    }
    const concurrency = Math.min(queue.length, 3)
    for (let i = 0; i < concurrency; i++) void loadNext()
  }

  onBeforeUnmount(() => {
    isActive = false
    clearPreviews()
  })
  onDeactivated(() => {
    isActive = false
    clearPreviews()
  })
  onActivated(() => {
    isActive = true
    if (activatedOnce) loadPreviews(data.value)
    activatedOnce = true
  })

  const {
    columns,
    columnChecks,
    data,
    loading,
    pagination,
    paginationMobile,
    error,
    searchParams,
    refreshCreate,
    refreshRemove,
    handleSizeChange,
    handleCurrentChange,
    refreshData,
    fetchData,
    replaceSearchParams,
    resetSearchParams
  } = useCrud({
    listApi: async ({
      pageNum,
      pageSize,
      filename,
      ext
    }: {
      pageNum: number
      pageSize: number
      filename?: string
      ext?: string
    }) => {
      const page = await fetchAttachPage({ pageNum, pageSize, filename, ext })
      return { pageNumber: pageNum, ...page }
    },
    persistKey: 'sys-attach',
    urlSync: true,
    shortcuts: true,
    apiParams: { pageNum: 1, pageSize: 20 },
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: narrow.value ? false : 'left' },
      {
        type: 'index',
        width: 56,
        fixed: narrow.value ? false : 'left',
        label: t('pages.system.attach.colIndex')
      },
      {
        prop: 'preview',
        label: t('pages.system.attach.colPreview'),
        width: 92,
        fixed: narrow.value ? false : 'left',
        useSlot: true
      },
      {
        prop: 'name',
        label: t('pages.system.attach.filenameLabel'),
        minWidth: 150,
        showOverflowTooltip: true
      },
      {
        prop: 'ext',
        label: t('pages.system.attach.extLabel'),
        width: 72,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'fileSize',
        label: t('pages.system.attach.colSize'),
        width: 92,
        align: 'right',
        className: 'tabular-nums',
        formatter: (row: AttachmentRow) => formatSize(row.fileSize)
      },
      {
        prop: 'platform',
        label: t('pages.system.attach.colPlatform'),
        width: 108,
        className: 'font-mono-code',
        showOverflowTooltip: true
      },
      {
        prop: 'createTime',
        label: t('pages.system.attach.colUploadTime'),
        width: 168,
        className: 'tabular-nums',
        formatter: (row: AttachmentRow) => formatTableTime(row.createTime)
      },
      {
        prop: 'operation',
        label: t('pages.system.attach.colOperation'),
        width: 176,
        fixed: narrow.value ? false : 'right',
        formatter: (row: AttachmentRow) =>
          renderAttachRowActions(row, { t, onDownload: download, onDelete: deleteRow })
      }
    ]
  })
  watch(
    () => [searchParams.filename, searchParams.ext] as const,
    ([filename, ext]) => {
      searchForm.value = { filename: filename ?? '', ext: ext ?? '' }
    },
    { immediate: true }
  )

  // 数据到位后懒加载图片缩略图（每页图片数量有限，逐条取流）
  watch(data, (rows) => {
    if (isActive) loadPreviews(rows)
  })

  // ===== 查询栏联动 =====
  const handleSearch = async (params: { filename?: string; ext?: string }): Promise<void> => {
    // 替换全部查询参数（防旧条件残留），回到第一页
    replaceSearchParams({ ...params, pageNum: 1, pageSize: pagination.size || 20 })
    await fetchData()
  }

  const handleResetSearch = async (): Promise<void> => {
    searchForm.value = {
      filename: '',
      ext: ''
    }
    await resetSearchParams()
  }

  const emptyText = computed(() =>
    searchForm.value.filename || searchForm.value.ext
      ? t('pages.system.attach.emptySearch')
      : t('pages.system.attach.emptyList')
  )

  const onSelectionChange = (rows: CrudRow[]): void => {
    selectedRows.value = rows.filter(
      (row): row is AttachmentRow => typeof row.id === 'string' || typeof row.id === 'number'
    )
  }

  const triggerUpload = (): void => {
    uploadInput.value?.click()
  }

  /** XHR PUT 直传云存储（带上传进度；仅携带签发回执的 headers） */
  const putToCloud = (url: string, headers: Record<string, string>, file: File): Promise<void> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('PUT', url)
      Object.entries(headers || {}).forEach(([key, value]) => xhr.setRequestHeader(key, value))
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0)
          uploadPercent.value = Math.round((e.loaded / e.total) * 100)
      }
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(String(xhr.status)))
      xhr.timeout = 120_000
      xhr.onabort = xhr.ontimeout = xhr.onerror = () => reject(new Error())
      xhr.send(file)
    })

  /**
   * 两段式直传：先求 presigned-put 签发 → 命中（云存储平台）则 PUT 直传 + create 回填；
   * supported=false（本地存储不支持预签名）回退既有 multipart 上传。
   */
  const handleUpload = async (event: Event): Promise<void> => {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    const file = input.files?.[0]
    if (!file || uploading.value) return
    const result = preflightFile(
      file,
      MAX_UPLOAD_BYTES,
      locale.value.startsWith('zh') ? 'zh' : 'en'
    )
    if (!result.ok) {
      ElMessage.warning(result.reason)
      input.value = ''
      return
    }
    uploading.value = true
    directUploading.value = false
    uploadPercent.value = 0
    try {
      const sign = await fetchPresignedPut({
        filename: file.name,
        fileSize: file.size,
        accessLevel: 'private'
      })
      if (sign?.supported) {
        if (!isSafeUrl(sign.uploadUrl) || !sign.ticket) {
          ElMessage.error(t('pages.system.attach.directUploadFailed'))
          return
        }
        directUploading.value = true
        try {
          await putToCloud(sign.uploadUrl, sign.headers || {}, file)
        } catch {
          // 直传走裸 XHR、不经 http 拦截器，失败须自行提示，避免静默失败（finally 仍会复位状态）
          ElMessage.error(t('pages.system.attach.directUploadFailed'))
          return
        }
        await fetchCreateAttach({ ticket: sign.ticket, fileSize: file.size })
      } else {
        await fetchUploadFile(file)
      }
      ElMessage.success(t('pages.system.attach.uploadSuccess'))
      await refreshCreate()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      uploading.value = false
      directUploading.value = false
      input.value = ''
    }
  }

  const download = (row: AttachmentRow): Promise<void> =>
    // 授权流式下载：统一走 request.download（带 token + 真实文件名 + 失败 toast）
    request
      .download({
        url: streamPath(row),
        filename: row.name || row.filename
      })
      .catch(() => {})

  const removing = ref(false)
  const remove = async (ids: AttachmentRow['id'] | AttachmentRow['id'][], message: string) => {
    if (removing.value) return
    removing.value = true
    try {
      await ElMessageBox.confirm(message, t('pages.system.attach.deleteTitle'), {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      })
      await fetchRemoveAttach(ids)
      ElMessage.success(t('pages.system.attach.deleteSuccess'))
      selectedRows.value = []
      tableRef.value?.elTableRef?.clearSelection()
      await refreshRemove()
    } catch {
      /* 用户取消或接口失败 */
    } finally {
      removing.value = false
    }
  }

  const deleteRow = (row: AttachmentRow) =>
    remove(row.id, t('pages.system.attach.deleteConfirm', { name: row.name || row.filename }))

  const deleteSelected = () => {
    const ids = selectedRows.value.map((row) => row.id)
    if (!ids.length) {
      ElMessage.warning(t('pages.system.attach.deleteEmpty'))
      return
    }
    return remove(ids, t('pages.system.attach.deleteBatchConfirm', { count: ids.length }))
  }
</script>

<style scoped>
  .thumbnail {
    width: 36px;
    height: 36px;
    border-radius: 4px;
  }

  .preview-actions :deep(.el-button) {
    min-width: 24px;
    min-height: 32px;
  }

  .preview-actions,
  :deep(.attach-row-actions) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  :deep(.attach-row-actions .el-button + .el-button) {
    margin-left: 0;
  }

  .attach-progress {
    flex: 1;
    max-width: 320px;
    margin-left: 12px;
  }
</style>
