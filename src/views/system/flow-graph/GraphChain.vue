<!-- 递归流程链：审批 / 条件 / 并行 / AI；条件/并行内嵌分支列 → 递归子链 -->
<template>
  <div class="g-chain">
    <div class="g-add">
      <GraphAdd @pick="(t: string) => insertAt(0, t)" />
    </div>
    <template v-for="(node, idx) in nodes" :key="node.id">
      <div class="g-node" :class="`g-node--${node.type}`">
        <div class="g-node-hd">
          <span class="g-type">{{ typeLabel(node.type) }}</span>
          <ElInput v-model="node.name" :placeholder="typeLabel(node.type)" class="g-name" />
          <ElButton data-gate-action="delete" link type="danger" @click="removeNode(idx)">{{
            $t('pages.system.flowGraph.delete')
          }}</ElButton>
        </div>

        <!-- 审批节点 -->
        <div v-if="node.type === 'approval'" class="g-node-bd">
          <div v-for="(c, ci) in node.candidates" :key="ci" class="g-cand">
            <ElSelect v-model="c.type" class="g-cand-type" @change="c.value = ''">
              <ElOption :label="$t('pages.system.flowGraph.role')" value="role" />
              <ElOption :label="$t('pages.system.flowGraph.dept')" value="dept" />
              <ElOption :label="$t('pages.system.flowGraph.specifiedUser')" value="user" />
              <ElOption :label="$t('pages.system.flowGraph.initiator')" value="initiator" />
              <ElOption :label="$t('pages.system.flowGraph.deptLeader')" value="deptLeader" />
            </ElSelect>
            <ElSelect
              v-if="c.type === 'role'"
              v-model="c.value"
              class="g-cand-val"
              :placeholder="$t('pages.system.flowGraph.role')"
            >
              <ElOption v-for="r in reg.roles" :key="r.value" :label="r.label" :value="r.value" />
            </ElSelect>
            <ElSelect
              v-else-if="c.type === 'dept'"
              v-model="c.value"
              class="g-cand-val"
              :placeholder="$t('pages.system.flowGraph.dept')"
            >
              <ElOption v-for="d in reg.depts" :key="d.value" :label="d.label" :value="d.value" />
            </ElSelect>
            <ElSelect
              v-else-if="c.type === 'user'"
              v-model="c.value"
              filterable
              remote
              :remote-method="reg.searchUsers"
              :loading="reg.userSearching"
              class="g-cand-val"
              :placeholder="$t('pages.system.flowGraph.userSearchPlaceholder')"
              @change="reg.syncSelected"
            >
              <ElOption v-for="u in reg.users" :key="u.value" :label="u.label" :value="u.value" />
            </ElSelect>
            <ElButton
              data-gate-action="delete"
              v-if="node.candidates.length > 1"
              link
              type="danger"
              @click="node.candidates.splice(ci, 1)"
              :aria-label="t('c6LowcodeSlim.flow.removeCandidate')"
              ><ArtSvgIcon icon="ri:close-line"
            /></ElButton>
          </div>
          <div class="g-row">
            <ElButton
              data-gate-action="edit"
              link
              type="primary"
              class="g-primary-link"
              @click="node.candidates.push({ type: 'role', value: '' })"
              >{{ $t('pages.system.flowGraph.addCandidate') }}</ElButton
            >
            <ElSelect v-model="node.nodeRatio" class="g-ratio">
              <ElOption :label="$t('pages.system.flowGraph.ratioAny')" value="0" />
              <ElOption :label="$t('pages.system.flowGraph.ratioAll')" value="100" />
              <ElOption :label="$t('pages.system.flowGraph.ratioMajority')" value="50" />
            </ElSelect>
          </div>
        </div>

        <!-- AI 节点：绑已启用 AiApp + 映射 / 超时 / 失败策略；不做节点内提示词编辑 -->
        <div v-else-if="node.type === 'ai'" class="g-node-bd g-ai">
          <div class="g-ai-row">
            <span class="g-ai-label">{{ $t('pages.system.flowGraph.aiFlow') }}</span>
            <ElSelect
              v-model="node.aiFlowId"
              filterable
              clearable
              class="g-ai-flow"
              :loading="aiApps.loading"
              :placeholder="$t('pages.system.flowGraph.aiFlowPlaceholder')"
            >
              <ElOption
                v-for="a in aiApps.list"
                :key="String(a.id)"
                :label="`${a.name} (${a.appType})`"
                :value="a.id"
              />
            </ElSelect>
            <ElButton
              data-gate-action="query"
              link
              type="primary"
              class="g-primary-link"
              :loading="aiApps.loading"
              @click="aiApps.reload()"
              >{{ $t('pages.system.flowGraph.refresh') }}</ElButton
            >
          </div>
          <div class="g-ai-row">
            <span class="g-ai-label">{{ $t('pages.system.flowGraph.aiTimeout') }}</span>
            <ElInputNumber
              v-model="node.timeoutMs"
              :min="1000"
              :max="300000"
              :step="1000"
              controls-position="right"
              class="g-ai-timeout"
            />
            <span class="g-ai-hint">ms</span>
          </div>
          <div class="g-ai-row">
            <span class="g-ai-label">{{ $t('pages.system.flowGraph.aiOnFailure') }}</span>
            <ElSelect v-model="node.onFailure" class="g-ai-fail" allow-create filterable>
              <ElOption :label="$t('pages.system.flowGraph.aiFailRejectLast')" value="rejectLast" />
              <ElOption :label="$t('pages.system.flowGraph.aiFailStay')" value="stay" />
              <ElOption
                v-for="r in reg.roles"
                :key="`tr-${r.value}`"
                :label="
                  $t('pages.system.flowGraph.aiFailTransferRole', { code: r.label || r.value })
                "
                :value="`transfer:role:${r.value}`"
              />
            </ElSelect>
          </div>
          <div class="g-ai-map">
            <div class="g-ai-map-hd">{{ $t('pages.system.flowGraph.aiInputMap') }}</div>
            <div v-for="(e, ei) in node.inputMap || []" :key="`in-${ei}`" class="g-rule">
              <ElInput
                v-model="e.key"
                class="g-rf"
                :placeholder="$t('pages.system.flowGraph.aiMapKey')"
              />
              <ElInput
                v-model="e.value"
                class="g-rv-wide"
                :placeholder="$t('pages.system.flowGraph.aiMapValue')"
              />
              <ElButton
                data-gate-action="delete"
                link
                type="danger"
                @click="node.inputMap && node.inputMap.splice(ei, 1)"
                :aria-label="t('c6LowcodeSlim.flow.removeInput')"
                ><ArtSvgIcon icon="ri:close-line"
              /></ElButton>
            </div>
            <p v-if="duplicateMapMessage(node, 'inputMap')" class="g-ai-conflict" role="alert">
              {{ duplicateMapMessage(node, 'inputMap') }}
            </p>
            <ElButton
              data-gate-action="edit"
              link
              type="primary"
              class="g-primary-link"
              @click="(node.inputMap ||= []).push({ key: '', value: '' })"
              >{{ $t('pages.system.flowGraph.aiAddMap') }}</ElButton
            >
          </div>
          <div class="g-ai-map">
            <div class="g-ai-map-hd">{{ $t('pages.system.flowGraph.aiOutputMap') }}</div>
            <div v-for="(e, ei) in node.outputMap || []" :key="`out-${ei}`" class="g-rule">
              <ElInput
                v-model="e.key"
                class="g-rf"
                :placeholder="$t('pages.system.flowGraph.aiOutputMapFrom')"
              />
              <ElInput
                v-model="e.value"
                class="g-rv-wide"
                :placeholder="$t('pages.system.flowGraph.aiOutputMapTo')"
              />
              <ElButton
                data-gate-action="delete"
                link
                type="danger"
                @click="node.outputMap && node.outputMap.splice(ei, 1)"
                :aria-label="t('c6LowcodeSlim.flow.removeOutput')"
                ><ArtSvgIcon icon="ri:close-line"
              /></ElButton>
            </div>
            <p v-if="duplicateMapMessage(node, 'outputMap')" class="g-ai-conflict" role="alert">
              {{ duplicateMapMessage(node, 'outputMap') }}
            </p>
            <ElButton
              data-gate-action="edit"
              link
              type="primary"
              class="g-primary-link"
              @click="(node.outputMap ||= []).push({ key: '', value: '' })"
              >{{ $t('pages.system.flowGraph.aiAddMap') }}</ElButton
            >
          </div>
          <p class="g-ai-tip">{{ $t('pages.system.flowGraph.aiPromptHint') }}</p>
        </div>

        <!-- 条件/并行分支 -->
        <div v-else class="g-branches">
          <div v-for="(b, bi) in node.branches" :key="b.id" class="g-branch">
            <div class="g-branch-hd">
              <ElInput
                v-model="b.name"
                :placeholder="$t('pages.system.flowGraph.branchNamePlaceholder')"
                class="g-bname"
              />
              <ElButton
                data-gate-action="delete"
                v-if="node.branches.length > 1"
                link
                type="danger"
                @click="node.branches.splice(bi, 1)"
                :aria-label="t('c6LowcodeSlim.flow.removeBranch')"
                ><ArtSvgIcon icon="ri:close-line"
              /></ElButton>
            </div>
            <div v-if="node.type === 'condition'" class="g-rules">
              <ElCheckbox v-model="b.isDefault">{{
                $t('pages.system.flowGraph.elseDefault')
              }}</ElCheckbox>
              <template v-if="!b.isDefault">
                <div v-for="(r, ri) in b.conditions" :key="ri" class="g-rule">
                  <ElInput
                    v-model="r.field"
                    :placeholder="$t('pages.system.flowGraph.variable')"
                    class="g-rf"
                  />
                  <ElSelect v-model="r.op" class="g-ro">
                    <ElOption v-for="o in OPS" :key="o.value" :label="o.label" :value="o.value" />
                  </ElSelect>
                  <ElInput
                    v-model="r.value"
                    :placeholder="$t('pages.system.flowGraph.valuePlaceholder')"
                    class="g-rv"
                  />
                  <ElButton
                    data-gate-action="delete"
                    link
                    type="danger"
                    @click="b.conditions.splice(ri, 1)"
                    :aria-label="t('c6LowcodeSlim.flow.removeRule')"
                    ><ArtSvgIcon icon="ri:close-line"
                  /></ElButton>
                </div>
                <div class="g-row">
                  <ElButton
                    data-gate-action="edit"
                    link
                    type="primary"
                    class="g-primary-link"
                    @click="b.conditions.push({ field: '', op: 'eq', value: '' })"
                    >{{ $t('pages.system.flowGraph.addConditionBtn') }}</ElButton
                  >
                  <ElRadioGroup v-if="b.conditions.length > 1" v-model="b.logic">
                    <ElRadioButton value="AND">{{
                      $t('pages.system.flowGraph.logicAnd')
                    }}</ElRadioButton>
                    <ElRadioButton value="OR">{{
                      $t('pages.system.flowGraph.logicOr')
                    }}</ElRadioButton>
                  </ElRadioGroup>
                </div>
              </template>
            </div>
            <GraphChain :nodes="b.children" />
          </div>
          <div class="g-add-branch">
            <ElButton
              data-gate-action="create"
              link
              type="primary"
              class="g-primary-link"
              @click="node.branches.push(newBranch())"
              >{{ $t('pages.system.flowGraph.addBranch') }}</ElButton
            >
          </div>
        </div>
      </div>
      <div class="g-add">
        <GraphAdd @pick="(t: string) => insertAt(idx + 1, t)" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { inject, onMounted } from 'vue'
  import { useI18n } from 'vue-i18n'
  import GraphAdd from './GraphAdd.vue'
  import { graphOptionsKey } from './graph-options'
  import { newNode, newBranch, duplicateMapMessage, type GNode } from './graph-model'
  import { flowAiAppsStore } from './flow-ai-apps'

  defineOptions({ name: 'GraphChain' })

  const { t } = useI18n()

  const props = defineProps<{ nodes: GNode[] }>()

  // flowReg 由 flow-graph 页 provide：角色/部门全量选项 + 用户远程搜索方法（syncSelected 忽略入参，内部全量同步整树已选）
  const reg = inject(graphOptionsKey, {
    roles: [],
    depts: [],
    users: [],
    userSearching: false,
    searchUsers: () => undefined,
    syncSelected: () => undefined
  })

  // AiApp 列表：模块级 store，递归多实例共享一次加载
  const aiApps = inject('flowAiApps', flowAiAppsStore)

  onMounted(() => {
    if (!aiApps.list.length && !aiApps.loading) void aiApps.reload()
  })

  const OPS = [
    { label: t('pages.system.flowGraph.opEq'), value: 'eq' },
    { label: t('pages.system.flowGraph.opNe'), value: 'ne' },
    { label: t('pages.system.flowGraph.opGt'), value: 'gt' },
    { label: t('pages.system.flowGraph.opGe'), value: 'ge' },
    { label: t('pages.system.flowGraph.opLt'), value: 'lt' },
    { label: t('pages.system.flowGraph.opLe'), value: 'le' },
    { label: t('pages.system.flowGraph.opLike'), value: 'like' },
    { label: t('pages.system.flowGraph.opNotLike'), value: 'notLike' }
  ]

  const typeLabel = (type: string): string =>
    ({
      approval: t('pages.system.flowGraph.typeApproval'),
      condition: t('pages.system.flowGraph.typeCondition'),
      parallel: t('pages.system.flowGraph.typeParallel'),
      ai: t('pages.system.flowGraph.typeAi')
    })[type] || type

  // 递归树编辑器：节点链是父级下传的共享响应式数组，就地增删是该场景既定模式（各层协同编辑同一棵树）
  const insertAt = (idx: number, type: string): void => {
    // eslint-disable-next-line vue/no-mutating-props
    props.nodes.splice(idx, 0, newNode(type))
  }
  const removeNode = (idx: number): void => {
    // eslint-disable-next-line vue/no-mutating-props
    props.nodes.splice(idx, 1)
  }
</script>

<style scoped>
  .g-chain {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .g-add {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 44px;
  }

  .g-add::before {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 2px;
    pointer-events: none;
    content: '';
    background: var(--el-border-color-darker, var(--default-border));
    transform: translateX(-50%);
  }

  .g-add :deep(.el-dropdown) {
    position: relative;
    z-index: 1;
  }

  .g-node {
    width: 280px;
    padding: 10px 12px;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-left: 3px solid var(--el-color-primary);
    border-radius: 8px;
    box-shadow: var(--art-shadow-xs);
  }

  .g-node--condition {
    width: auto;
    border-left-color: var(--el-color-warning);
  }

  .g-node--parallel {
    width: auto;
    border-left-color: var(--el-color-success);
  }

  .g-node--ai {
    width: 360px;
    border-left-color: var(--el-color-primary-dark-2);
  }

  .g-node :deep(.g-primary-link),
  .g-node :deep(.el-button--primary.is-link) {
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .g-node-hd {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 8px;
  }

  .g-type {
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--art-gray-600);
  }

  .g-name {
    flex: 1;
  }

  .g-cand,
  .g-rule {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
  }

  .g-cand-type {
    flex-shrink: 0;
    width: 96px;
  }

  .g-cand-val {
    flex: 1;
    min-width: 112px;
  }

  .g-ratio {
    flex: 1;
    min-width: 132px;
  }

  .g-row {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
  }

  .g-ai-row {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 8px;
  }

  .g-ai-label {
    flex-shrink: 0;
    width: 68px;
    font-size: 12px;
    color: var(--art-gray-600);
  }

  .g-ai-flow {
    flex: 1;
    min-width: 0;
  }

  .g-ai-timeout {
    width: 148px;
  }

  .g-ai-fail {
    flex: 1;
    min-width: 0;
  }

  .g-ai-hint {
    font-size: 12px;
    color: var(--art-gray-500);
  }

  .g-ai-map {
    margin-top: 6px;
    margin-bottom: 8px;
  }

  .g-ai-map-hd {
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--art-gray-600);
  }

  .g-rv-wide {
    flex: 1;
    min-width: 0;
  }

  .g-ai-conflict {
    max-width: 100%;
    padding: 8px;
    margin: 4px 0;
    font-size: 13px;
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
    background: var(--el-color-danger-light-9);
    border-inline-start: 3px solid var(--el-color-danger);
  }

  .g-ai-tip {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.4;
    color: var(--art-gray-500);
  }

  .g-branches {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }

  .g-branch {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .g-branch-hd {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
  }

  .g-bname {
    width: 140px;
  }

  .g-rules {
    width: 296px;
    padding: 8px;
    margin-bottom: 8px;
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-radius: 6px;
  }

  .g-rf {
    width: 84px;
  }

  .g-ro {
    width: 96px;
  }

  .g-rv {
    flex: 1;
    min-width: 68px;
  }

  .g-add-branch {
    align-self: center;
  }

  html.dark .g-node {
    background: var(--el-bg-color);
    border-color: var(--el-border-color);
  }

  html.dark .g-branch {
    background: var(--el-fill-color-light);
    border-color: var(--el-border-color-light);
  }

  html.dark .g-rules {
    background: var(--el-bg-color);
    border-color: var(--el-border-color-light);
  }

  html.dark .g-add::before {
    background: color-mix(in srgb, var(--el-color-white) 34%, transparent);
  }
</style>
