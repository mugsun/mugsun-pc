<template>
  <div class="art-full-height kb-detail">
    <AiNotFound
      v-if="notFound"
      :what="$t('aiKbDetail.what')"
      :id="kbId"
      back-path="/ai/knowledge"
      :back-text="$t('aiKbDetail.backToList')"
    />
    <ElCard v-else class="art-table-card" shadow="never">
      <div class="hd">
        <ElButton data-gate-ignore="shell" @click="$router.push('/ai/knowledge')">{{
          $t('aiKbDetail.back')
        }}</ElButton>
        <div class="hd-main">
          <h3>{{ kb?.name || $t('aiKbDetail.titleFallback', { id: kbId }) }}</h3>
          <div class="hd-meta">
            <ElTag :type="kb?.status === 1 ? 'success' : 'info'" size="small">
              {{ kb?.status === 1 ? $t('aiKbDetail.enabled') : $t('aiKbDetail.disabled') }}
            </ElTag>
            <span>{{ retrievalModeLabel(kb?.retrievalMode) }}</span>
            <span>TopK {{ kb?.topK ?? 6 }}</span>
            <span>{{ $t('aiKbDetail.minScore') }} {{ kb?.minScore ?? '-' }}</span>
          </div>
          <p v-if="kb?.description" class="hd-desc">{{ kb.description }}</p>
        </div>
      </div>

      <ElTabs v-model="tab">
        <ElTabPane :label="$t('aiKbDetail.tabAssets')" name="asset">
          <div class="toolbar">
            <ElButton data-gate-action="import" v-if="canUpload" type="primary" @click="openUpload"
              ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
                $t('aiKbDetail.upload')
              }}</ElButton
            >
            <ElButton
              data-gate-action="query"
              :disabled="assetLoading || retrying"
              @click="() => loadAssets()"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('aiKbDetail.refresh')
              }}</ElButton
            >
            <span v-if="polling" class="hint">{{ $t('aiKbDetail.polling') }}</span>
          </div>
          <KbAssetStatusBar
            v-model="assetFilter"
            :counts="assetCounts"
            :progress="batchRetryProgress"
            :loading="assetLoading"
            :retrying="retrying"
            @retry="retryAllFailed(allAssets)"
          />
          <ArtTable
            :loading="assetLoading"
            :data="assets"
            :columns="assetCols"
            :pagination="assetPager"
            @pagination:size-change="
              (s: number) => {
                assetSize = s
                assetPage = 1
              }
            "
            @pagination:current-change="(p: number) => (assetPage = p)"
          />
        </ElTabPane>

        <ElTabPane :label="$t('aiKbDetail.tabSegments')" name="segment">
          <div class="toolbar">
            <ElSelect
              v-model="segAssetId"
              clearable
              filterable
              :placeholder="$t('aiKbDetail.filterAsset')"
              style="width: 240px"
              @change="onSegAssetChange"
            >
              <ElOption :label="$t('aiKbDetail.allAssets')" value="" />
              <ElOption
                v-for="a in allAssets"
                :key="a.id"
                :label="a.fileName || String(a.id)"
                :value="String(a.id)"
              />
            </ElSelect>
            <ElButton data-gate-action="query" @click="() => loadSegs()"
              ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                $t('aiKbDetail.refresh')
              }}</ElButton
            >
            <span class="hint">{{
              $t(canEditSeg ? 'aiKbDetail.segHint' : 'aiKbDetail.segCount', { n: segTotal })
            }}</span>
          </div>
          <ArtTable
            :loading="segLoading"
            :data="segments"
            :columns="segCols"
            :pagination="segPager"
            @pagination:size-change="
              (s: number) => {
                segSize = s
                loadSegs()
              }
            "
            @pagination:current-change="
              (p: number) => {
                segPage = p
                loadSegs()
              }
            "
          />
        </ElTabPane>

        <ElTabPane :label="$t('aiKbDetail.tabVector')" name="vector">
          <KbVectorPanel
            :stats="vecStats"
            :loading="vecLoading"
            :acting="vecActing"
            @run="vec"
            @refresh="loadVecStats"
          />
        </ElTabPane>

        <ElTabPane :label="$t('aiKbDetail.tabHit')" name="hit">
          <KbRecallWorkbench
            v-model:query="hitQuery"
            v-model:top-k="hitTopK"
            v-model:min-score="hitMinScore"
            :loading="hitting"
            :hits="hitResults"
            :active-query="activeHitQuery"
            :elapsed-ms="hitElapsedMs"
            @run="runHit"
            @reset="resetRecall"
          />
        </ElTabPane>
      </ElTabs>
    </ElCard>

    <ElDialog
      v-model="uploadVisible"
      :title="$t('aiKbDetail.upload')"
      width="min(560px, 94vw)"
      destroy-on-close
      @closed="resetUpload"
      :close-on-click-modal="false"
      :show-close="!uploading"
      :close-on-press-escape="!uploading"
    >
      <ElForm label-width="auto">
        <ElFormItem :label="$t('aiKbDetail.file')" required>
          <ElUpload
            ref="uploadRef"
            :auto-upload="false"
            :limit="1"
            :accept="acceptAttr"
            :disabled="uploading"
            :on-change="handleFileChange"
            :on-remove="handleFileRemove"
            :on-exceed="handleFileExceed"
          >
            <ElButton data-gate-action="import" :disabled="uploading">{{
              $t('aiKbDetail.pickFileBtn')
            }}</ElButton>
            <template #tip>
              <div class="el-upload__tip">{{ $t('aiKbDetail.uploadTip') }}</div>
            </template>
          </ElUpload>
          <div v-if="pickedFile" class="hint">{{
            $t('aiKbDetail.pickedFile', {
              name: pickedFile.name,
              size: formatBytes(pickedFile.size)
            })
          }}</div>
        </ElFormItem>
        <ElFormItem :label="$t('aiKbDetail.segStrategy')">
          <ElSelect v-model="uploadForm.segmentType" style="width: 100%" :disabled="uploading">
            <ElOption :label="$t('aiKbDetail.segMarkdown')" value="markdown" />
            <ElOption :label="$t('aiKbDetail.segParagraph')" value="paragraph" />
            <ElOption :label="$t('aiKbDetail.segLength')" value="length" />
            <ElOption :label="$t('aiKbDetail.segNewline')" value="newline" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('aiKbDetail.segLengthLabel')">
          <ElInputNumber
            v-model="uploadForm.segmentLength"
            :min="KB_SEGMENT_LENGTH_MIN"
            :max="KB_SEGMENT_LENGTH_MAX"
            :disabled="uploading"
            controls-position="right"
            class="w-full"
            style="width: 100%"
          />
        </ElFormItem>
        <ElFormItem :label="$t('aiKbDetail.overlap')">
          <ElInputNumber
            v-model="uploadForm.segmentOverlap"
            :min="0"
            :max="overlapMax"
            :disabled="uploading"
            controls-position="right"
            class="w-full"
            style="width: 100%"
          />
          <span class="hint overlap-hint">{{
            $t('aiKbDetail.overlapHint', { max: overlapMax })
          }}</span>
        </ElFormItem>
        <ElFormItem v-if="uploading" :label="$t('aiKbDetail.colProgress')">
          <ElProgress :percentage="uploadPercent" :stroke-width="14" />
          <div class="hint">{{ $t('aiKbDetail.uploading') }}</div>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="uploading" @click="uploadVisible = false">{{
          $t('aiKbDetail.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="import"
          type="primary"
          :loading="uploading"
          :disabled="!pickedFile"
          @click="doUpload"
        >
          {{ $t('aiKbDetail.uploadAndVectorize') }}
        </ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, nextTick, onMounted, reactive, ref, watch } from 'vue'
  import KbAssetStatusBar from './components/KbAssetStatusBar.vue'
  import KbVectorPanel from './components/KbVectorPanel.vue'
  import KbRecallWorkbench from './components/KbRecallWorkbench.vue'
  import type { KbRecallHit } from './composables/useKbRecall'
  import {
    classifyAssetStatus,
    useKbAssetList,
    useKbAssetOps,
    type KbAssetItem
  } from './composables/useKbAssetOps'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { useRoute } from 'vue-router'
  import {
    ElButton,
    ElMessage,
    ElMessageBox,
    ElProgress,
    ElTag,
    type UploadFile,
    type UploadInstance,
    type UploadRawFile
  } from 'element-plus'
  import { hasPerm } from '@/utils/permission'
  import {
    fetchAiKnowledgeDetail,
    fetchKbAssetPage,
    fetchKbHitTest,
    fetchKbSegmentPage,
    fetchKbVectorRebuild,
    fetchKbVectorStart,
    fetchKbVectorStats,
    fetchRemoveKbAsset,
    fetchResegmentKbAsset,
    fetchSaveKbSegment,
    fetchStatusKbSegment,
    fetchUploadKbAsset,
    fetchUploadKbAssetFile
  } from '../../api'
  import { assetNeedsPoll, checkKbUploadFile, kbUploadAcceptAttr } from './kbUploadFile'
  import { KB_SEGMENT_EDIT_PERM, kbSegmentColumns } from './kbSegmentColumns'
  import {
    KB_SEGMENT_LENGTH_MAX,
    KB_SEGMENT_LENGTH_MIN,
    checkKbSegmentContent,
    kbOverlapMax,
    kbSegmentContentLimit
  } from './kbSegmentLimits'
  import {
    kbResegNotice,
    kbSegmentSavedNotice,
    kbUploadNotice,
    kbVectorizeNotice,
    type KbAssetResult,
    type KbNotice
  } from './kbVectorNotice'

  defineOptions({ name: 'AiKnowledgeDetail' })
  const { t } = useI18n()

  /** 将上传成功提示末尾的原始英文向量状态枚举替换为本地化文案 */
  function localizeNoticeMessage(message: string): string {
    return message.replace(/(?<=\s)(success|pending|keyword)$/i, (matched) => {
      const lower = matched.toLowerCase()
      if (lower === 'success') return t('aiKbDetail.statSuccess')
      if (lower === 'pending') return t('aiKbDetail.statPending')
      return t('aiKbDetail.statKeyword')
    })
  }

  /** 警告里带着失败原因，字多，多留一会儿 */
  function showNotice(notice: KbNotice) {
    if (notice.type === 'warning') {
      ElMessage.warning({ message: notice.message, duration: 8000, showClose: true })
    } else {
      ElMessage.success(localizeNoticeMessage(notice.message))
    }
  }

  /** id 不存在或已删除时只显示占位与返回入口 */
  const notFound = ref(false)

  const route = useRoute()
  const kbId = computed(() => String(route.params.id || ''))
  interface Knowledge {
    id?: string | number
    name?: string
    description?: string
    status?: number
    retrievalMode?: string
    topK?: number
    minScore?: number
  }
  interface Segment {
    id: string | number
    content: string
    enabled: number
  }
  const kb = ref<Knowledge | null>(null)
  const tab = ref('asset')
  const canUpload = computed(() => hasPerm('ai:kb-asset:upload'))
  const canEditSeg = computed(() => hasPerm(KB_SEGMENT_EDIT_PERM))

  const { retrying, retryingIds, retryHistory, batchRetryProgress, retryAsset, retryAllFailed } =
    useKbAssetOps({
      resegment: (id) => fetchResegmentKbAsset(id),
      notify: (r) => showNotice(kbResegNotice(r, t)),
      refresh: async (): Promise<void> => {
        await Promise.allSettled([loadAssets(), loadSegs(), loadVecStats(), loadKb()])
      }
    })
  const {
    assetFilter,
    assetCounts,
    assetLoading,
    allAssets,
    assets,
    assetPager,
    assetPage,
    assetSize,
    polling,
    loadAssets
  } = useKbAssetList(fetchAssets, retrying)

  const statusTag = (st = '') => {
    const s = (st || '').toLowerCase()
    if (s === 'success') return { type: 'success' as const, label: t('aiKbDetail.statSuccess') }
    if (s === 'failed') return { type: 'danger' as const, label: t('aiKbDetail.statFailed') }
    if (s === 'pending') return { type: 'warning' as const, label: t('aiKbDetail.statPending') }
    if (s === 'keyword') return { type: 'info' as const, label: t('aiKbDetail.statKeyword') }
    return { type: 'info' as const, label: st || t('aiKbDetail.unknown') }
  }

  const assetCols = computed<ColumnOption[]>(() => [
    {
      prop: 'fileName',
      label: t('aiKbDetail.colFileName'),
      minWidth: 148,
      fixed: 'left',
      showOverflowTooltip: true
    },
    { prop: 'fileType', label: t('aiKbDetail.colType'), width: 80 },
    {
      prop: 'segmentCount',
      label: t('aiKbDetail.colSegments'),
      width: 90,
      align: 'right',
      headerAlign: 'right',
      className: 'tabular-nums'
    },
    {
      prop: 'vectorStatus',
      label: t('aiKbDetail.colVectorStatus'),
      width: 108,
      showOverflowTooltip: false,
      formatter: (row: KbAssetItem) => {
        const tag = statusTag(row.vectorStatus)
        return h(ElTag, { type: tag.type, size: 'small', effect: 'light' }, () => tag.label)
      }
    },
    {
      prop: 'progress',
      label: t('aiKbDetail.colProgress'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row: KbAssetItem) => {
        const pct = Number(row.progress ?? 0)
        const pending = assetNeedsPoll(row.vectorStatus)
        if (pending) {
          return h(ElProgress, { percentage: Math.min(100, Math.max(0, pct)), strokeWidth: 10 })
        }
        return `${pct}%`
      }
    },
    {
      prop: 'failReason',
      label: t('aiKbDetail.colFailReason'),
      minWidth: 136,
      showOverflowTooltip: true,
      formatter: (row: KbAssetItem) => {
        const reason = String(row.failReason || '').trim()
        const history = retryHistory.get(row.id)
        if (history) {
          const summary = t('c5AiRagOps.asset.history', {
            n: history.attempts,
            time: new Date(history.checkedAt).toLocaleString(),
            result: t(
              history.result === 'failed' ? 'c5AiRagOps.asset.failed' : 'c5AiRagOps.asset.accepted'
            )
          })
          return h('span', { title: summary }, [
            reason,
            h('small', { class: 'retry-history' }, summary)
          ])
        }
        if (!reason) return '—'
        return h(
          'span',
          {
            class: 'kb-fail-reason',
            title: reason
          },
          reason
        )
      }
    },
    {
      prop: 'operation',
      label: t('aiKbDetail.colActions'),
      width: 200,
      fixed: 'right',
      formatter: (row: KbAssetItem) =>
        h('div', { class: 'ops' }, [
          h(
            ElButton,
            {
              'data-gate-action': 'query',
              link: true,
              type: 'primary',
              size: 'small',
              onClick: () => viewSegs(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:eye-line', class: 'btn-icon' }),
              t('aiKbDetail.viewSegs')
            ]
          ),
          h(
            ElButton,
            {
              'data-gate-action': 'edit',
              link: true,
              type: 'primary',
              size: 'small',
              loading: retryingIds.has(row.id),
              disabled: retrying.value,
              onClick: () => reseg(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:refresh-line', class: 'btn-icon' }),
              classifyAssetStatus(row.vectorStatus) === 'failed'
                ? t('c5AiRagOps.asset.retry')
                : t('aiKbDetail.reseg')
            ]
          ),
          h(
            ElButton,
            {
              'data-gate-action': 'delete',
              link: true,
              type: 'danger',
              size: 'small',
              disabled: retrying.value,
              onClick: () => rmAsset(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
              t('aiKbDetail.delete')
            ]
          )
        ])
    }
  ])

  const segLoading = ref(false)
  const segments = ref<Segment[]>([])
  const segPage = ref(1)
  const segSize = ref(20)
  const segTotal = ref(0)
  const segAssetId = ref('')
  const segPager = computed(() => ({
    current: segPage.value,
    size: segSize.value,
    total: segTotal.value
  }))

  const segCols = computed<ColumnOption[]>(() =>
    kbSegmentColumns({
      t,
      canEdit: canEditSeg.value,
      statusTag,
      onToggle: (row, on) => void toggleSeg(row, on),
      onEdit: (row) => editSeg(row)
    })
  )

  const vecLoading = ref(false)
  const vecActing = ref<'start' | 'rebuild' | ''>('')
  const vecStats = reactive({ total: 0, success: 0, pending: 0, failed: 0 })

  const hitQuery = ref('')
  const hitTopK = ref(6)
  const hitting = ref(false)
  const hitResults = ref<KbRecallHit[]>([])
  const hitMinScore = ref(0.35)
  const activeHitQuery = ref('')
  const hitElapsedMs = ref(0)

  function resetRecall() {
    hitTopK.value = Math.min(20, Math.max(1, Math.round(kb.value?.topK ?? 6)))
    hitMinScore.value = Math.min(1, Math.max(0, Number(kb.value?.minScore ?? 0.35)))
  }

  const uploadVisible = ref(false)
  const uploading = ref(false)
  const uploadPercent = ref(0)
  const uploadRef = ref<UploadInstance>()
  const pickedFile = ref<File | null>(null)
  const uploadMode = ref<'file' | 'text' | ''>('')
  const acceptAttr = kbUploadAcceptAttr()
  const uploadForm = reactive({
    segmentType: 'paragraph',
    segmentLength: 800,
    segmentOverlap: 80
  })
  const overlapMax = computed(() => kbOverlapMax(uploadForm.segmentLength))
  // 分段长度调小后，已经填好的重叠跟着收到新的上限内
  watch(overlapMax, (max) => {
    if (uploadForm.segmentOverlap > max) uploadForm.segmentOverlap = max
  })

  function formatBytes(n: number) {
    if (!Number.isFinite(n) || n < 0) return '-'
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
    return `${(n / (1024 * 1024)).toFixed(1)} MB`
  }

  async function loadKb() {
    kb.value = await fetchAiKnowledgeDetail(kbId.value)
  }

  /** 首次进入静默探测：报错或空都算不存在，不再弹 toast 后照常渲染假页面 */
  async function probeKb(): Promise<boolean> {
    try {
      kb.value = await fetchAiKnowledgeDetail(kbId.value, { showErrorMessage: false })
    } catch {
      kb.value = null
    }
    return !!kb.value?.id
  }

  async function fetchAssets(): Promise<KbAssetItem[]> {
    const res = await fetchKbAssetPage({ knowledgeId: kbId.value })
    const list = Array.isArray(res) ? res : (res?.records ?? [])
    return list.flatMap((asset) => (asset.id == null ? [] : [{ ...asset, id: asset.id }]))
  }

  async function loadSegs() {
    segLoading.value = true
    try {
      const params: Record<string, string> = { knowledgeId: kbId.value }
      if (segAssetId.value) params.assetId = segAssetId.value
      const res = await fetchKbSegmentPage(params)
      const list = Array.isArray(res) ? res : (res?.records ?? [])
      const valid = list.flatMap((item) =>
        item.id == null
          ? []
          : [
              {
                ...item,
                id: item.id,
                content: item.content ?? '',
                enabled: item.enabled ?? 0
              }
            ]
      )
      segTotal.value = valid.length
      const start = (segPage.value - 1) * segSize.value
      segments.value = valid.slice(start, start + segSize.value)
    } finally {
      segLoading.value = false
    }
  }

  function onSegAssetChange() {
    segPage.value = 1
    void loadSegs()
  }

  function viewSegs(row: KbAssetItem) {
    segAssetId.value = row?.id != null ? String(row.id) : ''
    tab.value = 'segment'
    segPage.value = 1
    void loadSegs()
  }

  async function loadVecStats() {
    vecLoading.value = true
    try {
      const s = await fetchKbVectorStats(kbId.value)
      Object.assign(vecStats, {
        total: s?.total ?? 0,
        success: s?.success ?? 0,
        pending: s?.pending ?? 0,
        failed: s?.failed ?? 0
      })
    } finally {
      vecLoading.value = false
    }
  }

  function openUpload() {
    if (!canUpload.value) {
      ElMessage.warning(t('aiKbDetail.noUploadPerm'))
      return
    }
    uploadVisible.value = true
  }

  function resetUpload() {
    uploadRef.value?.clearFiles()
    pickedFile.value = null
    uploadMode.value = ''
    uploading.value = false
    uploadPercent.value = 0
    uploadForm.segmentType = 'paragraph'
    uploadForm.segmentLength = 800
    uploadForm.segmentOverlap = 80
  }

  function warnCheck(reason: 'type' | 'empty' | 'size') {
    if (reason === 'empty') ElMessage.warning(t('aiKbDetail.fileEmpty'))
    else if (reason === 'size') ElMessage.warning(t('aiKbDetail.fileTooLarge'))
    else ElMessage.warning(t('aiKbDetail.onlyDocs'))
  }

  function applyPicked(raw: File) {
    const check = checkKbUploadFile(raw)
    if (!check.ok) {
      warnCheck(check.reason)
      uploadRef.value?.clearFiles()
      pickedFile.value = null
      uploadMode.value = ''
      return false
    }
    pickedFile.value = raw
    uploadMode.value = check.mode
    if (check.mode === 'text' && (check.ext === '.md' || check.ext === '.markdown')) {
      uploadForm.segmentType = 'markdown'
      uploadForm.segmentLength = 800
    } else {
      uploadForm.segmentType = 'paragraph'
      uploadForm.segmentLength = check.mode === 'file' ? 800 : 500
    }
    return true
  }

  const handleFileChange = (uploadFile: UploadFile): void => {
    const raw = uploadFile.raw
    if (!raw || !applyPicked(raw)) return
  }

  const handleFileRemove = (): void => {
    pickedFile.value = null
    uploadMode.value = ''
  }

  const handleFileExceed = (files: File[]): void => {
    uploadRef.value?.clearFiles()
    const raw = files[0] as UploadRawFile
    if (!applyPicked(raw)) return
    uploadRef.value?.handleStart(raw)
  }

  async function doUpload() {
    if (uploading.value) return
    if (!pickedFile.value || !uploadMode.value) {
      ElMessage.warning(t('aiKbDetail.pickFile'))
      return
    }
    if (!canUpload.value) {
      ElMessage.warning(t('aiKbDetail.noUploadPerm'))
      return
    }
    uploading.value = true
    uploadPercent.value = 0
    try {
      let r: KbAssetResult
      if (uploadMode.value === 'file') {
        const form = new FormData()
        form.append('knowledgeId', kbId.value)
        form.append('file', pickedFile.value)
        form.append('segmentType', uploadForm.segmentType)
        form.append('segmentLength', String(uploadForm.segmentLength))
        form.append('segmentOverlap', String(uploadForm.segmentOverlap))
        r = await fetchUploadKbAssetFile(form, {
          onUploadProgress: (e) => {
            const total = e.total && e.total > 0 ? e.total : pickedFile.value?.size || 0
            if (total > 0) {
              uploadPercent.value = Math.min(99, Math.round((e.loaded / total) * 100))
            }
          }
        })
        uploadPercent.value = 100
      } else {
        const contentText = await pickedFile.value.text()
        if (!contentText.trim()) {
          ElMessage.warning(t('aiKbDetail.fileEmpty'))
          return
        }
        uploadPercent.value = 30
        r = await fetchUploadKbAsset({
          knowledgeId: kbId.value,
          fileName: pickedFile.value.name,
          fileType: uploadForm.segmentType === 'markdown' ? 'markdown' : 'text',
          contentText,
          segmentType: uploadForm.segmentType,
          segmentLength: uploadForm.segmentLength,
          segmentOverlap: uploadForm.segmentOverlap
        })
        uploadPercent.value = 100
      }
      showNotice(kbUploadNotice(r, t))
      uploadVisible.value = false
      await Promise.all([loadAssets(), loadSegs(), loadVecStats(), loadKb()])
    } catch {
      /* The HTTP layer reports upload failures. */
    } finally {
      uploading.value = false
    }
  }

  function retrievalModeLabel(mode?: string) {
    if (mode === 'vector') return t('aiKbList.modeVector')
    if (mode === 'keyword') return t('aiKbList.modeKeyword')
    return t('aiKbList.modeHybrid')
  }

  async function reseg(row: KbAssetItem) {
    if (retrying.value) return
    if (classifyAssetStatus(row.vectorStatus) === 'failed') {
      await retryAsset(row)
      return
    }
    try {
      await ElMessageBox.confirm(
        t('aiKbDetail.resegConfirm', { name: row.fileName }),
        t('aiKbDetail.reseg')
      )
    } catch {
      return
    }
    try {
      const r = await fetchResegmentKbAsset(row.id)
      showNotice(kbResegNotice(r, t))
      await Promise.all([loadAssets(), loadSegs(), loadVecStats()])
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function rmAsset(row: KbAssetItem) {
    try {
      await ElMessageBox.confirm(
        t('aiKbDetail.removeConfirm', { name: row.fileName }),
        t('aiKbDetail.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveKbAsset(row.id)
      await Promise.all([loadAssets(), loadSegs(), loadVecStats(), loadKb()])
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function editSeg(row: Segment) {
    let value: string
    try {
      const res = await ElMessageBox.prompt(
        t('aiKbDetail.editSegPrompt'),
        t('aiKbDetail.tabSegments'),
        {
          inputValue: row.content,
          inputType: 'textarea',
          customClass: 'kb-seg-edit',
          inputValidator: (text: string) => {
            const problem = checkKbSegmentContent(text, row.content)
            if (problem === 'empty') return t('aiKbDetail.segContentEmpty')
            if (problem === 'tooLong') {
              return t('aiKbDetail.segContentTooLong', {
                max: kbSegmentContentLimit(row.content),
                n: (text || '').trim().length
              })
            }
            return true
          }
        }
      )
      value = res.value
    } catch {
      return
    }
    try {
      const saved = await fetchSaveKbSegment({ id: row.id, content: value })
      showNotice(kbSegmentSavedNotice(saved, t))
      await Promise.all([loadAssets(), loadSegs(), loadVecStats()])
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function toggleSeg(row: Segment, enabled: boolean) {
    const prev = row.enabled
    try {
      await fetchStatusKbSegment({ id: row.id, enabled: enabled ? 1 : 0 })
      row.enabled = enabled ? 1 : 0
    } catch {
      row.enabled = enabled ? 0 : 1
      await nextTick()
      row.enabled = prev
    }
  }

  async function vec(act: 'start' | 'rebuild') {
    if (vecActing.value || vecLoading.value) return
    if (act === 'rebuild') {
      try {
        await ElMessageBox.confirm(t('aiKbDetail.rebuildConfirm'), t('aiKbDetail.vecRebuild'))
      } catch {
        return
      }
    }
    if (vecActing.value) return
    vecActing.value = act
    try {
      const fn = act === 'start' ? fetchKbVectorStart : fetchKbVectorRebuild
      const r = await fn({ knowledgeId: kbId.value })
      showNotice(kbVectorizeNotice(act, r, t))
      await Promise.all([loadAssets(), loadSegs(), loadVecStats()])
    } catch (e) {
      ElMessage.error(e instanceof Error && e.message ? e.message : t('aiKbDetail.vecFailed'))
    } finally {
      vecActing.value = ''
    }
  }

  async function runHit() {
    if (hitting.value) return
    if (!hitQuery.value.trim()) {
      ElMessage.warning(t('aiKbDetail.enterQuestion'))
      return
    }
    hitting.value = true
    const query = hitQuery.value.trim()
    const start = performance.now()
    try {
      const r = await fetchKbHitTest({
        knowledgeId: kbId.value,
        query,
        topK: hitTopK.value
      })
      const hits = Array.isArray(r) ? r : r?.hits || r?.records || []
      hitResults.value = hits.map((hit) => ({
        ...hit,
        content: hit.content ?? '',
        score: Number(hit.score)
      }))
      activeHitQuery.value = query
      if (!hitResults.value.length) {
        ElMessage.warning(t('aiKbDetail.noHitTip'))
      }
    } catch {
      // 报错（比如知识库已停用）由请求层提示；这里把上一次的结果清掉，免得看起来像这次命中的
      hitResults.value = []
      activeHitQuery.value = ''
    } finally {
      hitElapsedMs.value = Math.round(performance.now() - start)
      hitting.value = false
    }
  }

  watch(tab, (tName) => {
    if (tName === 'asset') void loadAssets()
    if (tName === 'segment') void loadSegs()
    if (tName === 'vector') void loadVecStats()
  })

  onMounted(async () => {
    if (!(await probeKb())) {
      notFound.value = true
      return
    }
    resetRecall()
    await loadAssets()
  })
</script>

<style scoped>
  .hd {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    margin-bottom: 12px;
  }

  .hd-main h3 {
    margin: 0;
    font-size: 16px;
  }

  :deep(.retry-history) {
    display: block;
    color: var(--el-text-color-secondary);
  }

  .hd-main {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .hd-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .hd-desc {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button),
  :deep(.ops .el-button + .el-button) {
    margin-left: 0;
  }

  :deep(.ops) {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }

  @media (width <= 640px) {
    .toolbar :deep(.el-select) {
      max-width: 100%;
    }

    .hd {
      gap: 8px;
    }

    .hd-meta {
      gap: 6px;
    }
  }

  .hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .overlap-hint {
    display: block;
    width: 100%;
    margin-top: 4px;
  }

  :deep(.kb-fail-reason) {
    font-size: 12px;
    color: var(--el-color-danger);
  }
</style>
