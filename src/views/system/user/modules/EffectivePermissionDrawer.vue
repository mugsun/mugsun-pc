<template>
  <ElDrawer
    :model-value="userId != null"
    :title="t('pages.system.user.effectiveTitle')"
    size="min(760px, 94vw)"
    append-to-body
    destroy-on-close
    @update:model-value="!$event && (userId = null)"
  >
    <ElSkeleton v-if="status === 'loading'" animated :rows="6" />
    <ElAlert
      v-else-if="status === 'error'"
      type="error"
      :closable="false"
      :title="t('common.session.loadFailed')"
    >
      <ElButton data-gate-action="query" @click="load">{{ t('common.session.retry') }}</ElButton>
    </ElAlert>
    <div v-else-if="data" class="permission-body">
      <header class="badge-row">
        <strong>{{ data.username }}</strong>
        <span>{{ data.nickName || '—' }}</span>
        <ElTag v-if="data.isSuperAdmin" type="warning">{{
          t('pages.system.user.effectiveSuper')
        }}</ElTag>
      </header>
      <div class="badge-row">
        <span>{{ t('pages.system.user.effectiveRoles') }}</span>
        <ElTag v-for="role in data.roles" :key="role.id" type="info">
          {{ role.roleName }} · {{ role.roleCode }}
        </ElTag>
        <span v-if="!data.roles.length">{{ t('pages.system.user.effectiveNoRoles') }}</span>
      </div>
      <ElInput
        v-model="keyword"
        clearable
        :placeholder="t('pages.system.user.effectiveSearch')"
        :aria-label="t('pages.system.user.effectiveSearch')"
      />
      <ElTabs v-model="tab">
        <ElTabPane
          v-for="key in tabs"
          :key="key"
          :name="key"
          :label="t('pages.system.user.' + key)"
        />
      </ElTabs>
      <section v-if="summary" class="scope-summary">
        <div class="badge-row">
          <strong>{{ t('pages.system.user.scopeSummary') }}</strong>
          <ElTag :type="summary.restricted ? 'warning' : 'success'" size="small">
            {{
              t(
                summary.restricted
                  ? 'pages.system.user.restricted'
                  : 'pages.system.user.unrestricted'
              )
            }}
          </ElTag>
          <ElTag size="small" type="info">
            {{
              t(summary.hasCustomSql ? 'pages.system.user.withSql' : 'pages.system.user.withoutSql')
            }}
          </ElTag>
        </div>
        <dl>
          <dt>{{ t('pages.system.user.mergedScope') }}</dt>
          <dd
            ><strong>{{ scopeList(summary.effectiveScopeTypes) }}</strong></dd
          >
          <dt>{{ t('pages.system.user.roleScopes') }}</dt>
          <dd>
            <div v-for="role in summary.roleScopes" :key="role.roleId">
              {{ role.roleName }} · {{ scopeName(role.scopeType) }}
            </div>
            <span v-if="!summary.roleScopes.length">{{
              t('pages.system.user.effectiveNoRoles')
            }}</span>
          </dd>
          <dt>{{ t('pages.system.user.tableScopes') }}</dt>
          <dd>
            <div
              v-for="table in summary.tableScopes"
              :key="JSON.stringify([table.resourceCode, table.tableName])"
              class="table-scope"
            >
              <code>{{ [table.resourceCode, table.tableName].filter(Boolean).join(' · ') }}</code>
              <span>
                {{ scopeName(table.configuredScopeType) }} →
                {{
                  table.effectiveScopeTypes.length
                    ? scopeList(table.effectiveScopeTypes)
                    : scopeName(table.effectiveScopeType)
                }}
              </span>
            </div>
            <span v-if="!summary.tableScopes.length">{{
              t('pages.system.user.noTableScopes')
            }}</span>
          </dd>
        </dl>
      </section>
      <ArtEmptyState
        v-if="!rows.length"
        scene="empty-data"
        size="compact"
        :description="t('pages.system.user.effectiveEmpty')"
      />
      <article v-for="row in rows" :key="row.id" class="grant">
        <strong>{{ row.name }}</strong>
        <code v-if="row.code">{{ row.code }}</code>
        <div class="badge-row">
          <span>{{ t('pages.system.user.effectiveSource') }}</span>
          <ElTag v-for="role in row.roles" :key="role" size="small">{{ role }}</ElTag>
          <span v-if="!row.roles.length">—</span>
        </div>
      </article>
    </div>
  </ElDrawer>
</template>

<script setup lang="ts">
  import { computed, onDeactivated, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { fetchUserEffectivePermissions, type UserEffectivePermissions } from '@/api/system-manage'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'

  const { t } = useI18n()
  const userId = defineModel<string | number | null>({ required: true })
  const { data, status, run, reset } = useAsyncSession<UserEffectivePermissions, string | number>()
  const tabs = ['menus', 'permissions', 'dataScopes', 'apiScopes'] as const
  const tab = ref<(typeof tabs)[number]>('menus')
  const summary = computed(() =>
    tab.value === 'dataScopes' ? data.value?.effectiveDataScope : null
  )
  const scopeKeys: Record<number, string> = {
    1: 'scopeAll',
    2: 'scopeDept',
    3: 'scopeDeptChild',
    4: 'scopeSelf',
    5: 'scopeCustomDept',
    6: 'scopeCustomRule'
  }
  function scopeName(type: number | null) {
    if (type == null) return '—'
    return scopeKeys[type] ? t('pages.system.dataScope.' + scopeKeys[type]) : String(type)
  }
  const scopeList = (types: number[]) => types.map(scopeName).join(' · ') || '—'
  const keyword = ref('')
  function load() {
    const id = userId.value
    if (id == null) return reset()
    void run(id, () => fetchUserEffectivePermissions(id))
  }
  watch(
    userId,
    () => {
      keyword.value = ''
      tab.value = 'menus'
      load()
    },
    { immediate: true, flush: 'sync' }
  )
  onDeactivated(() => {
    userId.value = null
  })

  const grants = computed(() =>
    (data.value?.[tab.value] ?? []).map((item) => {
      const roles = item.sourceRoleNames
      if ('perm' in item) return { id: item.perm, name: item.menuName, code: item.perm, roles }
      if ('name' in item)
        return {
          id: item.id,
          name: item.name,
          code: [item.perms, item.path].filter(Boolean).join(' · '),
          roles
        }
      const scope = 'scopePath' in item ? item.scopePath : item.scopeType
      return {
        id: item.id,
        name: item.scopeName,
        code: [item.resourceCode, scope].join(' · '),
        roles
      }
    })
  )
  const rows = computed(() => {
    const term = keyword.value.trim().toLowerCase()
    return grants.value.filter((row) =>
      [row.name, row.code, ...row.roles].join(' ').toLowerCase().includes(term)
    )
  })
</script>

<style scoped>
  .permission-body {
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  .badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  strong {
    color: var(--el-text-color-primary);
  }

  .badge-row :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    padding-block: 4px;
    line-height: 1.4;
    white-space: normal;
  }

  .grant {
    display: grid;
    gap: 8px;
    padding-top: 12px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  .scope-summary {
    padding: 12px;
    margin-top: 12px;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .scope-summary dl {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 8px 12px;
    margin: 0;
    line-height: 1.5;
  }

  .scope-summary dd {
    margin: 0;
  }

  .table-scope {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
  }

  .table-scope + .table-scope {
    margin-top: 4px;
  }

  @media (width <= 600px) {
    .scope-summary dl {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 4px;
    }

    .scope-summary dt {
      font-weight: 600;
    }
  }

  .permission-body :deep(.el-tabs__header) {
    margin-bottom: 0;
  }
</style>
