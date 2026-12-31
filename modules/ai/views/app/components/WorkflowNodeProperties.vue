<template>
  <aside class="props">
    <template v-if="selected">
      <div class="props-hd">
        <h4>{{ $t('aiAppDesign.nodeProps') }}</h4>
        <ElButton v-if="closable" data-gate-ignore="shell" link size="small" @click="emit('close')">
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
          <ElInput v-model="selected.data.outputVar" :placeholder="$t('aiAppDesign.optional')" />
        </ElFormItem>
        <ElButton
          v-if="selected.data.type !== 'start' && selected.data.type !== 'end'"
          data-gate-action="delete"
          type="danger"
          link
          @click="emit('remove')"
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
</template>

<script setup lang="ts">
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'

  import { computed } from 'vue'
  import type { Node } from '@vue-flow/core'
  import { displayLabel } from '../flowNodes'
  import { bodyCandidateNodes, syncOrderedIds, type ParallelBranch } from '../flowControl'
  import { ensureControlDefaults } from '../useWorkflowGraph'

  const props = defineProps<{ nodes: Node[]; closable: boolean }>()
  const selected = defineModel<Node | null>('selected', { required: true })
  const emit = defineEmits<{ remove: []; close: [] }>()
  const { t } = useI18n()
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
    bodyCandidateNodes(props.nodes, selected.value?.id).map((n) => ({
      id: n.id,
      label: `${displayLabel(n.data?.type, n.data?.label, t)} (${n.id})`
    }))
  )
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
</script>

<style lang="scss" scoped>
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

  @media (width <= 768px) {
    .props {
      flex-shrink: 0;
      height: auto;
      max-height: 260px;
      border-top: 1px solid var(--el-border-color);
      border-left: none;
    }
  }
</style>
