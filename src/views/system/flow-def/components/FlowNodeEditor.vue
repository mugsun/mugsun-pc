<template>
  <div class="flow-diagram" role="group" :aria-label="t('c6LowcodeSlim.flow.approvalPath')">
    <div class="flow-node flow-node--start">{{ $t('pages.system.flowDef.startNode') }}</div>
    <template v-for="(node, idx) in nodes" :key="idx">
      <ArtSvgIcon class="flow-arrow" icon="ri:arrow-right-line" />
      <div
        class="flow-node flow-node--task"
        :class="{ 'is-invalid': checked && nodeErrors(idx).length }"
      >
        <ElInput
          v-model="node.name"
          :placeholder="$t('pages.system.flowDef.nodeNamePlaceholder')"
          class="node-input"
        />
        <div v-for="(c, ci) in node.candidates" :key="ci" class="cand-row">
          <ElSelect v-model="c.type" class="cand-type" @change="c.value = ''">
            <ElOption :label="$t('pages.system.flowDef.role')" value="role" />
            <ElOption :label="$t('pages.system.flowDef.dept')" value="dept" />
            <ElOption :label="$t('pages.system.flowDef.specifiedUser')" value="user" />
            <ElOption :label="$t('pages.system.flowDef.initiator')" value="initiator" />
            <ElOption :label="$t('pages.system.flowDef.deptLeader')" value="deptLeader" />
          </ElSelect>
          <ElSelect
            v-if="c.type === 'role'"
            v-model="c.value"
            :placeholder="$t('pages.system.flowDef.role')"
            class="cand-val"
          >
            <ElOption v-for="r in roles" :key="r.value" :label="r.label" :value="r.value" />
          </ElSelect>
          <ElSelect
            v-else-if="c.type === 'dept'"
            v-model="c.value"
            :placeholder="$t('pages.system.flowDef.dept')"
            class="cand-val"
          >
            <ElOption v-for="d in depts" :key="d.value" :label="d.label" :value="d.value" />
          </ElSelect>
          <ElSelect
            v-else-if="c.type === 'user'"
            v-model="c.value"
            filterable
            remote
            :remote-method="searchUsers"
            :loading="userSearching"
            :placeholder="$t('pages.system.flowDef.userSearchPlaceholder')"
            class="cand-val"
          >
            <ElOption v-for="u in users" :key="u.value" :label="u.label" :value="u.value" />
          </ElSelect>
          <slot name="candidateAction" :node="node" :ci="ci" />
        </div>
        <template v-if="checked">
          <span
            v-for="item in nodeErrors(idx)"
            :key="item.code + String(item.candidateIndex)"
            class="flow-node-error"
          >
            <template v-if="item.candidateIndex != null">
              {{ defText('candidateRow') }} {{ item.candidateIndex + 1 }} ·
            </template>
            {{ defText(item.code) }}
          </span>
        </template>
        <div class="node-ops">
          <slot name="nodeActions" :node="node" :idx="idx" />
        </div>
      </div>
    </template>
    <ArtSvgIcon class="flow-arrow" icon="ri:arrow-right-line" />
    <div class="flow-node flow-node--end">{{ $t('pages.system.flowDef.endNode') }}</div>
  </div>
</template>

<script setup lang="ts">
  import { useI18n } from 'vue-i18n'
  import type { DesignNode, DesignOption } from '../design'
  import type { PublishIssue } from '../composables/useFlowDefValidation'
  const props = defineProps<{
    checked: boolean
    issues: PublishIssue[]
    roles: DesignOption[]
    depts: DesignOption[]
    users: DesignOption[]
    searchUsers: (keyword: string) => void
    userSearching: boolean
  }>()
  const nodes = defineModel<DesignNode[]>({ required: true })
  const { t } = useI18n()
  const defText = (key: string, params?: Record<string, unknown>) =>
    t(`c5LowcodeFlow.flowDef.${key}`, params ?? {})
  const nodeErrors = (index: number) =>
    props.issues.filter((issue) => issue.nodeIndex === index && issue.severity === 'error')
</script>

<style scoped>
  .flow-node.flow-node--task.is-invalid {
    outline: 1px solid var(--el-color-danger);
    outline-offset: 2px;
    border-color: var(--el-color-danger);
  }

  .flow-node-error {
    max-width: 248px;
    font-size: 13px;
    color: var(--el-color-danger);
  }

  .flow-diagram {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 8px;
    align-items: center;
    padding: 20px 16px;
    margin-top: 8px;
    background: var(--art-surface-subtle);
    border: 1px solid var(--default-border);
    border-radius: 8px;
  }

  .flow-node {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: center;
    min-width: 84px;
    padding: 10px 14px;
    color: var(--el-color-white);
    border-radius: 8px;
  }

  .flow-node--start {
    font-weight: 500;
    background: color-mix(in srgb, var(--el-color-success) 62%, var(--el-color-black));
    border-radius: 18px;
  }

  .flow-node--end {
    font-weight: 500;
    background: color-mix(in srgb, var(--el-color-info) 64%, var(--el-color-black));
    border-radius: 18px;
  }

  .flow-node--task {
    align-items: stretch;
    min-width: 248px;
    padding: 12px;
    color: var(--el-text-color-primary);
    background: var(--default-box-color);
    border: 1px solid var(--default-border);
    border-top: 3px solid var(--el-color-primary);
    box-shadow: var(--art-shadow-xs);
  }

  .node-input {
    width: 100%;
  }

  .flow-node--task :deep(.el-button--primary.is-link) {
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .cand-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .cand-type {
    flex-shrink: 0;
    width: 104px;
  }

  .cand-val {
    flex: 1;
    min-width: 120px;
  }

  .node-ops {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    padding-top: 4px;
    margin-top: 2px;
    border-top: 1px solid var(--default-border);
  }

  .node-ops :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .flow-arrow {
    font-size: 20px;
    color: var(--el-text-color-secondary);
  }
</style>
