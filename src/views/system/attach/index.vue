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
            :disabled="!selectedRows.length"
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
      </ArtTable>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, h, ref, watch, onBeforeUnmount } from 'vue'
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
  import { ElButton, ElImage, ElMessageBox, ElMessage } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { renderAttachRowActions } from './row-actions'

  defineOptions({ name: 'Attach' })

  type AttachmentRow = CrudRow & { previewUrl?: string; fileSize: number; createTime?: string }

  const { t } = useI18n()

  /** 支持缩略图预览的图片扩展名 */
  const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg']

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
  const selectedRows = ref<any[]>([])
  const uploading = ref(false)
  /** 是否命中两段式直传（云存储平台），决定进度条可见性 */
  const directUploading = ref(false)
  const uploadPercent = ref(0)

  const isImage = (row: any): boolean =>
    !!row.ext && IMAGE_EXTS.includes(String(row.ext).toLowerCase())

  // ===== 图片预览（私有附件经 download-stream 鉴权链取字节 → objectURL） =====
  const previewObjectUrls = new Set<string>()

  let previewRevision = 0
  const loadPreviews = (rows: AttachmentRow[]): void => {
    const revision = ++previewRevision
    // 换页/刷新即回收上一批 objectURL，防内存泄漏
    previewObjectUrls.forEach((url) => URL.revokeObjectURL(url))
    previewObjectUrls.clear()
    ;(rows || []).forEach(async (row) => {
      // 平台已下线的历史附件（downloadable=false）跳过预览，不制造 404 噪音（下载入口仍在，点击会如实报错）
      if (!isImage(row) || row.previewUrl || row.downloadable === false) return
      try {
        const blob = await request.request<Blob>({
          url: `/api/system/file/download-stream/${row.id}`,
          responseType: 'blob',
          skipEnvelope: true,
          transformResponse: [(d) => d],
          showErrorMessage: false
        })
        // 鉴权失败时后端回 JSON 错误信封而非图片字节，此类 blob 不生成预览
        if (revision !== previewRevision) return
        if (blob instanceof Blob && blob.type.startsWith('image/')) {
          const url = URL.createObjectURL(blob)
          previewObjectUrls.add(url)
          row.previewUrl = url
        }
      } catch {
        /* 预览失败静默（下载入口仍在） */
      }
    })
  }

  onBeforeUnmount(() => {
    previewRevision++
    previewObjectUrls.forEach((url) => URL.revokeObjectURL(url))
    previewObjectUrls.clear()
  })

  const formatSize = (size: number): string => {
    if (!size) return '-'
    if (size < 1024) return size + ' B'
    if (size < 1048576) return (size / 1024).toFixed(1) + ' KB'
    return (size / 1048576).toFixed(1) + ' MB'
  }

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
    persistKey: 'sys:attach',
    urlSync: true,
    shortcuts: true,
    apiParams: { pageNum: 1, pageSize: 20 },
    columnsFactory: () => [
      { type: 'selection', width: 44, fixed: 'left' },
      { type: 'index', width: 56, fixed: 'left', label: t('pages.system.attach.colIndex') },
      {
        prop: 'preview',
        label: t('pages.system.attach.colPreview'),
        width: 72,
        fixed: 'left',
        showOverflowTooltip: false,
        // 图片附件缩略图（el-image 点击放大预览）；非图片/未加载完成显示占位
        formatter: (row: AttachmentRow) =>
          row.previewUrl
            ? h(ElImage, {
                src: row.previewUrl,
                previewSrcList: [row.previewUrl],
                fit: 'cover',
                previewTeleported: true,
                style: 'width:44px;height:44px;border-radius:4px;display:block'
              })
            : h('span', { style: 'color:var(--el-text-color-secondary)' }, '—')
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
        className: 'font-mono-code'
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
        width: 148,
        fixed: 'right',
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
  watch(data, (rows) => loadPreviews(rows as AttachmentRow[]))

  // ===== 查询栏联动 =====
  const handleSearch = async (params: Record<string, any>): Promise<void> => {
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

  const onSelectionChange = (rows: any[]): void => {
    selectedRows.value = rows || []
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
        if (e.lengthComputable) uploadPercent.value = Math.round((e.loaded / e.total) * 100)
      }
      xhr.onload = () =>
        xhr.status >= 200 && xhr.status < 300
          ? resolve()
          : reject(new Error(`直传失败 HTTP ${xhr.status}`))
      xhr.onerror = () => reject(new Error('直传网络错误'))
      xhr.send(file)
    })

  /**
   * 两段式直传：先求 presigned-put 签发 → 命中（云存储平台）则 PUT 直传 + create 回填；
   * supported=false（本地存储不支持预签名）回退既有 multipart 上传。
   */
  const handleUpload = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    if (file.size === 0) {
      ElMessage.warning(t('pages.system.attach.emptyFile'))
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
      if (sign?.supported && sign.uploadUrl && sign.ticket) {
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
      refreshCreate()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      uploading.value = false
      directUploading.value = false
      input.value = ''
    }
  }

  const download = (row: any): Promise<void> =>
    // 授权流式下载：统一走 request.download（带 token + 真实文件名 + 失败 toast）
    request
      .download({
        url: `/api/system/file/download-stream/${row.id}`,
        filename: row.name || row.filename
      })
      .catch(() => {})

  const deleteRow = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.attach.deleteConfirm', { name: row.name }),
      t('pages.system.attach.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveAttach(row.id)
        ElMessage.success(t('pages.system.attach.deleteSuccess'))
        selectedRows.value = []
        tableRef.value?.elTableRef?.clearSelection()
        await refreshRemove()
      })
      .catch(() => {})
  }

  const deleteSelected = (): void => {
    if (!selectedRows.value.length) {
      ElMessage.warning(t('pages.system.attach.deleteEmpty'))
      return
    }
    ElMessageBox.confirm(
      t('pages.system.attach.deleteBatchConfirm', { count: selectedRows.value.length }),
      t('pages.system.attach.deleteTitle'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveAttach(selectedRows.value.map((row) => row.id))
        ElMessage.success(t('pages.system.attach.deleteSuccess'))
        selectedRows.value = []
        tableRef.value?.elTableRef?.clearSelection()
        await refreshRemove()
      })
      .catch(() => {})
  }
</script>

<style scoped>
  .attach-progress {
    flex: 1;
    max-width: 320px;
    margin-left: 12px;
  }
</style>
