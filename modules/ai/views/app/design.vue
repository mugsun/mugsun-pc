<template>
  <div class="art-full-height design">
    <div class="toolbar">
      <ElButton data-gate-ignore="shell" @click="$router.back()">{{
        $t('aiAppDesign.back')
      }}</ElButton>
      <h3 :title="app?.name || $t('aiAppDesign.titleFallback')">
        <span class="toolbar-title-text">{{ app?.name || $t('aiAppDesign.titleFallback') }}</span>
        <ElTag v-if="app?.appType" size="small" effect="light">{{
          appTypeLabel(app.appType)
        }}</ElTag>
      </h3>
      <ElTag v-if="dirty" type="warning">{{ $t('reliability.unsaved') }}</ElTag>
      <div class="toolbar-actions">
        <ElButton
          v-if="app?.appType !== 'chat'"
          data-gate-action="query"
          :disabled="!canSubmit"
          :aria-expanded="diagnosticsOpen"
          @click="preflight"
        >
          {{ t('c5AiStudio.workflow.validate') }}
          <ElTag size="small" type="danger">{{ report.errorCount }}</ElTag>
          <ElTag size="small" type="warning">{{ report.warningCount }}</ElTag>
        </ElButton>
        <ElButton data-gate-ignore="shell" :disabled="!ready || !past.length" @click="undo">{{
          $t('reliability.undo')
        }}</ElButton>
        <ElButton data-gate-ignore="shell" :disabled="!ready || !future.length" @click="redo">{{
          $t('reliability.redo')
        }}</ElButton>
        <ElButton data-gate-action="export" :disabled="!ready && !rawDsl" @click="exportDsl"
          ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
            $t('aiAppDesign.exportDsl')
          }}</ElButton
        >
        <ElButton data-gate-action="edit" :disabled="!canSubmit" @click="share">{{
          $t('aiAppDesign.share')
        }}</ElButton>
        <ElButton data-gate-action="edit" :loading="running" :disabled="!canSubmit" @click="run">{{
          $t('aiAppDesign.run')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="saving"
          :disabled="!canSubmit"
          @click="save"
          >{{ $t('aiAppDesign.save') }}</ElButton
        >
      </div>
    </div>
    <ElAlert
      v-if="mockOn"
      class="mock-hint"
      type="info"
      :closable="false"
      :title="$t('aiAppDesign.mockHint')"
      show-icon
    />

    <ElAlert v-if="draft" type="warning" :closable="false" :title="$t('reliability.draft')">
      <ElButton data-gate-ignore="shell" @click="recover(draft)">{{
        $t('reliability.restore')
      }}</ElButton>
      <ElButton data-gate-ignore="shell" @click="discardDraft">{{
        $t('reliability.discard')
      }}</ElButton>
    </ElAlert>
    <ElAlert
      v-if="loadFailed"
      type="error"
      :closable="false"
      :title="$t('common.session.loadFailed')"
    >
      <ElButton data-gate-action="query" @click="load">{{ $t('common.session.retry') }}</ElButton>
    </ElAlert>
    <WorkflowDslRepair v-else-if="!ready && rawDsl" v-model="repairText" @recover="recover" />
    <ElSkeleton v-else-if="!ready" animated />
    <!-- 对话助手形态 -->
    <WorkflowChatForm v-else-if="app?.appType === 'chat'" v-model="chat" :inert="!!draft" />

    <!-- 工作流 / 文本 / 对话流程 -->
    <div
      v-else
      class="flow-layout"
      :inert="!!draft"
      :class="{ 'is-props-collapsed': !showProps, 'is-narrow': isNarrow }"
    >
      <div v-if="isNarrow" class="flow-mobile-bar">
        <ElButton
          data-gate-action="query"
          size="small"
          :type="paletteOpen ? 'primary' : 'default'"
          :plain="paletteOpen"
          @click="togglePalette"
        >
          <ArtSvgIcon icon="ri:apps-2-line" class="btn-icon" />{{ $t('aiAppDesign.groupFlow') }}
        </ElButton>
        <ElButton
          data-gate-action="query"
          size="small"
          :type="propsOpen ? 'primary' : 'default'"
          :plain="propsOpen"
          @click="toggleProps"
        >
          <ArtSvgIcon icon="ri:settings-3-line" class="btn-icon" />{{ $t('aiAppDesign.nodeProps') }}
        </ElButton>
      </div>
      <WorkflowPalette v-show="!isNarrow || paletteOpen" @append="appendNode" />
      <div ref="canvasRef" class="canvas" @drop="onDrop" @dragover.prevent>
        <VueFlow
          id="ai-app-design-flow"
          v-model:nodes="nodes"
          v-model:edges="edges"
          fit-view-on-init
          :default-viewport="{ zoom: 0.9 }"
          @node-click="onNodeClick"
          @connect="onConnect"
          @pane-click="selected = null"
        >
          <template #node-custom="{ data, id }">
            <div class="flow-node" :class="[{ active: selected?.id === id }, nodeStatus.get(id)]">
              <span v-if="nodeStatus.has(id)" class="node-flag" aria-hidden="true">!</span>
              <Handle type="target" :position="Position.Left" />
              <div class="n-type">{{ nodeSubLabel(data) }}</div>
              <div class="n-label">{{ displayLabel(data.type, data.label, t) }}</div>
              <Handle type="source" :position="Position.Right" />
            </div>
          </template>
        </VueFlow>
        <WorkflowDiagnostics
          v-if="diagnosticsOpen"
          :issues="report.issues"
          @focus="focusDiagnosticNode"
          @close="diagnosticsOpen = false"
        />
        <div class="canvas-controls">
          <button type="button" class="canvas-ctrl-btn" aria-label="Zoom out" @click="onZoomOut">
            <span>−</span>
          </button>
          <span class="canvas-ctrl-zoom tabular-nums">{{ zoomPercent }}%</span>
          <button type="button" class="canvas-ctrl-btn" aria-label="Zoom in" @click="onZoomIn">
            <ArtSvgIcon icon="ri:add-line" />
          </button>
          <button type="button" class="canvas-ctrl-btn" aria-label="Fit view" @click="onFitView">
            <ArtSvgIcon icon="ri:fullscreen-line" />
          </button>
        </div>
      </div>
      <WorkflowNodeProperties
        v-show="showProps"
        v-model:selected="selected"
        :nodes="nodes"
        :closable="isCompactDesktop || isNarrow"
        @close="closeProps"
        @remove="removeSelected"
      />
    </div>
    <WorkflowRunResult :control-outputs="controlOutputs" :run-result="runResult" />
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useUserStore } from '@/store/modules/user'
  import { useWorkflowDraft } from './useWorkflowDraft'
  import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'

  import { VueFlow, Handle, Position, useVueFlow } from '@vue-flow/core'
  import '@vue-flow/core/dist/style.css'
  import '@vue-flow/core/dist/theme-default.css'

  import { fetchAiAppDetail, fetchSaveAiAppDsl, fetchShareAiApp } from '../../api'
  import { displayLabel } from './flowNodes'
  import { validateWorkflowGraph, type WorkflowDiagnosticIssue } from './validateWorkflowGraph'
  import WorkflowDiagnostics from './components/WorkflowDiagnostics.vue'
  import { chatConfig, useWorkflowDsl } from './workflowDsl'
  import { useWorkflowGraph } from './useWorkflowGraph'
  import { useWorkflowRun } from './useWorkflowRun'
  import WorkflowChatForm from './components/WorkflowChatForm.vue'
  import WorkflowDslRepair from './components/WorkflowDslRepair.vue'
  import WorkflowNodeProperties from './components/WorkflowNodeProperties.vue'
  import WorkflowPalette from './components/WorkflowPalette.vue'
  import WorkflowRunResult from './components/WorkflowRunResult.vue'

  defineOptions({ name: 'AiAppDesign' })
  const { t } = useI18n()
  const { viewport, zoomIn, zoomOut, fitView } = useVueFlow('ai-app-design-flow')
  const zoomPercent = computed(() => Math.round((viewport.value?.zoom ?? 0.9) * 100))
  const { width: viewportWidth } = useWindowSize()
  const isCompactDesktop = computed(() => viewportWidth.value <= 1360)
  const isNarrow = computed(() => viewportWidth.value <= 768)
  const paletteOpen = ref(true)
  const propsOpen = ref(false)
  const canvasRef = ref<HTMLElement | null>(null)
  let fitTimer: ReturnType<typeof setTimeout> | null = null
  let canvasObserver: ResizeObserver | null = null
  let lastCanvasSize = { w: 0, h: 0 }

  function scheduleFitView(delay = 80) {
    if (fitTimer) clearTimeout(fitTimer)
    fitTimer = setTimeout(() => {
      fitTimer = null
      if (!nodes.value.length) return
      if (diagnosticsOpen.value && selected.value) {
        void fitView({ nodes: [selected.value.id], maxZoom: 1, duration: 150 })
        return
      }
      void fitView({ padding: 0.22, duration: 150 })
    }, delay)
  }

  function togglePalette() {
    paletteOpen.value = !paletteOpen.value
    if (paletteOpen.value && isNarrow.value) propsOpen.value = false
  }

  function toggleProps() {
    propsOpen.value = !propsOpen.value
    if (propsOpen.value && isNarrow.value) paletteOpen.value = false
  }

  function closeProps() {
    propsOpen.value = false
    selected.value = null
  }

  function onZoomIn() {
    void zoomIn({ duration: 150 })
  }

  function onZoomOut() {
    void zoomOut({ duration: 150 })
  }

  function onFitView() {
    void fitView({ padding: 0.25, duration: 200 })
  }

  function appTypeLabel(type?: string): string {
    const map: Record<string, string> = {
      workflow: t('aiAppList.typeWorkflow'),
      text: t('aiAppList.typeText'),
      chat: t('aiAppList.typeChat'),
      chatflow: t('aiAppList.typeChatflow')
    }
    return (type && map[type]) || type || ''
  }

  const route = useRoute()
  const appId = computed(() => route.params.id as string)

  const app = ref<{ name?: string; appType?: string } | null>(null)
  const { nodes, edges, selected, chat, buildDsl, loadDsl } = useWorkflowDsl(
    () => app.value?.appType === 'chat'
  )
  const { nodeSubLabel, appendNode, onDrop, onConnect, onNodeClick, removeSelected } =
    useWorkflowGraph({ nodes, edges, selected })
  const {
    running,
    runResult,
    controlOutputs,
    mockOn,
    run: execute
  } = useWorkflowRun(appId, buildDsl)
  const diagnosticsOpen = ref(false)
  const report = computed(() =>
    validateWorkflowGraph(
      nodes.value,
      edges.value,
      (node) => displayLabel(node.data?.type, node.data?.label, t) || node.id
    )
  )
  const nodeStatus = computed(() => {
    const status = new Map<string, string>()
    for (const { nodeId, severity } of report.value.issues) {
      if (nodeId && status.get(nodeId) !== 'has-error') status.set(nodeId, 'has-' + severity)
    }
    return status
  })

  function focusDiagnosticNode(issue: WorkflowDiagnosticIssue) {
    const node = nodes.value.find((item) => item.id === issue.nodeId)
    if (!node) return
    selected.value = node
    if (isCompactDesktop.value || isNarrow.value) propsOpen.value = true
    void nextTick(() => fitView({ nodes: [node.id], maxZoom: 1, duration: 180 }))
  }

  function preflight() {
    if (app.value?.appType === 'chat') return true
    const { issues, errorCount, warningCount, hasBlockingErrors } = report.value
    diagnosticsOpen.value = true
    if (!hasBlockingErrors) return true
    const first = issues.find((issue) => issue.severity === 'error' && issue.nodeId)
    if (first) focusDiagnosticNode(first)
    ElMessage.warning(t('c5AiStudio.workflow.blocked', { errorCount, warningCount }))
    return false
  }

  async function run() {
    if (!canSubmit.value || running.value || !preflight()) return
    const seq = loadSeq
    const title = t('aiAppDesign.run')
    try {
      if (app.value?.appType !== 'chat' && report.value.warningCount) {
        await ElMessageBox.confirm(
          t('c5AiStudio.workflow.runWarnings', {
            count: report.value.warningCount
          }),
          title,
          { type: 'warning' }
        )
      }
      if (seq !== loadSeq) return
      if (dirty.value && !mockOn) {
        await ElMessageBox.confirm(t('c5AiStudio.workflow.runDirty'), title, { type: 'warning' })
      }
    } catch {
      return
    }
    if (seq === loadSeq && canSubmit.value && !running.value) await execute()
  }
  const showProps = computed(() =>
    isNarrow.value ? propsOpen.value : !isCompactDesktop.value || Boolean(selected.value)
  )

  watch(
    isNarrow,
    (narrow) => {
      paletteOpen.value = !narrow
      if (narrow) propsOpen.value = false
      scheduleFitView(100)
    },
    { immediate: true }
  )

  watch(selected, (node) => {
    if (isNarrow.value && node) {
      paletteOpen.value = false
      propsOpen.value = true
    }
  })

  watch(showProps, () => {
    scheduleFitView(100)
  })

  watch(canvasRef, (el) => {
    canvasObserver?.disconnect()
    canvasObserver = null
    lastCanvasSize = { w: 0, h: 0 }
    if (!el || typeof ResizeObserver === 'undefined') return
    canvasObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || rect.width <= 0 || rect.height <= 0) return
      const w = Math.round(rect.width)
      const h = Math.round(rect.height)
      if (Math.abs(w - lastCanvasSize.w) <= 4 && Math.abs(h - lastCanvasSize.h) <= 4) return
      lastCanvasSize = { w, h }
      scheduleFitView(80)
    })
    canvasObserver.observe(el)
  })

  onBeforeUnmount(() => {
    if (fitTimer) clearTimeout(fitTimer)
    canvasObserver?.disconnect()
    canvasObserver = null
  })
  const saving = ref(false)
  const rawDsl = ref('')
  const repairText = ref('')
  const loadFailed = ref(false)
  const loadedAppId = ref<string>()
  const user = useUserStore()
  const {
    ready,
    dirty,
    draft,
    past,
    future,
    undo,
    redo,
    detach,
    initialize,
    markSaved,
    restore,
    discardDraft
  } = useWorkflowDraft(buildDsl, loadDsl)
  const canSubmit = computed(
    () => ready.value && !draft.value && !!loadedAppId.value && loadedAppId.value === appId.value
  )
  function recover(text: string) {
    if (!restore(text)) ElMessage.warning(t('aiAppDesign.dslParseFailed'))
    else scheduleFitView(120)
  }
  async function confirmLeave() {
    if (!dirty.value) return true
    try {
      await ElMessageBox.confirm(t('reliability.leave'), t('reliability.unsaved'), {
        type: 'warning'
      })
      return true
    } catch {
      return false
    }
  }
  onBeforeRouteLeave(confirmLeave)
  onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || confirmLeave())
  let loadSeq = 0
  onBeforeUnmount(() => {
    loadSeq++
  })

  async function load() {
    const seq = ++loadSeq
    diagnosticsOpen.value = false
    const id = appId.value
    detach()
    loadedAppId.value = undefined
    app.value = null
    rawDsl.value = ''
    repairText.value = ''
    loadFailed.value = false
    saving.value = false
    try {
      const d = await fetchAiAppDetail(id)
      if (seq !== loadSeq || id !== appId.value) return
      if (!d || (d.id != null && String(d.id) !== id)) {
        loadFailed.value = true
        return
      }
      app.value = d
      selected.value = null
      nodes.value = []
      edges.value = []
      chat.value = chatConfig()
      rawDsl.value = d.dsl || d.dslJson || ''
      repairText.value = rawDsl.value
      const info = user.info as { userId?: string | number; tenantId?: string | number }
      const key = JSON.stringify(['ai-workflow', info.tenantId, info.userId, id])
      initialize(key, !rawDsl.value || loadDsl(rawDsl.value))
      loadedAppId.value = id
    } catch {
      if (seq === loadSeq) {
        detach()
        loadFailed.value = true
      }
      return
    }
    await nextTick()
    scheduleFitView(120)
  }

  async function save() {
    if (!canSubmit.value || saving.value) return
    const seq = loadSeq
    if (!preflight()) return
    saving.value = true
    try {
      const snapshot = buildDsl()
      await fetchSaveAiAppDsl({ id: appId.value, dsl: snapshot, dslJson: snapshot })
      if (seq !== loadSeq) return
      markSaved(snapshot)
      ElMessage.success(t('aiAppDesign.saved'))
    } catch (e) {
      ElMessage.error((e as { message?: string } | null)?.message || t('aiAppDesign.saveFailed'))
    } finally {
      if (seq === loadSeq) saving.value = false
    }
  }

  async function share() {
    await fetchShareAiApp({ id: appId.value, enable: true })
    ElMessage.success(t('aiAppDesign.shareOk'))
  }

  function exportDsl() {
    const blob = new Blob([ready.value ? buildDsl() : rawDsl.value], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ai-app-${appId.value}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 0)
  }

  onMounted(load)
  watch(appId, () => {
    if (appId.value) void load()
  })
</script>

<style scoped>
  .toolbar-actions .el-tag {
    margin-left: 4px;
  }

  .canvas .flow-node.has-error {
    --issue-color: var(--el-color-danger);

    border-color: var(--issue-color);
  }

  .canvas .flow-node.has-warning {
    --issue-color: var(--el-color-warning);

    border-color: var(--issue-color);
  }

  .node-flag {
    position: absolute;
    top: -8px;
    right: -8px;
    width: 18px;
    line-height: 18px;
    color: var(--el-color-white);
    text-align: center;
    background: var(--issue-color);
    border-radius: 50%;
  }

  .design {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 10px;
    align-items: center;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .toolbar h3 {
    display: flex;
    flex: 1;
    gap: 8px;
    align-items: center;
    min-width: 140px;
    margin: 0;
    font-size: 16px;
  }

  .toolbar-title-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .mock-hint {
    margin: 0;
  }

  .flow-layout {
    display: grid;
    flex: 1;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: minmax(168px, 188px) minmax(280px, 1fr) minmax(260px, 300px);
    gap: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .flow-layout.is-props-collapsed {
    grid-template-columns: minmax(168px, 188px) minmax(0, 1fr);
  }

  .flow-mobile-bar {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
    align-items: center;
    padding: 8px 10px;
    background: var(--art-surface-subtle, var(--el-fill-color-extra-light));
    border-bottom: 1px solid var(--el-border-color);
  }

  .flow-mobile-bar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .canvas {
    position: relative;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background-color: var(--art-surface-subtle, var(--el-fill-color-extra-light));
    background-image: radial-gradient(
      color-mix(in srgb, var(--el-text-color-placeholder) 38%, transparent) 1px,
      transparent 1px
    );
    background-size: 18px 18px;
  }

  .canvas :deep(.vue-flow) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .canvas-controls {
    position: absolute;
    bottom: 12px;
    left: 12px;
    z-index: 5;
    display: inline-flex;
    gap: 2px;
    align-items: center;
    padding: 3px 4px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    box-shadow: 0 2px 8px color-mix(in srgb, var(--el-color-black) 10%, transparent);
  }

  .canvas-ctrl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    font-size: 14px;
    color: var(--el-text-color-regular);
    cursor: pointer;
    background: transparent;
    border: none;
    border-radius: 5px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease;
  }

  .canvas-ctrl-btn:hover {
    color: var(--art-primary-text, var(--el-color-primary));
    background: var(--art-hover-color, var(--el-fill-color-light));
  }

  .canvas-ctrl-zoom {
    min-width: 40px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    text-align: center;
    user-select: none;
  }

  .flow-node {
    position: relative;
    min-width: 132px;
    padding: 8px 12px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    box-shadow: 0 2px 6px color-mix(in srgb, var(--el-color-black) 8%, transparent);
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .flow-node.active {
    border-color: var(--art-primary-text, var(--el-color-primary));
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--el-color-primary) 24%, transparent);
  }

  .n-type {
    font-size: 11px;
    font-weight: 500;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .n-label {
    font-size: 13px;
    font-weight: 600;
  }

  @media (width <= 1360px) {
    .flow-layout {
      grid-template-columns: minmax(160px, 180px) minmax(0, 1fr) minmax(240px, 272px);
    }

    .flow-layout.is-props-collapsed {
      grid-template-columns: minmax(160px, 180px) minmax(0, 1fr);
    }
  }

  @media (width <= 768px) {
    .toolbar {
      gap: 6px;
    }

    .toolbar h3 {
      min-width: 120px;
      font-size: 15px;
    }

    .toolbar-actions {
      gap: 6px;
      width: 100%;
    }

    .toolbar-actions :deep(.el-button) {
      padding: 0 10px;
    }

    .flow-layout,
    .flow-layout.is-props-collapsed {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .canvas {
      flex: 1;
      min-height: 320px;
    }
  }
</style>
