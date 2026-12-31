<!-- 流程设计中心：图形设计器（条件分支/并行/会签递归树）+ 流程定义版本/发布/停用/分类管理 -->
<template>
  <div class="flow-graph-page art-full-height">
    <ElCard class="art-table-card">
      <div class="fg-toolbar">
        <ElButton
          data-gate-action="edit"
          v-perm="'sys:flow:design-graph'"
          type="primary"
          @click="openDesigner"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.flowGraph.designGraph')
          }}</ElButton
        >
        <ElButton data-gate-action="query" :loading="loading" @click="loadDefs"
          ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
            $t('pages.system.flowGraph.refresh')
          }}</ElButton
        >
      </div>

      <!-- 表格自由增长：包一层 flex:1 定高壳内部滚动，防矮视口裁切 -->
      <div class="fg-table-wrap">
        <ElTable :data="defs" class="fg-table" height="100%" v-loading="loading">
          <template #empty>
            <ArtEmptyState
              v-if="!loading"
              scene="empty-flow"
              size="compact"
              :description="$t('common.noData')"
            />
            <span v-else aria-hidden="true" />
          </template>
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="52"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowCode"
            :label="$t('pages.system.flowGraph.flowCode')"
            min-width="120"
            class-name="font-mono-code"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="flowName"
            :label="$t('pages.system.flowGraph.flowName')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn
            :label="$t('pages.system.flowGraph.category')"
            width="76"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.category || '-' }}</template>
          </ElTableColumn>
          <ElTableColumn
            prop="version"
            :label="$t('pages.system.flowGraph.version')"
            width="64"
            class-name="tabular-nums"
          />
          <ElTableColumn :label="$t('pages.system.flowGraph.publish')" width="84">
            <template #default="{ row }">
              <ElTag :type="publishTag(row.isPublish)">{{ publishText(row.isPublish) }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.flowGraph.status')" width="76">
            <template #default="{ row }">
              <ElTag :type="String(row.activityStatus) === '1' ? 'success' : 'info'">
                {{
                  String(row.activityStatus) === '1'
                    ? $t('pages.system.flowGraph.enabled')
                    : $t('pages.system.flowGraph.disabled')
                }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="createTime"
            :label="$t('pages.system.flowGraph.createTime')"
            width="168"
            class-name="tabular-nums"
          >
            <template #default="{ row }">{{ formatTableTime(row.createTime) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.flowGraph.actions')"
            width="148"
            :fixed="fixedRight"
          >
            <template #default="{ row }">
              <div class="fg-op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-if="String(row.activityStatus) === '1'"
                  v-perm="'sys:flow:definition'"
                  link
                  type="warning"
                  @click="act('suspend', row as FlowDefinition)"
                  ><ArtSvgIcon icon="ri:close-circle-line" class="btn-icon" />{{
                    $t('pages.system.flowGraph.disabled')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="edit"
                  v-else
                  v-perm="'sys:flow:definition'"
                  link
                  type="success"
                  @click="act('active', row as FlowDefinition)"
                  ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                    $t('pages.system.flowGraph.enabled')
                  }}</ElButton
                >
                <ArtButtonMore
                  :list="moreActions"
                  :text="$t('common.more')"
                  @click="(item) => act(String(item.key), row as FlowDefinition)"
                />
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <!-- 图形设计器 -->
    <ElDialog
      v-model="designerVisible"
      :title="$t('pages.system.flowGraph.designerTitle')"
      fullscreen
      destroy-on-close
      class="fg-designer-dialog"
      :close-on-click-modal="false"
    >
      <ElForm
        ref="designFormRef"
        :model="design"
        :rules="designRules"
        inline
        label-width="80px"
        class="fg-form"
      >
        <ElFormItem :label="$t('pages.system.flowGraph.flowCode')" prop="flowCode">
          <ElInput
            v-model="design.flowCode"
            :placeholder="$t('pages.system.flowGraph.flowCodePlaceholder')"
            style="width: 180px"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.flowGraph.flowName')" prop="flowName">
          <ElInput
            v-model="design.flowName"
            :placeholder="$t('pages.system.flowGraph.flowNamePlaceholder')"
            style="width: 200px"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.flowGraph.category')">
          <ElInput
            v-model="design.category"
            :placeholder="$t('pages.system.flowGraph.categoryPlaceholder')"
            style="width: 140px"
          />
        </ElFormItem>
      </ElForm>

      <div class="fg-canvas">
        <div ref="viewport" class="fg-canvas-viewport">
          <div ref="stage" class="fg-canvas-stage" :style="canvasStageStyle">
            <div class="fg-terminal fg-terminal--start">{{
              $t('pages.system.flowGraph.startNode')
            }}</div>
            <GraphChain :nodes="design.nodes" />
            <div class="fg-terminal fg-terminal--end">{{
              $t('pages.system.flowGraph.endNode')
            }}</div>
          </div>
        </div>
        <span class="fg-keys">{{ $t('c5LowcodeFlow.flowGraph.keys') }}</span>
        <div class="fg-zoom-bar" data-testid="fg-zoom-bar">
          <ElButton
            data-gate-action="query"
            data-testid="fg-zoom-out"
            :aria-label="$t('c5LowcodeFlow.flowGraph.zoomOut')"
            size="small"
            text
            :disabled="canvasZoom <= ZOOM_MIN"
            @click="zoomOut"
          >
            <Minus />
          </ElButton>
          <span class="fg-zoom-value tabular-nums" data-testid="fg-zoom-value"
            >{{ canvasZoom }}%</span
          >
          <ElButton
            data-gate-action="query"
            data-testid="fg-zoom-in"
            :aria-label="$t('c5LowcodeFlow.flowGraph.zoomIn')"
            size="small"
            text
            :disabled="canvasZoom >= ZOOM_MAX"
            @click="zoomIn"
          >
            <Plus />
          </ElButton>
          <span class="fg-zoom-divider" aria-hidden="true" />
          <ElButton
            data-gate-action="query"
            data-testid="fg-zoom-reset"
            size="small"
            text
            :disabled="canvasZoom === 100"
            @click="resetZoom"
            >{{ $t('common.reset') }}</ElButton
          >
          <ElButton
            data-gate-action="query"
            data-testid="fg-zoom-fit"
            text
            size="small"
            :title="$t('c5LowcodeFlow.flowGraph.fit')"
            @click="fitCanvas"
          >
            <ArtSvgIcon icon="ri:fullscreen-line" /> {{ $t('c5LowcodeFlow.flowGraph.fit') }}
          </ElButton>
        </div>
      </div>

      <template #footer>
        <ElButton data-gate-ignore="shell" @click="designerVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          v-perm="'sys:flow:design-graph'"
          type="primary"
          :loading="submitting"
          @click="submitDesign"
          >{{ $t('pages.system.flowGraph.deploy') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import {
    computed,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    provide,
    reactive,
    ref,
    watch
  } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import { Minus, Plus } from './zoom-icons'
  import type { FlowDefinition } from '@/api/system-manage'
  import { graphOptionsKey, type GraphOptions } from './graph-options'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import { hasPerm } from '@/utils/permission'
  import { useGraphCanvasNav } from './composables/useGraphCanvasNav'
  import { createFlowActionLock } from '../flow-center/composables/createFlowActionLock'
  import GraphChain from './GraphChain.vue'
  import { newNode, toTree, validateTree, type GNode } from './graph-model'
  import { flowAiAppsStore } from './flow-ai-apps'
  import {
    fetchFlowDefinitions,
    fetchFlowDesignGraph,
    fetchFlowDefActive,
    fetchFlowDefSuspend,
    fetchFlowDefCopy,
    fetchFlowDefRemove,
    fetchDeptSelect
  } from '@/api/system-manage'
  import { useUserSelectSearch } from '@/hooks'
  import { fetchRoleCodeSelect } from '@/api/role'
  import { formatTableTime } from '@/utils/date'

  defineOptions({ name: 'FlowGraph' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const designFormRef = ref<FormInstance>()
  const designRules = computed<FormRules>(() => ({
    flowCode: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.flowGraph.flowCodeRequired'),
        trigger: 'blur'
      }
    ],
    flowName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.flowGraph.flowNameRequired'),
        trigger: 'blur'
      }
    ]
  }))

  const moreActions = computed<ButtonMoreItem[]>(() => {
    if (!hasPerm('sys:flow:definition')) return []
    return [
      {
        key: 'copy',
        label: t('pages.system.flowGraph.copyNewVersion'),
        icon: 'ri:file-copy-line'
      },
      {
        key: 'remove',
        label: t('pages.system.flowGraph.delete'),
        icon: 'ri:delete-bin-line',
        color: 'var(--el-color-danger)'
      }
    ]
  })

  const ZOOM_MIN = 60
  const ZOOM_MAX = 140
  const ZOOM_STEP = 10
  const canvasZoom = ref(100)
  // Layout zoom keeps both scroll extents aligned with the visible diagram.
  const canvasStageStyle = computed(() => ({ zoom: canvasZoom.value / 100 }))
  const zoomOut = (): void => {
    canvasZoom.value = Math.max(ZOOM_MIN, canvasZoom.value - ZOOM_STEP)
  }
  const zoomIn = (): void => {
    canvasZoom.value = Math.min(ZOOM_MAX, canvasZoom.value + ZOOM_STEP)
  }
  const resetZoom = (): void => {
    canvasZoom.value = 100
  }

  // 候选人「指定用户」远程搜索：成千账号场景不下全量（默认 50 条 + 关键字防抖查询）
  const { userOptions, userSearching, searchUsers, syncSelected, ensureUsers } =
    useUserSelectSearch()

  // 收集整棵节点树的 user 候选人 id（递归分支子链）
  const collectUserValues = (nodes: GNode[]): Array<number | string> =>
    nodes.flatMap((n) => [
      ...n.candidates.filter((c) => c.type === 'user' && c.value !== '').map((c) => c.value),
      ...n.branches.flatMap((b) => collectUserValues(b.children))
    ])

  const defs = ref<FlowDefinition[]>([])
  const loading = ref(true)
  const designerVisible = ref(false)
  const { viewport, stage, fitCanvas } = useGraphCanvasNav(designerVisible, canvasZoom, {
    zoomIn,
    zoomOut,
    resetZoom,
    min: ZOOM_MIN,
    max: ZOOM_MAX
  })
  const submitting = ref(false)
  const design = reactive<{ flowCode: string; flowName: string; category: string; nodes: GNode[] }>(
    {
      flowCode: '',
      flowName: '',
      category: '',
      nodes: []
    }
  )

  // reg 为 GraphChain 递归子组件共享的注册表：角色/部门量小全量，用户选项由远程搜索驱动
  const reg = reactive<GraphOptions>({
    roles: [],
    depts: [],
    users: [],
    userSearching: false,
    searchUsers,
    // 多候选人单选共享选项缓存：任一选择变化时把整棵树的 user 候选人同步为已选集合
    syncSelected: () => syncSelected(collectUserValues(design.nodes))
  })
  provide(graphOptionsKey, reg)
  provide('flowAiApps', flowAiAppsStore)
  let active = true
  let pageSeq = 0
  let listSeq = 0
  let designSeq = 0
  watch(
    designerVisible,
    (visible) => {
      designSeq++
      submitting.value = false
      if (!visible) flowAiAppsStore.clear()
    },
    { flush: 'sync' }
  )

  // composable 选项/加载态同步进 reg，供 GraphChain 候选人下拉渲染
  watch(userOptions, (list) => (reg.users = [...list]), { immediate: true })
  watch(userSearching, (v) => (reg.userSearching = v), { immediate: true })

  const loadDefs = async (): Promise<void> => {
    if (!active) return
    const seq = ++listSeq
    loading.value = true
    try {
      const data = await fetchFlowDefinitions()
      if (seq === listSeq) defs.value = data || []
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === listSeq) loading.value = false
    }
  }

  const refresh = async () => {
    const seq = pageSeq
    void loadDefs()
    const [r, d] = await Promise.allSettled([fetchRoleCodeSelect(), fetchDeptSelect()])
    if (seq !== pageSeq) return
    if (r.status === 'fulfilled') reg.roles = r.value || []
    if (d.status === 'fulfilled') reg.depts = d.value || []
  }
  onMounted(refresh)
  onActivated(() => {
    if (active) return
    active = true
    void refresh()
  })

  const closeDialogs = (): void => {
    designerVisible.value = false
    ElMessageBox.close()
  }

  const openDesigner = (): void => {
    if (!active || designerVisible.value) return
    designFormRef.value?.clearValidate()
    canvasZoom.value = 100
    Object.assign(design, {
      flowCode: '',
      flowName: '',
      category: '',
      nodes: [newNode('approval')]
    })
    // 编辑回显兜底：打开时按 id 精确补拉 user 候选人选项（新建时为空集合，直接跳过）
    void ensureUsers(collectUserValues(design.nodes))
    designerVisible.value = true
  }

  const submitDesign = async (): Promise<void> => {
    if (!active || !designerVisible.value || submitting.value) return
    const seq = designSeq
    submitting.value = true
    try {
      const valid = await designFormRef.value?.validate()
      if (!valid || seq !== designSeq) return
      if (!design.nodes.length) {
        ElMessage.warning(t('pages.system.flowGraph.msgNodeRequired'))
        return
      }
      const err = validateTree(design.nodes)
      if (err) {
        ElMessage.warning(err)
        return
      }
      await fetchFlowDesignGraph({
        flowCode: design.flowCode.trim(),
        flowName: design.flowName.trim(),
        category: design.category.trim() || null,
        // The server accepts explicit null leaves, while OpenAPI only marks childNode optional.
        root: toTree(design.nodes) as Parameters<typeof fetchFlowDesignGraph>[0]['root']
      })
      if (seq !== designSeq) return
      ElMessage.success(t('pages.system.flowGraph.msgDeployed'))
      designerVisible.value = false
      loadDefs()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      if (seq === designSeq) submitting.value = false
    }
  }

  const ACTIONS = computed<
    Record<
      string,
      {
        api: (id: FlowDefinition['id']) => Promise<void>
        ok: string
        confirm?: string
        serverSuccess?: boolean
      }
    >
  >(() => ({
    suspend: {
      api: fetchFlowDefSuspend,
      ok: t('pages.system.flowGraph.msgSuspended'),
      confirm: t('pages.system.flowGraph.confirmSuspend')
    },
    active: { api: fetchFlowDefActive, ok: t('pages.system.flowGraph.msgEnabled') },
    copy: { api: fetchFlowDefCopy, ok: t('pages.system.flowGraph.msgCopied') },
    remove: {
      api: (id) => fetchFlowDefRemove([id]),
      ok: '',
      serverSuccess: true
    }
  }))

  const lockDefinition = createFlowActionLock()
  const act = async (key: string, row: FlowDefinition): Promise<void> => {
    const a = ACTIONS.value[key]
    if (!active || !a) return
    const id = row.id
    const seq = pageSeq
    const confirmText =
      key === 'remove'
        ? t('pages.system.flowGraph.confirmDeleteNamed', { name: row.flowName || '' })
        : a.confirm
    const ticket = lockDefinition.prepare(id, () => seq === pageSeq && row.id === id)
    if (!ticket) return
    try {
      if (confirmText) {
        await ElMessageBox.confirm(confirmText, t('common.tips'), { type: 'warning' })
      }
      if (!ticket.begin()) return
      await a.api(id)
      if (seq !== pageSeq) return
      if (!a.serverSuccess) ElMessage.success(a.ok)
      await loadDefs()
    } catch {
      /* 取消确认或请求失败，允许重试 */
    } finally {
      ticket.release()
    }
  }

  const publishText = (s: FlowDefinition['isPublish']): string =>
    ({
      '0': t('pages.system.flowGraph.publish0'),
      '1': t('pages.system.flowGraph.publish1'),
      '9': t('pages.system.flowGraph.publish9')
    })[String(s)] || t('pages.system.flowGraph.publishUnknown')
  const publishTag = (s: FlowDefinition['isPublish']): 'success' | 'info' | 'warning' =>
    String(s) === '1' ? 'success' : String(s) === '9' ? 'warning' : 'info'

  const invalidate = () => {
    active = false
    pageSeq++
    listSeq++
    designSeq++
    loading.value = false
  }
  onDeactivated(() => {
    invalidate()
    closeDialogs()
  })
  onBeforeUnmount(() => {
    invalidate()
    flowAiAppsStore.clear()
  })
</script>

<style scoped>
  .fg-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .fg-toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .fg-form {
    flex-shrink: 0;
    padding: 12px 16px 8px;
    margin-bottom: 12px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .fg-form :deep(.el-form-item) {
    margin-bottom: 18px;
  }

  html.dark .fg-form :deep(.el-form-item__error) {
    color: var(--el-color-danger);
  }

  .fg-canvas {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 480px;
    overflow: hidden;
    background-color: var(--art-surface-subtle);
    background-image: radial-gradient(var(--default-border-dashed) 1px, transparent 1px);
    background-size: 18px 18px;
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  html.dark .fg-canvas {
    background-color: var(--el-bg-color-page);
    background-image: radial-gradient(var(--el-border-color) 1px, transparent 1px);
    border-color: var(--el-border-color-light);
  }

  .fg-canvas-viewport {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    min-height: 0;
    padding: 28px 24px 64px;
    overflow: auto;
  }

  .fg-canvas-stage {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    width: max-content;
    margin: auto;
  }

  .fg-keys {
    position: absolute;
    bottom: 20px;
    left: 16px;
    max-width: calc(100% - 336px);
    padding: 4px 8px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    background: var(--el-bg-color);
    border-radius: 4px;
  }

  @media (width <= 800px) {
    .fg-keys {
      display: none;
    }

    .fg-canvas .fg-zoom-bar {
      right: 8px;
      max-width: calc(100% - 16px);
      overflow-x: auto;
    }
  }

  .fg-zoom-bar {
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 5;
    display: inline-flex;
    gap: 2px;
    align-items: center;
    padding: 4px 6px;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 8px;
    box-shadow: var(--art-shadow-sm, var(--el-box-shadow-lighter));
  }

  .fg-zoom-bar :deep(.el-button) {
    height: 26px;
    padding: 0 7px;
    margin-left: 0;
  }

  .fg-zoom-value {
    min-width: 44px;
    font-size: 12px;
    font-weight: 500;
    color: var(--art-gray-700);
    text-align: center;
  }

  .fg-zoom-divider {
    width: 1px;
    height: 14px;
    margin: 0 2px;
    background: var(--default-border);
  }

  html.dark .fg-zoom-bar {
    background: var(--el-bg-color);
    border-color: var(--el-border-color);
    box-shadow: var(--el-box-shadow-light);
  }

  html.dark .fg-zoom-value {
    color: var(--el-text-color-primary);
  }

  html.dark .fg-zoom-divider {
    background: var(--el-border-color);
  }

  .fg-terminal {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    min-width: 96px;
    height: 36px;
    padding: 0 18px;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-color-white);
    border-radius: 18px;
    box-shadow: var(--art-shadow-xs);
  }

  .fg-terminal--start {
    background: color-mix(in srgb, var(--el-color-success) 62%, var(--el-color-black));
  }

  .fg-terminal--end {
    background: color-mix(in srgb, var(--el-color-info) 64%, var(--el-color-black));
  }

  /* 表格自由增长：卡片体改 flex 列布局 + 表格壳 flex:1 定高，
     表格 height="100%" 内部滚动，防矮视口下行被 .el-card__body 裁切不可达 */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .fg-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .fg-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .fg-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .fg-op-actions {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .fg-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
</style>

<!-- 全屏设计器弹窗占满 100vh，消除全局 el-dialog max-height: calc(100vh - 48px) 造成的底部 48px 露底缝隙 -->
<style>
  .el-dialog.is-fullscreen.fg-designer-dialog {
    display: flex;
    flex-direction: column;
    height: 100vh;
    max-height: 100vh;
    margin: 0;
    border-radius: 0 !important;
  }

  .el-dialog.is-fullscreen.fg-designer-dialog .el-dialog__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    overflow: auto;
  }
</style>
