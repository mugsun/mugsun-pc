<template>
  <div class="art-full-height">
    <AiNotFound
      v-if="notFound"
      :what="$t('aiDashDesign.what')"
      :id="dashId"
      back-path="/ai/dataset"
      :back-text="$t('aiDashDesign.backToList')"
    />
    <ElCard v-else v-loading="loading" class="art-table-card designer" shadow="never">
      <div class="hd">
        <ElButton data-gate-action="edit" @click="router.push('/ai/dataset')">{{
          $t('aiDashDesign.back')
        }}</ElButton>
        <h3>{{ $t('aiDashDesign.title', { id: dashId }) }}</h3>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('aiDashDesign.save')
        }}</ElButton>
        <ElButton data-gate-action="edit" @click="share">{{ $t('aiDashDesign.share') }}</ElButton>
        <ElButton
          data-gate-action="delete"
          type="danger"
          plain
          :disabled="!entityId"
          @click="remove"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('aiDashDesign.delete')
          }}</ElButton
        >
      </div>
      <ElForm label-width="auto" style="max-width: 640px; margin-bottom: 12px">
        <ElFormItem :label="$t('aiDashDesign.name')" required>
          <ElInput
            v-model="name"
            maxlength="64"
            show-word-limit
            :placeholder="$t('aiDashDesign.namePlaceholder')"
          />
        </ElFormItem>
      </ElForm>
      <ElAlert
        type="info"
        :closable="false"
        :title="$t('aiDashDesign.tip')"
        style="margin-bottom: 12px"
      />
      <div class="hd">
        <ElButton
          data-gate-action="edit"
          :disabled="dslText === history.present && !canUndo(history)"
          @click="step('undo')"
        >
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon mirror" />
          {{ t('c6AiGen.dash.undo') }}
        </ElButton>
        <ElButton
          data-gate-action="edit"
          :disabled="dslText !== history.present || !canRedo(history)"
          @click="step('redo')"
        >
          <ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />
          {{ t('c6AiGen.dash.redo') }}
        </ElButton>
        <ElButton data-gate-action="edit" @click="openTransfer('import')">
          <ArtSvgIcon icon="ri:file-text-line" class="btn-icon" />
          {{ t('c6AiGen.dash.import') }}
        </ElButton>
        <ElButton
          data-gate-action="export"
          :disabled="!validation.ok"
          @click="openTransfer('export')"
        >
          <ArtSvgIcon icon="ri:download-line" class="btn-icon" />
          {{ t('c6AiGen.dash.export') }}
        </ElButton>
        <ElSelect v-model="viewport" class="viewport" :aria-label="t('c6AiGen.dash.viewport')">
          <ElOption
            v-for="(width, mode) in viewportWidths"
            :key="mode"
            :label="t(viewportLabel[mode]) + ' · ' + width + ' px'"
            :value="mode"
          />
        </ElSelect>
      </div>
      <ElInput
        v-model="dslText"
        type="textarea"
        :rows="8"
        :aria-label="t('c6AiGen.dash.editor')"
        @change="checkpoint"
      />
      <ul v-if="!validation.ok" class="errors" aria-live="polite">
        <li v-for="(error, i) in validation.errors" :key="i">{{ describeError(error) }}</li>
      </ul>
      <template v-else>
        <p class="caption">{{
          t('c6AiGen.dash.preview', {
            count: validation.items.length,
            width: viewportWidths[viewport]
          })
        }}</p>
        <div class="canvas-scroll">
          <div
            class="canvas"
            :style="{
              '--canvas-width': viewportWidths[viewport] + 'px',
              '--columns': GRID_COLUMNS
            }"
          >
            <div v-if="!validation.items.length" class="empty">{{ t('c6AiGen.dash.empty') }}</div>
            <div
              v-for="item in validation.items"
              :key="item.id"
              class="tile"
              :style="{
                gridColumn: item.x + 1 + ' / span ' + item.w,
                gridRow: item.y + 1 + ' / span ' + item.h
              }"
              :title="[item.title, item.type, item.id].filter(Boolean).join(' · ')"
            >
              <strong>{{ item.title || item.type }}</strong>
              <small>{{ item.id }} · {{ item.w }} × {{ item.h }}</small>
            </div>
          </div>
        </div>
      </template>
    </ElCard>
    <ElDialog
      v-model="transferVisible"
      :title="t(transferLabel[transferMode])"
      :close-on-click-modal="false"
      width="min(640px, 94vw)"
      destroy-on-close
    >
      <template v-if="transferMode === 'import'">
        <p>{{ t('c6AiGen.dash.help', { cols: GRID_COLUMNS, rows: GRID_ROWS }) }}</p>
        <input
          ref="picker"
          type="file"
          accept=".json,application/json"
          hidden
          @change="readLocalFile"
        />
        <ElButton
          data-gate-action="edit"
          class="choose-file"
          :loading="reading"
          @click="picker?.click()"
        >
          <ArtSvgIcon icon="ri:file-text-line" class="btn-icon" />{{ t('c6AiGen.dash.chooseFile') }}
        </ElButton>
      </template>
      <ElInput
        v-model="transferText"
        :readonly="transferMode === 'export' || reading"
        type="textarea"
        :rows="10"
        :placeholder="example"
        :aria-label="t('c6AiGen.dash.editor')"
      />
      <ul v-if="transferText && !incoming.ok" class="errors" aria-live="polite">
        <li v-for="(error, i) in incoming.errors" :key="i">{{ describeError(error) }}</li>
      </ul>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="transferVisible = false">{{
          t('aiForm.cancel')
        }}</ElButton>
        <ElButton
          v-if="transferMode === 'export'"
          data-gate-action="export"
          type="primary"
          @click="exportJson"
        >
          <ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{ t('c6AiGen.dash.export') }}
        </ElButton>
        <ElButton
          v-else
          data-gate-action="edit"
          type="primary"
          :disabled="reading || !incoming.ok"
          @click="applyImport"
        >
          {{ t('c6AiGen.dash.apply') }}
        </ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import {
    computed,
    onMounted,
    onActivated,
    onDeactivated,
    onBeforeUnmount,
    ref,
    shallowRef
  } from 'vue'
  import { downloadText } from '../gen/download'
  import {
    createHistory,
    push,
    undo,
    redo,
    canUndo,
    canRedo,
    validateDashboardSchema,
    exportDashboardSchema,
    viewportWidths,
    GRID_COLUMNS,
    GRID_ROWS,
    type SchemaError,
    type Viewport
  } from './dashboardHistory'
  import AiNotFound from '../shared/AiNotFound.vue'
  import { useRoute, useRouter } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    fetchAiDashboardDetail,
    fetchRemoveAiDashboard,
    fetchSaveAiDashboard,
    fetchSaveAiDashboardDsl,
    fetchShareAiDashboard,
    aiDatasetExists
  } from '../../api'
  defineOptions({ name: 'AiDashboardDesign' })
  const { t } = useI18n()
  /** id 不存在或已删除时只显示占位与返回入口 */
  const notFound = ref(false)
  const route = useRoute()
  const router = useRouter()
  // 路由参数既可能是 dashboard id，也可能从问数入口带 datasetId
  const dashId = computed(() => route.params.id as string)
  const name = ref(t('aiDashDesign.untitled'))
  const dslText = ref(JSON.stringify({ charts: [] }, null, 2))
  const history = shallowRef(createHistory(dslText.value))
  const loading = ref(true)
  const viewport = ref<Viewport>('desktop')
  const viewportLabel: Record<Viewport, string> = {
    desktop: 'c6AiGen.dash.desktop',
    tablet: 'c6AiGen.dash.tablet',
    mobile: 'c6AiGen.dash.mobile'
  }
  const transferLabel = {
    import: 'c6AiGen.dash.import',
    export: 'c6AiGen.dash.export'
  } as const
  const errorLabel: Record<SchemaError['reason'], string> = {
    syntax: 'c6AiGen.dash.errors.syntax',
    root: 'c6AiGen.dash.errors.root',
    list: 'c6AiGen.dash.errors.list',
    item: 'c6AiGen.dash.errors.item',
    id: 'c6AiGen.dash.errors.id',
    duplicate: 'c6AiGen.dash.errors.duplicate',
    type: 'c6AiGen.dash.errors.type',
    title: 'c6AiGen.dash.errors.title',
    coordinate: 'c6AiGen.dash.errors.coordinate',
    size: 'c6AiGen.dash.errors.size',
    bounds: 'c6AiGen.dash.errors.bounds',
    unsafeKey: 'c6AiGen.dash.errors.unsafeKey',
    depth: 'c6AiGen.dash.errors.depth',
    ambiguous: 'c6AiGen.dash.errors.ambiguous',
    number: 'c6AiGen.dash.errors.number'
  }
  const transferVisible = ref(false)
  const transferMode = ref<'import' | 'export'>('import')
  const transferText = ref('')
  const picker = ref<HTMLInputElement>()
  const reading = ref(false)
  let readVersion = 0
  const example = JSON.stringify(
    { charts: [{ id: 'v1', type: 'bar', x: 0, y: 0, w: 12, h: 4 }] },
    null,
    2
  )
  const validation = computed(() => validateDashboardSchema(dslText.value))
  const incoming = computed(() => validateDashboardSchema(transferText.value))
  const describeError = ({ path, reason }: SchemaError) =>
    path + ' · ' + t(errorLabel[reason], { cols: GRID_COLUMNS, rows: GRID_ROWS })

  // Group typing into one change on blur. The text area retains native undo while focused.
  function checkpoint() {
    history.value = push(history.value, dslText.value)
  }
  function step(direction: 'undo' | 'redo') {
    checkpoint()
    history.value = direction === 'undo' ? undo(history.value) : redo(history.value)
    dslText.value = history.value.present
  }
  function onShortcut(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      !(event.ctrlKey || event.metaKey) ||
      transferVisible.value ||
      loading.value ||
      notFound.value
    )
      return
    if (
      event
        .composedPath()
        .some(
          (node) =>
            node instanceof HTMLElement &&
            (node.matches(
              'input,textarea,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="dialog"]'
            ) ||
              node.isContentEditable)
        )
    )
      return
    const key = event.key.toLowerCase()
    if (key !== 'z' && !(key === 'y' && event.ctrlKey && !event.shiftKey)) return
    const direction = key === 'y' || event.shiftKey ? 'redo' : 'undo'
    event.preventDefault()
    step(direction)
  }
  function openTransfer(mode: 'import' | 'export') {
    readVersion++
    reading.value = false
    transferMode.value = mode
    transferText.value = mode === 'import' ? '' : exportDashboardSchema(dslText.value)
    transferVisible.value = true
  }
  async function readLocalFile() {
    const input = picker.value
    const file = input?.files?.[0]
    if (!input || !file) return
    input.value = ''
    const version = ++readVersion
    reading.value = true
    transferText.value = ''
    try {
      const text = await file.text()
      if (version === readVersion && transferVisible.value) {
        transferText.value = text
        if (!text) ElMessage.error(t('c6AiGen.dash.errors.syntax'))
      }
    } catch {
      if (version === readVersion && transferVisible.value)
        ElMessage.error(t('c6AiGen.dash.fileError'))
    } finally {
      if (version === readVersion) reading.value = false
    }
  }
  function applyImport() {
    if (!incoming.value.ok || reading.value) return
    checkpoint()
    dslText.value = exportDashboardSchema(transferText.value)
    checkpoint()
    transferVisible.value = false
  }
  function exportJson() {
    try {
      downloadText('dashboard.json', transferText.value, 'application/json')
      transferVisible.value = false
    } catch {
      ElMessage.error(t('c6AiGen.gen.exportFailed'))
    }
  }
  const saving = ref(false)
  const entityId = ref<string | number | null>(null)

  async function load() {
    const currentId = String(dashId.value || '')
    if (!/^\d{1,19}$/.test(currentId)) {
      notFound.value = true
      return
    }
    try {
      const d = await fetchAiDashboardDetail(currentId, { showErrorMessage: false })
      if (!d?.id) {
        entityId.value = null
        // 参数也可能是 datasetId（从问数入口新建）：数据集也不存在才算找不到
        if (!(await aiDatasetExists(currentId))) notFound.value = true
        return
      }
      entityId.value = d.id
      name.value = d.name || name.value
      const raw = d.dslJson || d.dsl
      if (raw) {
        try {
          dslText.value = JSON.stringify(JSON.parse(raw), null, 2)
        } catch {
          dslText.value = raw
        }
      }
      if (String(d.id) !== String(dashId.value)) {
        await router.replace(`/ai/dashboard/design/${d.id}`)
      }
    } catch {
      entityId.value = null
      if (!(await aiDatasetExists(currentId))) notFound.value = true
    }
  }
  async function save() {
    if (!validation.value.ok) {
      ElMessage.error(describeError(validation.value.errors[0]))
      return
    }
    checkpoint()
    saving.value = true
    try {
      if (!entityId.value) {
        const created = await fetchSaveAiDashboard({
          name: name.value,
          datasetId: dashId.value,
          dslJson: dslText.value
        })
        entityId.value = created?.id || entityId.value
        if (created?.id && String(created.id) !== String(dashId.value)) {
          await router.replace(`/ai/dashboard/design/${created.id}`)
        }
      } else {
        await fetchSaveAiDashboardDsl({
          id: entityId.value,
          name: name.value,
          dslJson: dslText.value
        })
      }
    } catch {
      /* 失败时名称和 DSL 留着，方便改完再保存 */
    } finally {
      saving.value = false
    }
  }
  async function share() {
    if (!entityId.value) {
      ElMessage.warning(t('aiDashDesign.saveFirst'))
      return
    }
    try {
      const r = await fetchShareAiDashboard({ id: entityId.value })
      await ElMessageBox.alert(String(r?.url || ''), t('aiDashDesign.shareTip')).catch(() => {})
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function remove() {
    if (!entityId.value) return
    try {
      await ElMessageBox.confirm(
        t('aiDashDesign.removeConfirm', { name: name.value }),
        t('aiDashDesign.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiDashboard(entityId.value)
      entityId.value = null
      name.value = t('aiDashDesign.untitled')
      dslText.value = JSON.stringify({ charts: [] }, null, 2)
      router.push('/ai/dataset')
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  const listen = () => window.addEventListener('keydown', onShortcut)
  const unlisten = () => window.removeEventListener('keydown', onShortcut)
  onMounted(async () => {
    listen()
    try {
      await load()
    } finally {
      history.value = createHistory(dslText.value)
      loading.value = false
    }
  })
  onActivated(listen)
  onDeactivated(unlisten)
  onBeforeUnmount(unlisten)
</script>
<style scoped>
  .choose-file {
    margin-bottom: 12px;
  }

  .designer :deep(.el-card__body) {
    overflow: auto;
  }

  .hd :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .mirror {
    transform: scaleX(-1);
  }

  .viewport {
    width: min(210px, 100%);
  }

  .errors {
    max-height: 150px;
    padding-inline-start: 1.5em;
    overflow: auto;
    color: var(--el-color-danger);
    overflow-wrap: anywhere;
  }

  .caption,
  .empty {
    margin: 12px 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  .canvas-scroll {
    max-height: 50vh;
    overflow: auto;
    background: var(--el-fill-color-light);
  }

  .canvas {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-auto-rows: 36px;
    gap: 4px;
    width: var(--canvas-width);
    min-height: 144px;
    padding: 8px;
    margin-inline: auto;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
  }

  .empty {
    grid-column: 1 / -1;
    text-align: center;
  }

  .tile {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 4px 8px;
    overflow: hidden;
    font-size: 13px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-color-primary-light-9);
    border: 1px solid var(--el-color-primary-light-5);
    border-radius: var(--el-border-radius-base);
  }

  .tile small {
    color: var(--el-text-color-regular);
  }

  .hd {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    margin-bottom: 12px;
  }

  .hd h3 {
    flex: 1;
    margin: 0;
    font-size: 16px;
  }
</style>
