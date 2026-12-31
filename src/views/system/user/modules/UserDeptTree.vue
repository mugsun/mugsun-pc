<template>
  <aside class="dept-panel" :aria-label="$t('pages.system.user.fields.dept')">
    <div class="dept-toolbar">
      <ElButton
        v-if="narrow"
        text
        data-gate-action="query"
        :aria-expanded="open"
        @click="open = !open"
      >
        <ArtSvgIcon icon="ri:organization-chart" class="btn-icon" />
        {{ $t('pages.system.user.fields.dept') }}
        <ArtSvgIcon icon="ri:arrow-down-s-line" :class="{ 'is-expanded': open }" />
      </ElButton>
      <strong v-else>{{ $t('pages.system.user.fields.dept') }}</strong>
      <ElButton link type="primary" data-gate-action="query" @click="reset">
        {{ $t('c6OrgDict.user.allDepts') }}
      </ElButton>
    </div>
    <div v-show="!narrow || open" v-loading="loading" :aria-busy="loading" class="dept-browser">
      <ElInput
        v-model="keyword"
        clearable
        :placeholder="$t('c6OrgDict.dept.search')"
        :aria-label="$t('c6OrgDict.dept.search')"
      >
        <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
      </ElInput>
      <ElAlert
        v-if="failed"
        :closable="false"
        type="error"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton link data-gate-action="query" @click="emit('retry')">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElTree
        v-else-if="filtered.length"
        tabindex="0"
        :aria-label="$t('pages.system.user.fields.dept')"
        :data="filtered"
        node-key="id"
        :props="{ label: 'deptName' }"
        :current-node-key="selected"
        :expand-on-click-node="false"
        :default-expanded-keys="expanded"
        :indent="12"
        highlight-current
        @node-click="choose"
      >
        <template v-slot:default="{ data }">
          <span class="dept-name" :title="data.fullName || data.deptName">{{ data.deptName }}</span>
          <span
            class="dept-count tabular-nums"
            :title="countTitle(data.id)"
            :aria-label="countTitle(data.id)"
            >{{ counts.get(String(data.id))?.count ?? 0 }}</span
          >
        </template>
      </ElTree>
      <p v-else-if="!loading" class="dept-empty" role="status">
        {{ keyword.trim() ? t('pages.system.dept.emptySearch') : t('pages.system.dept.emptyList') }}
      </p>
      <small v-if="hasPartial">{{ $t('c6OrgDict.user.countHint') }}</small>
    </div>
  </aside>
</template>

<script setup lang="ts">
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import {
    collectExpandedKeysByLevel,
    filterDeptTreeWithAncestors,
    type DeptId,
    type DeptNode
  } from '../../dept/deptTreeUtils'
  import { buildDeptUserCounts, type UserRow } from '../userOrgTreeUtils'

  const props = defineProps<{
    nodes: DeptNode[]
    users: Pick<UserRow, 'deptId'>[]
    selected?: DeptId
    loading: boolean
    failed: boolean
  }>()
  const emit = defineEmits<{ select: [id?: DeptId]; retry: [] }>()
  const { t } = useI18n()
  const { width } = useWindowSize()
  const narrow = computed(() => width.value <= 900)
  const open = ref(false)
  const keyword = ref('')
  const filtered = computed(() => filterDeptTreeWithAncestors(props.nodes, keyword.value))
  const expanded = computed(() =>
    collectExpandedKeysByLevel(filtered.value, keyword.value.trim() ? 'all' : 1)
  )
  const counts = computed(() => buildDeptUserCounts(props.nodes, props.users))
  const hasPartial = computed(() => [...counts.value.values()].some((entry) => entry.partial))
  const countTitle = (id: DeptId) => {
    const entry = counts.value.get(String(id))
    return t(entry?.partial ? 'c6OrgDict.user.loaded' : 'c6OrgDict.user.total', {
      count: entry?.count ?? 0
    })
  }

  function choose(row: DeptNode) {
    if (row.id == null) return
    emit('select', row.id)
    open.value = false
  }
  function reset() {
    keyword.value = ''
    open.value = false
    emit('select')
  }
</script>

<style scoped>
  .is-expanded {
    transform: rotate(180deg);
  }

  .dept-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
    padding-right: 12px;
    border-right: 1px solid var(--el-border-color-lighter);
  }

  .dept-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 36px;
    color: var(--el-text-color-primary);
  }

  .dept-browser {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }

  .dept-browser :deep(.el-tree) {
    overflow: auto;
  }

  .dept-empty {
    padding: 16px 8px;
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  .dept-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dept-count {
    flex-shrink: 0;
    min-width: 24px;
    padding: 0 6px;
    margin: 0 4px;
    font-size: 12px;
    line-height: 20px;
    color: var(--el-text-color-regular);
    text-align: center;
    background: var(--el-fill-color);
    border-radius: 12px;
  }

  small {
    color: var(--el-text-color-regular);
  }

  @media (width <= 900px) {
    .dept-panel {
      padding: 0;
      border: 0;
    }

    .dept-browser {
      max-height: 30vh;
    }
  }
</style>
