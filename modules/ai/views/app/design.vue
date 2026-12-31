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
    <section v-else-if="!ready && rawDsl">
      <ElAlert :title="$t('aiAppDesign.dslParseFailed')" type="warning" :closable="false" />
      <ElInput
        v-model="repairText"
        type="textarea"
        :rows="8"
        :aria-label="$t('reliability.repair')"
      />
      <ElButton data-gate-ignore="shell" @click="recover(repairText)">{{
        $t('reliability.repair')
      }}</ElButton>
    </section>
    <ElSkeleton v-else-if="!ready" animated />
    <!-- 对话助手形态 -->
    <div v-else-if="app?.appType === 'chat'" class="chat-mode" :inert="!!draft">
      <ElForm :model="chat" label-width="auto" class="chat-form">
        <ElFormItem :label="$t('aiAppDesign.temperature')"
          ><ElSlider v-model="chat.temperature" :min="0" :max="2" :step="0.1" show-input
        /></ElFormItem>
        <ElFormItem :label="$t('aiAppDesign.maxTokens')"
          ><ElInputNumber
            v-model="chat.maxTokens"
            :min="1"
            :max="128000"
            controls-position="right"
            class="w-full"
            style="width: 100%"
        /></ElFormItem>
        <ElFormItem label="Top P"
          ><ElSlider v-model="chat.topP" :min="0" :max="1" :step="0.05" show-input
        /></ElFormItem>
        <ElFormItem :label="$t('aiAppDesign.frequencyPenalty')"
          ><ElSlider v-model="chat.frequencyPenalty" :min="-2" :max="2" :step="0.1" show-input
        /></ElFormItem>
        <ElFormItem :label="$t('aiAppDesign.systemPrompt')"
          ><ElInput v-model="chat.systemPrompt" type="textarea" :rows="4"
        /></ElFormItem>
        <ElFormItem :label="$t('aiAppDesign.greeting')"
          ><ElInput v-model="chat.greeting" type="textarea" :rows="2"
        /></ElFormItem>
        <ElFormItem :label="$t('aiAppDesign.presets')">
          <ElSelect
            v-model="chat.presets"
            multiple
            filterable
            allow-create
            default-first-option
            style="width: 100%"
          />
        </ElFormItem>
      </ElForm>
    </div>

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
      <aside v-show="!isNarrow || paletteOpen" class="palette">
        <div v-for="g in groups" :key="g.name" class="group">
          <div class="g-title">{{ g.name }}</div>
          <div class="palette-items">
            <div
              v-for="n in g.nodes"
              :key="n.type"
              class="palette-item"
              draggable="true"
              @dragstart="onDragStart($event, n)"
              @click="appendNode(n)"
            >
              <span>{{ n.label }}</span>
              <ArtSvgIcon icon="ri:add-line" class="palette-item__add" />
            </div>
          </div>
        </div>
      </aside>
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
            <div class="flow-node" :class="{ active: selected?.id === id }">
              <Handle type="target" :position="Position.Left" />
              <div class="n-type">{{ nodeSubLabel(data) }}</div>
              <div class="n-label">{{ displayLabel(data.type, data.label, t) }}</div>
              <Handle type="source" :position="Position.Right" />
            </div>
          </template>
        </VueFlow>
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
      <aside v-show="showProps" class="props">
        <template v-if="selected">
          <div class="props-hd">
            <h4>{{ $t('aiAppDesign.nodeProps') }}</h4>
            <ElButton
              v-if="isCompactDesktop || isNarrow"
              data-gate-ignore="shell"
              link
              size="small"
              @click="closeProps"
            >
              <ArtSvgIcon icon="ri:close-line" class="btn-icon" />{{ $t('aiForm.close') }}
            </ElButton>
          </div>
          <ElForm label-width="auto" size="small">
            <ElFormItem :label="$t('aiAppDesign.type')"
              ><ElInput :model-value="displayLabel(selected.data.type, '', t)" disabled
            /></ElFormItem>
            <ElFormItem :label="$t('aiAppDesign.name')"
              ><ElInput
                v-model="selected.data.label"
                :placeholder="displayLabel(selected.data.type, '', t)"
            /></ElFormItem>
            <ElFormItem v-if="hasField('prompt')" :label="$t('aiAppDesign.prompt')">
              <ElInput v-model="selected.data.prompt" type="textarea" :rows="4" />
            </ElFormItem>
            <ElFormItem v-if="hasField('text')" :label="$t('aiAppDesign.template')">
              <ElInput v-model="selected.data.text" type="textarea" :rows="4" />
            </ElFormItem>
            <ElFormItem v-if="hasField('url')" label="URL">
              <ElInput v-model="selected.data.url" />
            </ElFormItem>
            <ElFormItem v-if="hasField('sql')" label="SQL">
              <ElInput
                v-model="selected.data.sql"
                type="textarea"
                :rows="4"
                :placeholder="$t('aiAppDesign.sqlPlaceholder')"
              />
            </ElFormItem>
            <ElFormItem v-if="hasField('knowledgeId')" :label="$t('aiAppDesign.knowledge')">
              <ElInput
                v-model="selected.data.knowledgeId"
                :placeholder="$t('aiAppDesign.knowledgeIdPlaceholder')"
              />
            </ElFormItem>
            <ElFormItem v-if="hasField('expression')" :label="$t('aiAppDesign.expression')">
              <ElInput v-model="selected.data.expression" />
            </ElFormItem>
            <ElFormItem v-if="hasField('value')" :label="$t('aiAppDesign.expected')">
              <ElInput v-model="selected.data.value" />
            </ElFormItem>

            <!-- foreach -->
            <template v-if="selected.data.type === 'foreach'">
              <ElFormItem :label="$t('aiAppDesign.inputPath')" required>
                <ElInput
                  v-model="selected.data.inputPath"
                  :placeholder="$t('aiAppDesign.inputPathPlaceholder')"
                />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.itemVar')">
                <ElInput v-model="selected.data.itemVar" placeholder="item" />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.indexVar')">
                <ElInput v-model="selected.data.indexVar" placeholder="index" />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.maxIterations')">
                <ElInputNumber
                  v-model="selected.data.maxIterations"
                  :min="1"
                  :max="100"
                  controls-position="right"
                  class="w-full"
                  style="width: 100%"
                />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.timeoutMs')">
                <ElInputNumber
                  v-model="selected.data.timeoutMs"
                  :min="1000"
                  :max="300000"
                  :step="1000"
                  controls-position="right"
                  class="w-full"
                  style="width: 100%"
                />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.aggregate')">
                <ElSelect v-model="selected.data.aggregate" style="width: 100%">
                  <ElOption :label="$t('aiAppDesign.aggregateArray')" value="array" />
                  <ElOption :label="$t('aiAppDesign.aggregateLast')" value="last" />
                  <ElOption :label="$t('aiAppDesign.aggregateNone')" value="none" />
                </ElSelect>
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.onItemFailure')">
                <ElSelect v-model="selected.data.onItemFailure" style="width: 100%">
                  <ElOption :label="$t('aiAppDesign.onFailContinue')" value="continue" />
                  <ElOption :label="$t('aiAppDesign.onFailAbort')" value="abort" />
                </ElSelect>
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.bodyNodeIds')">
                <ElSelect
                  :model-value="selected.data.bodyNodeIds || []"
                  multiple
                  filterable
                  style="width: 100%"
                  :placeholder="$t('aiAppDesign.bodyNodeIdsHint')"
                  @update:model-value="onBodyNodeIdsChange"
                >
                  <ElOption
                    v-for="opt in bodyOptions"
                    :key="opt.id"
                    :label="opt.label"
                    :value="opt.id"
                  />
                </ElSelect>
              </ElFormItem>
            </template>

            <!-- parallel -->
            <template v-if="selected.data.type === 'parallel'">
              <ElFormItem :label="$t('aiAppDesign.waitAll')">
                <ElSwitch :model-value="true" disabled />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.onBranchFailure')">
                <ElSelect v-model="selected.data.onBranchFailure" style="width: 100%" disabled>
                  <ElOption :label="$t('aiAppDesign.onFailContinue')" value="continue" />
                </ElSelect>
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.maxBranches')">
                <ElInputNumber
                  v-model="selected.data.maxBranches"
                  :min="2"
                  :max="16"
                  controls-position="right"
                  class="w-full"
                  style="width: 100%"
                />
              </ElFormItem>
              <ElFormItem :label="$t('aiAppDesign.timeoutMs')">
                <ElInputNumber
                  v-model="selected.data.timeoutMs"
                  :min="1000"
                  :max="300000"
                  :step="1000"
                  controls-position="right"
                  class="w-full"
                  style="width: 100%"
                />
              </ElFormItem>
              <div class="branches-block">
                <div class="branches-hd">
                  <span>{{ $t('aiAppDesign.branches') }}</span>
                  <ElButton
                    data-gate-action="edit"
                    link
                    type="primary"
                    size="small"
                    :disabled="
                      (selected.data.branches || []).length >= (selected.data.maxBranches || 8)
                    "
                    @click="addBranch"
                    >{{ $t('aiAppDesign.addBranch') }}</ElButton
                  >
                </div>
                <div
                  v-for="(b, bi) in selected.data.branches || []"
                  :key="b.id || bi"
                  class="branch-card"
                >
                  <div class="branch-row">
                    <ElInput
                      v-model="b.id"
                      size="small"
                      :placeholder="$t('aiAppDesign.branchId')"
                      style="width: 88px"
                    />
                    <ElInput
                      v-model="b.label"
                      size="small"
                      :placeholder="$t('aiAppDesign.branchLabel')"
                    />
                    <ElButton
                      data-gate-action="delete"
                      v-if="(selected.data.branches || []).length > 2"
                      link
                      type="danger"
                      size="small"
                      @click="removeBranch(Number(bi))"
                      >{{ $t('aiAppDesign.removeBranch') }}</ElButton
                    >
                  </div>
                  <ElSelect
                    :model-value="b.bodyNodeIds || []"
                    multiple
                    filterable
                    size="small"
                    style="width: 100%; margin-top: 6px"
                    :placeholder="$t('aiAppDesign.branchBody')"
                    @update:model-value="(v) => onBranchBodyChange(Number(bi), v)"
                  >
                    <ElOption
                      v-for="opt in bodyOptions"
                      :key="opt.id"
                      :label="opt.label"
                      :value="opt.id"
                    />
                  </ElSelect>
                  <ElInput
                    v-model="b.outputVar"
                    size="small"
                    style="margin-top: 6px"
                    :placeholder="$t('aiAppDesign.outputVar')"
                  />
                </div>
              </div>
            </template>

            <ElFormItem
              v-if="selected.data.type !== 'start' && selected.data.type !== 'end'"
              :label="$t('aiAppDesign.outputVar')"
            >
              <ElInput
                v-model="selected.data.outputVar"
                :placeholder="$t('aiAppDesign.optional')"
              />
            </ElFormItem>
            <ElButton
              v-if="selected.data.type !== 'start' && selected.data.type !== 'end'"
              data-gate-action="delete"
              type="danger"
              link
              @click="removeSelected"
              >{{ $t('aiAppDesign.removeNode') }}</ElButton
            >
          </ElForm>
        </template>
        <ArtEmptyState
          scene="empty-ai"
          size="compact"
          v-else
          :description="$t('aiAppDesign.selectNodeHint')"
        />
      </aside>
    </div>

    <div v-if="controlOutputs.length" class="control-detail">
      <h4>{{ $t('aiAppDesign.runControlDetail') }}</h4>
      <div v-for="c in controlOutputs" :key="c.nodeId + c.nodeType" class="control-card">
        <div class="control-hd">
          <ElTag size="small">{{ displayLabel(c.nodeType, '', t) }}</ElTag>
          <span class="cid">{{ c.nodeId }}</span>
          <ElTag v-if="c.truncated" type="warning" size="small">{{
            $t('aiAppDesign.truncated')
          }}</ElTag>
          <ElTag v-if="c.partial" type="warning" size="small">{{
            $t('aiAppDesign.partial')
          }}</ElTag>
        </div>
        <div v-if="c.iterations?.length" class="control-sec">
          <div class="sec-title"
            >{{ $t('aiAppDesign.iterations') }} ({{ c.ranCount ?? c.iterations.length }}/{{
              c.inputCount ?? '?'
            }})</div
          >
          <pre class="art-code-pre mini">{{ JSON.stringify(c.iterations, null, 2) }}</pre>
        </div>
        <div v-if="c.branches?.length" class="control-sec">
          <div class="sec-title">{{ $t('aiAppDesign.parallelBranches') }}</div>
          <pre class="art-code-pre mini">{{ JSON.stringify(c.branches, null, 2) }}</pre>
        </div>
      </div>
    </div>
    <pre v-if="runResult" class="art-code-pre result">{{ runResult }}</pre>
  </div>
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useUserStore } from '@/store/modules/user'
  import { useWorkflowDraft, validDsl } from './useWorkflowDraft'
  import { useRoute, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    VueFlow,
    Handle,
    Position,
    MarkerType,
    useVueFlow,
    type Connection,
    type Edge,
    type Node
  } from '@vue-flow/core'
  import '@vue-flow/core/dist/style.css'
  import '@vue-flow/core/dist/theme-default.css'
  import {
    fetchAiAppDetail,
    fetchAiAppRunDetail,
    fetchRunAiApp,
    fetchSaveAiAppDsl,
    fetchShareAiApp
  } from '../../api'
  import { displayLabel, RUN_SAMPLE_INPUT, withStoredLabel } from './flowNodes'
  import {
    bodyCandidateNodes,
    defaultDataForType,
    extractControlOutputs,
    findLooseFlowNodes,
    isAiFlowControlMockEnabled,
    normalizeControlData,
    syncOrderedIds,
    validateControlNode,
    type ControlNodeOutput,
    type ParallelBranch
  } from './flowControl'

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

  const NODE_GROUP_KEYS: Record<string, string> = {
    start: 'aiAppDesign.groupFlow',
    end: 'aiAppDesign.groupFlow',
    switch: 'aiAppDesign.groupFlow',
    foreach: 'aiAppDesign.groupFlow',
    parallel: 'aiAppDesign.groupFlow',
    llm: 'aiAppDesign.groupAi',
    rag: 'aiAppDesign.groupAi',
    question: 'aiAppDesign.groupAi',
    extract: 'aiAppDesign.groupAi',
    optimize: 'aiAppDesign.groupAi',
    db: 'aiAppDesign.groupData',
    code: 'aiAppDesign.groupData',
    text: 'aiAppDesign.groupData',
    updateVar: 'aiAppDesign.groupData',
    http: 'aiAppDesign.groupTools',
    mcp: 'aiAppDesign.groupTools',
    notice: 'aiAppDesign.groupNotice'
  }

  function nodeSubLabel(data: Record<string, any>): string {
    const type = String(data?.type || '')
    const typeName = displayLabel(type, '', t)
    const shownName = displayLabel(type, data?.label, t)
    if (shownName !== typeName) return typeName
    const groupKey = NODE_GROUP_KEYS[type]
    return groupKey ? t(groupKey) : typeName
  }

  const route = useRoute()
  const appId = computed(() => route.params.id as string)
  const app = ref<any>(null)
  const nodes = ref([]) as Ref<Node[]>
  const edges = ref([]) as Ref<Edge[]>
  const selected = ref(null) as Ref<Node | null>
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
  const running = ref(false)
  const runResult = ref('')
  const controlOutputs = ref<ControlNodeOutput[]>([])
  const mockOn = isAiFlowControlMockEnabled()
  const chatConfig = (values: Record<string, unknown> = {}) => ({
    temperature: 0.7,
    maxTokens: 2000,
    topP: 1,
    frequencyPenalty: 0,
    systemPrompt: '',
    greeting: '',
    presets: [] as string[],
    ...values
  })
  const chat = ref(chatConfig())
  const groups = computed(() => [
    {
      name: t('aiAppDesign.groupFlow'),
      nodes: [
        { type: 'start', label: t('aiAppDesign.nodeStart') },
        { type: 'end', label: t('aiAppDesign.nodeEnd') },
        { type: 'switch', label: t('aiAppDesign.nodeSwitch') },
        { type: 'foreach', label: t('aiAppDesign.nodeForeach') },
        { type: 'parallel', label: t('aiAppDesign.nodeParallel') }
      ]
    },
    {
      name: t('aiAppDesign.groupAi'),
      nodes: [
        { type: 'llm', label: t('aiAppDesign.nodeLlm') },
        { type: 'rag', label: t('aiAppDesign.knowledge') },
        { type: 'question', label: t('aiAppDesign.nodeQuestion') },
        { type: 'extract', label: t('aiAppDesign.nodeExtract') },
        { type: 'optimize', label: t('aiAppDesign.nodeOptimize') }
      ]
    },
    {
      name: t('aiAppDesign.groupData'),
      nodes: [
        { type: 'db', label: t('aiAppDesign.nodeDb') },
        { type: 'code', label: t('aiAppDesign.nodeCode') },
        { type: 'text', label: t('aiAppDesign.nodeText') },
        { type: 'updateVar', label: t('aiAppDesign.nodeUpdateVar') }
      ]
    },
    {
      name: t('aiAppDesign.groupTools'),
      nodes: [
        { type: 'http', label: 'HTTP' },
        { type: 'mcp', label: 'MCP' }
      ]
    },
    {
      name: t('aiAppDesign.groupNotice'),
      nodes: [{ type: 'notice', label: t('aiAppDesign.nodeNotice') }]
    }
  ])

  const fieldMap: Record<string, string[]> = {
    llm: ['prompt'],
    text: ['text'],
    http: ['url'],
    db: ['sql'],
    rag: ['knowledgeId'],
    switch: ['expression', 'value'],
    optimize: ['prompt'],
    extract: ['prompt']
  }

  function hasField(f: string) {
    const type = selected.value?.data?.type
    return !!type && (fieldMap[type] || []).includes(f)
  }

  const bodyOptions = computed(() =>
    bodyCandidateNodes(
      (nodes.value as Array<{ id: string; data?: any }>).map((n) => ({
        id: n.id,
        data: n.data as any
      })),
      selected.value?.id
    ).map((n) => ({
      id: n.id,
      label: `${displayLabel(n.data?.type, n.data?.label, t)} (${n.id})`
    }))
  )

  /** 与 defaultData/normalize 去重：点选时补默认并强制 waitAll */
  function ensureControlDefaults(data: Record<string, any>) {
    const type = String(data?.type || '')
    if (type !== 'foreach' && type !== 'parallel') return
    Object.assign(data, normalizeControlData(type, data))
  }

  function onBodyNodeIdsChange(next: string[]) {
    if (!selected.value || selected.value.data?.type !== 'foreach') return
    selected.value.data.bodyNodeIds = syncOrderedIds(selected.value.data.bodyNodeIds, next)
  }

  function onBranchBodyChange(bi: number, next: string[]) {
    if (!selected.value || selected.value.data?.type !== 'parallel') return
    const branches = selected.value.data.branches as ParallelBranch[]
    if (!branches?.[bi]) return
    branches[bi].bodyNodeIds = syncOrderedIds(branches[bi].bodyNodeIds, next)
  }

  function addBranch() {
    if (!selected.value || selected.value.data?.type !== 'parallel') return
    ensureControlDefaults(selected.value.data)
    const branches = selected.value.data.branches as ParallelBranch[]
    const max = Number(selected.value.data.maxBranches) || 8
    if (branches.length >= max) return
    const n = branches.length + 1
    const id = `b${n}`
    branches.push({ id, label: '', bodyNodeIds: [], outputVar: `branch_${id}` })
  }

  function removeBranch(bi: number) {
    if (!selected.value || selected.value.data?.type !== 'parallel') return
    const branches = selected.value.data.branches as ParallelBranch[]
    if (!branches || branches.length <= 2) return
    branches.splice(bi, 1)
  }

  function onDragStart(e: DragEvent, n: { type: string; label: string }) {
    e.dataTransfer?.setData('application/vueflow', JSON.stringify(n))
  }

  function createFlowNode(n: { type: string; label: string }, position: { x: number; y: number }) {
    // 开始 / 结束只能各有一个
    if (
      (n.type === 'start' || n.type === 'end') &&
      nodes.value.some((x) => x.data?.type === n.type)
    ) {
      ElMessage.warning(t('aiAppDesign.onlyOne', { label: n.label }))
      return
    }
    const id = `${n.type}_${Date.now()}`
    const created: Node = {
      id,
      type: 'custom',
      position,
      data: defaultDataForType(n.type)
    }
    nodes.value.push(created)
    selected.value = created
  }

  function appendNode(n: { type: string; label: string }) {
    const idx = nodes.value.length
    createFlowNode(n, { x: 180 + (idx % 5) * 48, y: 100 + (idx % 5) * 44 })
  }

  function onDrop(e: DragEvent) {
    const raw = e.dataTransfer?.getData('application/vueflow')
    if (!raw) return
    const n = JSON.parse(raw) as { type: string; label: string }
    const bounds = (e.currentTarget as HTMLElement).getBoundingClientRect()
    createFlowNode(n, { x: e.clientX - bounds.left - 60, y: e.clientY - bounds.top - 20 })
  }

  /**
   * 连线：VueFlow 只发 connect 事件、不自动加边，需手动处理并去除自连与重复边。
   */
  function onConnect(c: Connection) {
    if (!c.source || !c.target || c.source === c.target) return
    if (edges.value.some((e) => e.source === c.source && e.target === c.target)) return
    edges.value = [
      ...edges.value,
      {
        id: `e_${c.source}_${c.target}_${Date.now()}`,
        source: c.source,
        target: c.target,
        sourceHandle: c.sourceHandle,
        targetHandle: c.targetHandle,
        markerEnd: MarkerType.ArrowClosed
      }
    ]
  }

  /** 保存前校验：恰好一个开始、一个结束；bodyNodeIds 引用不算孤立 */
  function validateFlow(): string | null {
    const label = (n: Node) => displayLabel(n.data?.type, n.data?.label, t) || n.id
    const starts = nodes.value.filter((n) => n.data?.type === 'start')
    const ends = nodes.value.filter((n) => n.data?.type === 'end')
    if (starts.length !== 1) return t('aiAppDesign.needOneStart', { n: starts.length })
    if (ends.length !== 1) return t('aiAppDesign.needOneEnd', { n: ends.length })
    const flowNodes = nodes.value.map((n) => ({ id: n.id, data: n.data as any }))
    const loose = findLooseFlowNodes(
      flowNodes,
      edges.value.map((e) => ({ source: e.source, target: e.target }))
    )
    if (loose.length) {
      const names = loose.map((n) => label({ id: n.id, data: n.data } as Node)).join(', ')
      return t('aiAppDesign.looseNodes', { names })
    }

    const byId = new Map(flowNodes.map((n) => [n.id, n]))
    for (const n of flowNodes) {
      const err = validateControlNode(n, byId)
      if (err) {
        const detail = t(err.messageKey, err.params ?? {})
        return t('aiAppDesign.controlValidateFailed', {
          msg: `${label({ id: n.id, data: n.data } as Node)}: ${detail} (${err.code})`
        })
      }
    }
    return null
  }

  function onNodeClick({ node }: { node: Node }) {
    if (node.data?.type === 'foreach' || node.data?.type === 'parallel') {
      ensureControlDefaults(node.data)
    }
    selected.value = node
  }

  function removeSelected() {
    if (!selected.value) return
    const nodeType = selected.value.data?.type
    if (nodeType === 'start' || nodeType === 'end') return
    const id = selected.value.id
    nodes.value = nodes.value.filter((n) => n.id !== id)
    edges.value = edges.value.filter((e) => e.source !== id && e.target !== id)
    selected.value = null
  }

  function buildDsl(): string {
    if (app.value?.appType === 'chat') {
      return JSON.stringify({ mode: 'chat', chat: chat.value, nodes: [], edges: [] })
    }
    return JSON.stringify({
      nodes: nodes.value.map((n) => {
        const type = n.data?.type || n.type
        const raw = withStoredLabel(type, n.data) as Record<string, any>
        const data =
          type === 'foreach' || type === 'parallel' ? normalizeControlData(type, raw) : raw
        return {
          id: n.id,
          type,
          position: n.position,
          data
        }
      }),
      edges: edges.value.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target
      })),
      connections: edges.value.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target
      }))
    })
  }

  function loadDsl(raw: string): boolean {
    if (!validDsl(raw, app.value?.appType === 'chat')) return false
    try {
      const dsl = JSON.parse(raw)
      if (dsl.mode === 'chat' || app.value?.appType === 'chat') {
        chat.value = chatConfig(dsl.chat)
        return true
      }
      const nextNodes = (dsl.nodes || []).map(
        (n: {
          id: string
          type: string
          data?: Record<string, unknown> & { type?: string }
          position?: { x: number; y: number }
        }) => {
          const type = n.data?.type || n.type
          let data = {
            ...withStoredLabel(type, n.data),
            type
          } as Record<string, unknown>
          if (type === 'foreach' || type === 'parallel') {
            data = normalizeControlData(type, data)
          }
          return {
            id: n.id,
            type: 'custom',
            position: n.position || { x: 0, y: 0 },
            data
          }
        }
      )
      const eds = dsl.edges || dsl.connections || []
      const nextEdges = eds.map((e: Pick<Edge, 'id' | 'source' | 'target'>, i: number) => ({
        id: e.id || `e_${i}`,
        source: e.source,
        target: e.target,
        markerEnd: MarkerType.ArrowClosed
      }))
      selected.value = null
      nodes.value = nextNodes
      edges.value = nextEdges
      return true
    } catch {
      return false
    }
  }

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
    if (app.value?.appType !== 'chat') {
      const err = validateFlow()
      if (err) {
        ElMessage.warning(err)
        return
      }
    }
    saving.value = true
    try {
      const snapshot = buildDsl()
      await fetchSaveAiAppDsl({ id: appId.value, dsl: snapshot, dslJson: snapshot })
      if (seq !== loadSeq) return
      markSaved(snapshot)
      ElMessage.success(t('aiAppDesign.saved'))
    } catch (e: any) {
      ElMessage.error(e?.message || t('aiAppDesign.saveFailed'))
    } finally {
      if (seq === loadSeq) saving.value = false
    }
  }

  async function applyRunDetail(runId: string | number) {
    try {
      const detail = await fetchAiAppRunDetail(runId)
      const list = (detail?.nodes || []).map((nr: any) => ({
        nodeId: nr.nodeId || nr.node_id,
        nodeType: nr.nodeType || nr.node_type,
        outputJson: nr.outputJson || nr.output_json
      }))
      controlOutputs.value = extractControlOutputs(list)
    } catch {
      // 详情拉取失败时仍保留 run 原文
    }
  }

  async function run() {
    running.value = true
    controlOutputs.value = []
    try {
      if (mockOn) {
        const { buildAiFlowControlMock } = await import('./flowControlMock')
        const r = buildAiFlowControlMock({
          id: appId.value,
          dsl: buildDsl(),
          input: RUN_SAMPLE_INPUT
        })
        controlOutputs.value = r.controlOutputs
        runResult.value = JSON.stringify(r, null, 2)
        return
      }
      const r = await fetchRunAiApp({ id: appId.value, input: RUN_SAMPLE_INPUT })
      runResult.value = typeof r === 'string' ? r : JSON.stringify(r, null, 2)
      const runId = (r as any)?.runId
      if (runId != null) await applyRunDetail(runId)
    } finally {
      running.value = false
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

  .props-hd {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .props-hd h4 {
    margin: 0;
  }

  .palette {
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    padding: 8px 10px 28px;
    overflow-y: auto;
    background: var(--el-fill-color-blank);
    border-right: 1px solid var(--el-border-color);
  }

  .g-title {
    margin: 10px 0 6px;
    font-size: 12px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
  }

  .group:first-child .g-title {
    margin-top: 2px;
  }

  .palette-item {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: space-between;
    padding: 6px 8px;
    margin-bottom: 5px;
    font-size: 13px;
    cursor: grab;
    background: var(--el-bg-color);
    border: 1px dashed var(--el-border-color);
    border-radius: 6px;
    transition:
      border-color 0.15s ease,
      color 0.15s ease,
      background-color 0.15s ease;
  }

  .palette-item:hover {
    color: var(--art-primary-text, var(--el-color-primary));
    background: color-mix(in srgb, var(--el-color-primary) 6%, var(--el-bg-color));
    border-color: var(--art-primary-text, var(--el-color-primary));
  }

  .palette-item__add {
    flex-shrink: 0;
    font-size: 13px;
    color: var(--el-text-color-placeholder);
    transition: color 0.15s ease;
  }

  .palette-item:hover .palette-item__add {
    color: var(--art-primary-text, var(--el-color-primary));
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
    box-shadow: 0 2px 8px rgb(0 0 0 / 10%);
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

  .props {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    padding: 12px;
    overflow-y: auto;
    border-left: 1px solid var(--el-border-color);
  }

  .branches-block {
    margin-bottom: 8px;
  }

  .branches-hd {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .branch-card {
    padding: 8px;
    margin-bottom: 8px;
    background: var(--el-fill-color-blank);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  .branch-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .flow-node {
    min-width: 132px;
    padding: 8px 12px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
    box-shadow: 0 2px 6px rgb(0 0 0 / 8%);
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

  .chat-mode {
    flex: 1;
    padding: 16px;
    overflow: auto;
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .chat-form {
    max-width: 720px;
  }

  .control-detail {
    padding: 10px 12px;
    background: var(--el-fill-color-blank);
    border: 1px solid var(--el-border-color);
    border-radius: 8px;
  }

  .control-detail h4 {
    margin: 0 0 8px;
    font-size: 14px;
  }

  .control-card {
    padding: 8px;
    margin-bottom: 8px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
  }

  .control-hd {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 6px;
  }

  .cid {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .sec-title {
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .mini {
    max-height: 180px;
    padding: 8px 10px;
    font-size: 12px;
  }

  .result {
    max-height: 200px;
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

    .palette {
      flex-shrink: 0;
      height: auto;
      max-height: 200px;
      padding: 8px 10px 10px;
      border-right: none;
      border-bottom: 1px solid var(--el-border-color);
    }

    .palette-items {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .palette-item {
      margin-bottom: 0;
    }

    .canvas {
      flex: 1;
      min-height: 320px;
    }

    .props {
      flex-shrink: 0;
      height: auto;
      max-height: 260px;
      border-top: 1px solid var(--el-border-color);
      border-left: none;
    }
  }
</style>
