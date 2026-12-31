<template>
  <div class="art-full-height kb-detail">
    <AiNotFound
      v-if="notFound"
      :what="$t('aiKbDetail.what')"
      :id="kbId"
      back-path="/ai/knowledge"
      :back-text="$t('aiKbDetail.backToList')"
    />
    <AiLoadError v-else-if="detailFailed && !kb" :loading="detailLoading" @retry="initialize" />
    <ElCard v-else v-loading="!kb && detailLoading" class="art-table-card" shadow="never">
      <KbDetailHeader :kb="kb" :kb-id="kbId" />
      <AiLoadError v-if="detailFailed" :loading="detailLoading" @retry="loadKb" />
      <ElTabs v-if="kb" v-model="tab">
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

          <AiLoadError v-if="assetFailed" :loading="assetLoading" @retry="loadAssets()" />
          <ArtTable
            v-else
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

          <AiLoadError v-if="segFailed" :loading="segLoading" @retry="loadSegs" />
          <ArtTable
            v-else
            :loading="segLoading"
            :data="segments"
            :columns="segCols"
            :pagination="segPager"
            @pagination:size-change="
              (s: number) => {
                segSize = s
                segPage = 1
              }
            "
            @pagination:current-change="(p: number) => (segPage = p)"
          />
        </ElTabPane>

        <ElTabPane :label="$t('aiKbDetail.tabVector')" name="vector">
          <AiLoadError v-if="vecFailed" :loading="vecLoading" @retry="loadVecStats" />
          <KbVectorPanel
            v-else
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
      @closed="afterClosed"
      :before-close="beforeClose"
      :close-on-click-modal="false"
      :show-close="!uploading"
      :close-on-press-escape="!uploading"
    >
      <AiLoadError v-if="uploadFailed" :loading="uploading" @retry="doUpload" />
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
            :precision="0"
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
            :precision="0"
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
        <ElButton data-gate-ignore="shell" :disabled="uploading" @click="cancelUpload">{{
          $t('aiKbDetail.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="import"
          type="primary"
          :loading="uploading"
          :disabled="!pickedFile || !validSettings"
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
  import { computed, h, ref, watch } from 'vue'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import AiLoadError from '../datasource/AiLoadError.vue'
  import KbDetailHeader from './components/KbDetailHeader.vue'
  import KbAssetActions from './components/KbAssetActions.vue'
  import { useKbWorkspace } from './composables/useKbWorkspace'
  import { useKbUpload } from './composables/useKbUpload'
  import { kbAssetColumns, kbStatusTag } from './kbAssetColumns'
  import { classifyAssetStatus, type KbAssetItem } from './composables/useKbAssetOps'
  import KbAssetStatusBar from './components/KbAssetStatusBar.vue'
  import KbVectorPanel from './components/KbVectorPanel.vue'
  import KbRecallWorkbench from './components/KbRecallWorkbench.vue'
  import type { KbRecallHit } from './composables/useKbRecall'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { useRoute } from 'vue-router'
  import { hasPerm } from '@/utils/permission'
  import { fetchKbHitTest, fetchSaveKbSegment } from '../../api'
  import { KB_SEGMENT_EDIT_PERM, kbSegmentColumns, type KbSegmentRow } from './kbSegmentColumns'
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

  const route = useRoute()
  const kbId = computed(() => String(route.params.id || ''))
  const canUpload = computed(() => hasPerm('ai:kb-asset:upload'))
  const canEditSeg = computed(() => hasPerm(KB_SEGMENT_EDIT_PERM))

  const assetCols = computed<ColumnOption<KbAssetItem>[]>(() => [
    ...kbAssetColumns(t, retryHistory),
    {
      prop: 'operation',
      label: t('aiKbDetail.colActions'),
      width: 200,
      fixed: 'right',
      formatter: (row: KbAssetItem) =>
        h(KbAssetActions, {
          loading: retryingIds.has(row.id),
          busy: retrying.value,
          failed: classifyAssetStatus(row.vectorStatus) === 'failed',
          onView: () => viewSegs(row),
          onRetry: () => reseg(row),
          onRemove: () => rmAsset(row)
        })
    }
  ])
  const segLoading = ref(false)
  const {
    kb,
    notFound,
    tab,
    detailLoading,
    detailFailed,
    loadKb,
    capture,
    refresh,
    retrying,
    retryingIds,
    retryHistory,
    retryAllFailed,
    batchRetryProgress,
    reseg,
    rmAsset,
    assetFilter,
    assetCounts,
    assetLoading,
    assetFailed,
    allAssets,
    assets,
    assetPager,
    assetPage,
    assetSize,
    polling,
    loadAssets,
    segPage,
    segSize,
    segAssetId,
    segPager,
    segFailed,
    segments,
    segTotal,
    onSegAssetChange,
    loadSegs,
    viewSegs,
    toggleSeg,
    vecStats,
    vecLoading,
    vecFailed,
    vecActing,
    vec,
    loadVecStats
  } = useKbWorkspace(
    kbId,
    segLoading,
    (r) => showNotice(kbResegNotice(r, t)),
    (act, r) => showNotice(kbVectorizeNotice(act, r, t))
  )

  const segCols = computed<ColumnOption<KbSegmentRow>[]>(() =>
    kbSegmentColumns({
      t,
      canEdit: canEditSeg.value,
      statusTag: (status) => kbStatusTag(t, status),
      onToggle: (row, on) => void toggleSeg(row, on),
      onEdit: (row) => editSeg(row)
    })
  )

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

  const {
    uploadVisible,
    uploading,
    uploadFailed,
    uploadPercent,
    uploadRef,
    pickedFile,
    acceptAttr,
    uploadForm,
    validSettings,
    beforeClose,
    cancelUpload,
    afterClosed,
    openUpload,
    resetUpload,
    handleFileChange,
    handleFileRemove,
    handleFileExceed,
    doUpload,
    formatBytes
  } = useKbUpload(kbId, canUpload, (r) => {
    showNotice(kbUploadNotice(r, t))
    void refresh()
  })
  const overlapMax = computed(() => kbOverlapMax(uploadForm.segmentLength))
  // 分段长度调小后，已经填好的重叠跟着收到新的上限内
  watch(overlapMax, (max) => {
    if (uploadForm.segmentOverlap > max) uploadForm.segmentOverlap = max
  })

  async function editSeg(row: KbSegmentRow) {
    const current = capture()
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
      if (!current() || !canEditSeg.value) return
      const saved = await fetchSaveKbSegment({ id: row.id, content: value })
      if (!current()) return
      showNotice(kbSegmentSavedNotice(saved, t))
      await refresh()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }

  async function runHit() {
    if (hitting.value) return
    if (!hitQuery.value.trim()) {
      ElMessage.warning(t('aiKbDetail.enterQuestion'))
      return
    }
    const current = capture()
    hitting.value = true
    const query = hitQuery.value.trim()
    const start = performance.now()
    try {
      const r = await fetchKbHitTest({
        knowledgeId: kbId.value,
        query,
        topK: hitTopK.value
      })
      if (!current()) return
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
      if (!current()) return
      // 报错（比如知识库已停用）由请求层提示；这里把上一次的结果清掉，免得看起来像这次命中的
      hitResults.value = []
      activeHitQuery.value = ''
    } finally {
      if (current()) {
        hitElapsedMs.value = Math.round(performance.now() - start)
        hitting.value = false
      }
    }
  }

  watch(tab, (tName) => {
    if (!kb.value) return
    if (tName === 'asset') void loadAssets()
    if (tName === 'vector') void loadVecStats()
  })

  async function initialize() {
    hitQuery.value = activeHitQuery.value = ''
    hitResults.value = []
    hitElapsedMs.value = 0
    hitting.value = false
    const current = capture()
    if (!kbId.value) {
      notFound.value = true
      return
    }
    await loadKb()
    if (!current() || !kb.value || notFound.value) return
    resetRecall()
    await loadAssets()
  }
  watch(
    notFound,
    (missing) => {
      if (missing) resetUpload()
    },
    { flush: 'sync' }
  )
  watch(kbId, initialize, { immediate: true, flush: 'sync' })
</script>
<style scoped>
  :deep(.retry-history) {
    display: block;
    color: var(--el-text-color-secondary);
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  @media (width <= 640px) {
    .toolbar :deep(.el-select) {
      max-width: 100%;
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
