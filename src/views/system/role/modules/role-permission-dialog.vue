<!-- 角色菜单授权弹窗（对接后端 /system/role/grant，el-tree 勾选 + /menu-ids 回显） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeGrantClose"
    :title="dialogTitle"
    width="min(560px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <ElAlert v-if="failed" type="error" :closable="false" :title="$t('common.session.loadFailed')">
      <ElButton data-gate-action="query" type="primary" link @click="retry">{{
        $t('common.session.retry')
      }}</ElButton>
    </ElAlert>
    <p v-if="changes.added || changes.removed" role="status">{{
      $t('common.session.changes', changes)
    }}</p>
    <section
      v-if="!failed && !loading"
      data-testid="role-perm-diff-panel"
      class="grant-review"
      aria-live="polite"
    >
      <ElAlert
        v-if="diff.highRisk"
        data-testid="role-perm-risk"
        :title="t('c5RbacTenant.role.risk', { count: diff.removed.total })"
        type="warning"
        show-icon
        :closable="false"
      />
      <details v-for="side in sides" :key="side">
        <summary>
          <strong :class="side">{{ t('c5RbacTenant.' + side) }} {{ diff[side].total }}</strong>
          <span v-for="(count, kind) in diff[side].counts" :key="kind">
            {{ t('c5RbacTenant.role.' + kind) }} {{ count }}
          </span>
        </summary>
        <div v-if="diff[side].total" class="grant-items">
          <ElTag
            v-for="item in diff[side].nodes"
            :key="item.id"
            :type="side === 'added' ? 'success' : 'danger'"
            :title="item.id"
            size="small"
          >
            {{ t('c5RbacTenant.role.' + item.category) }} · {{ item.menuName }}
            <code v-if="item.code">{{ item.code }}</code>
          </ElTag>
        </div>
      </details>
    </section>
    <div v-if="!failed" class="art-tree-panel" :inert="!canSave || reviewing">
      <div class="art-tree-panel__header perm-tree-header">
        <ElInput
          v-model="filterText"
          size="small"
          clearable
          class="perm-tree-filter"
          :placeholder="t('c5RbacTenant.role.search')"
        >
          <template #prefix>
            <ArtSvgIcon icon="ri:search-line" class="perm-tree-search-icon" />
          </template>
        </ElInput>
        <div class="perm-tree-actions">
          <ElButton
            data-gate-action="toggle"
            data-testid="role-selected-only"
            size="small"
            :aria-pressed="selectedOnly"
            :type="selectedOnly ? 'primary' : 'default'"
            @click="toggleSelectedOnly"
            >{{ t('c5RbacTenant.role.selected') }}</ElButton
          >
          <ElButton
            data-gate-ignore="shell"
            size="small"
            link
            type="primary"
            @click="selectAllNodes"
            >{{ $t('pages.system.topMenu.selectAll') }}</ElButton
          >
          <ElButton data-gate-ignore="shell" size="small" link @click="clearAllNodes">{{
            $t('pages.system.topMenu.clearChecked')
          }}</ElButton>
          <ElButton data-gate-ignore="shell" size="small" link @click="toggleExpandAll">{{
            allExpanded ? $t('pages.system.menu.collapseAll') : $t('pages.system.menu.expandAll')
          }}</ElButton>
        </div>
        <span class="art-tree-panel__count">{{ selectedCountText }}</span>
      </div>
      <div v-loading="loading" class="art-tree-panel__body perm-tree-body">
        <ElTree
          v-if="menuTree.length"
          :key="generation"
          ref="treeRef"
          class="perm-tree"
          :data="menuTree"
          :aria-label="$t('pages.system.menu.fields.menuName')"
          node-key="id"
          show-checkbox
          check-strictly
          default-expand-all
          :filter-node-method="filterNode"
          :props="{ label: 'menuName', children: 'children' }"
          @check="handleCheck"
        >
          <template #default="{ data }">
            <span class="el-tree-node__label">{{ data.menuName }}</span>
            <ElTag size="small" type="info" class="grant-kind">
              {{ t('c5RbacTenant.role.' + grantCategory(data)) }}
            </ElTag>
            <code v-if="permissionCode(data)" class="grant-code">{{ permissionCode(data) }}</code>
          </template>
        </ElTree>
        <p v-else-if="!loading" role="status">{{ $t('common.noData') }}</p>
      </div>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="cancelGrant">{{ $t('common.cancel') }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :disabled="!canSave || !menuTree.length"
          :loading="submitting"
          @click="handleSubmit"
          >{{ $t('pages.system.role.save') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script lang="ts">
  import { shallowRef, onDeactivated, onBeforeUnmount, computed, nextTick, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessageBox } from 'element-plus'
  import { useAsyncSession } from '@/hooks/core/useAsyncSession'

  import type { Ref } from 'vue'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'

  type GrantId = string | number

  // 仅跟踪实际授权差异。异步回显、过滤和展开树都不会产生脏态。
  export function useGrantDirtyGuard(
    visible: Ref<boolean>,
    changes: Readonly<Ref<{ added: number; removed: number }>>,
    generation: Readonly<Ref<number>>
  ) {
    const { confirmDiscard, markClean } = useFormDirtyGuard(
      () => changes.value.added > 0 || changes.value.removed > 0,
      { enabled: visible }
    )
    const beforeGrantClose = async (done: () => void) => {
      const current = generation.value
      if (!(await confirmDiscard()) || !visible.value || generation.value !== current) return
      markClean(false)
      done()
    }
    const cancelGrant = () =>
      beforeGrantClose(() => {
        visible.value = false
      })
    return { beforeGrantClose, cancelGrant }
  }

  // 同一套集合审阅也用于角色的自定义部门，数字与字符串形式的同一 ID 只计一次。
  export function useGrantReview(baseline: () => GrantId[], draft: () => GrantId[]) {
    const { t } = useI18n()
    const changes = computed(() => {
      const before = new Set(baseline().map(String))
      const after = new Set(draft().map(String))
      return {
        added: [...after].filter((id) => !before.has(id)).length,
        removed: [...before].filter((id) => !after.has(id)).length
      }
    })
    let pending: symbol | undefined
    const cancelReview = () => {
      if (!pending) return
      pending = undefined
      ElMessageBox.close()
    }
    onBeforeUnmount(cancelReview)
    onDeactivated(cancelReview)
    const review = async (name: string) => {
      if (!baseline().length || draft().length) return true
      const request = Symbol()
      pending = request
      try {
        await ElMessageBox.confirm(
          t('common.session.clearConfirm', { name, count: changes.value.removed }),
          t('common.session.clearTitle'),
          {
            type: 'warning',
            confirmButtonText: t('common.confirm'),
            cancelButtonText: t('common.cancel')
          }
        )
        return request === pending
      } catch {
        return false
      } finally {
        if (request === pending) pending = undefined
      }
    }
    return { changes, review, cancelReview }
  }

  // 复用树及复选框的授权编辑逻辑。树的回显也是初始化的一部分，失败不能降级成空授权。
  export function useGrantEditor<Option, Id extends GrantId = GrantId>(
    load: (target: GrantId) => Promise<{ options: Option[]; checked: Id[] }>,
    restore?: (ids: Id[]) => Id[]
  ) {
    const session = useAsyncSession<Id[], GrantId>()
    const options = shallowRef<Option[]>([])
    const checked = shallowRef<Id[]>([])
    const saving = ref(false)
    const loading = computed(() => session.status.value === 'loading')
    const failed = computed(() => session.status.value === 'error')
    const canSave = computed(() => session.status.value === 'ready' && !saving.value)
    const { changes, review, cancelReview } = useGrantReview(
      () => session.data.value ?? [],
      () => checked.value
    )
    const close = () => {
      session.reset()
      cancelReview()
      options.value = []
      checked.value = []
      saving.value = false
    }
    const open = (id: GrantId) => {
      close()
      return session.run(
        id,
        async (signal) => {
          const value = await load(id)
          if (
            !Array.isArray(value.options) ||
            !Array.isArray(value.checked) ||
            !value.checked.every((key) => typeof key === 'string' || typeof key === 'number')
          ) {
            throw new Error('Invalid grant data')
          }
          if (signal.aborted) return []
          options.value = value.options
          if (restore && (value.options.length || value.checked.length)) {
            await nextTick()
            if (signal.aborted) return []
            const actual = new Set(restore(value.checked).map(String))
            const expected = new Set(value.checked.map(String))
            if (actual.size !== expected.size || [...expected].some((key) => !actual.has(key))) {
              throw new Error('Incomplete grant tree')
            }
          }
          return [...value.checked]
        },
        {
          onSuccess: (ids) => {
            checked.value = [...ids]
          }
        }
      )
    }
    const retry = () => {
      if (failed.value && session.targetKey.value != null) void open(session.targetKey.value)
    }
    const submit = async (name: string, write: (id: GrantId, ids: Id[]) => Promise<void>) => {
      const id = session.targetKey.value
      if (!canSave.value || id == null) return false
      const seq = session.seq.value
      const ids = [...checked.value]
      saving.value = true
      try {
        if (!(await review(name)) || seq !== session.seq.value) return false
        await write(id, ids)
        return seq === session.seq.value
      } catch {
        // 保存失败保留草稿，允许修正或重试。
        return false
      } finally {
        if (seq === session.seq.value) saving.value = false
      }
    }
    onDeactivated(close)
    return {
      options,
      checked,
      loading,
      failed,
      canSave,
      saving,
      changes,
      open,
      retry,
      close,
      submit,
      generation: session.seq
    }
  }
</script>

<script setup lang="ts">
  import { ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { fetchMenuTree } from '@/api/system-manage'
  import { fetchRoleMenuIds, grantRole } from '@/api/role'
  import {
    checkedGrantTree,
    diffGrants,
    grantCategory,
    permissionCode,
    visibleGrantIds,
    type RoleDialogRow,
    type MenuNode
  } from './roleGrantDiff'

  interface Props {
    visible: boolean
    roleData?: Pick<RoleDialogRow, 'id' | 'roleName'>
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => {
      if (!value) close()
      emit('update:visible', value)
    }
  })

  const dialogTitle = computed(() => {
    const roleName = props.roleData?.roleName
    return roleName
      ? `${t('pages.system.role.grantTitle')} — ${roleName}`
      : t('pages.system.role.grantTitle')
  })

  const baseline = shallowRef<GrantId[]>([])
  interface TreeNodeInstance {
    data: MenuNode
    checked: boolean
    expanded: boolean
    level: number
    childNodes: TreeNodeInstance[]
    parent?: TreeNodeInstance
  }
  interface TreeInstance {
    getCheckedKeys(leafOnly?: boolean): Array<number | string>
    setCheckedKeys(keys: Array<number | string>, leafOnly?: boolean): void
    getNode(id: number | string): TreeNodeInstance | undefined
    setChecked(id: number | string, checked: boolean, deep?: boolean): void
    filter(value: string): void
    store?: { nodesMap?: Record<string, TreeNodeInstance> }
  }
  const treeRef = ref<TreeInstance>()
  const {
    options: menuTree,
    checked,
    loading,
    failed,
    canSave,
    saving: submitting,
    changes,
    open,
    retry,
    close,
    submit,
    generation
  } = useGrantEditor<MenuNode>(
    async (id) => {
      const [options, checked] = await Promise.all([fetchMenuTree(), fetchRoleMenuIds(id)])
      return { options: checkedGrantTree(options), checked }
    },
    (ids) => {
      if (!treeRef.value) throw new Error('Missing menu tree')
      baseline.value = [...ids]
      treeRef.value.setCheckedKeys(ids, false)
      return treeRef.value.getCheckedKeys(false)
    }
  )
  const { beforeGrantClose, cancelGrant } = useGrantDirtyGuard(dialogVisible, changes, generation)
  const filterText = ref('')
  const allExpanded = ref(true)
  const selectedCountText = computed(() =>
    t('common.session.selected', { count: checked.value.length })
  )

  const syncCheckedCount = (): void => {
    if (canSave.value && treeRef.value) checked.value = treeRef.value.getCheckedKeys(false)
  }

  const sides = ['added', 'removed'] as const
  const reviewing = ref(false)
  const diff = computed(() => diffGrants(menuTree.value, baseline.value, checked.value))
  const selectedOnly = ref(false)
  const toggleSelectedOnly = () => {
    selectedOnly.value = !selectedOnly.value
  }
  const visibleIds = computed(() =>
    filterText.value.trim() || selectedOnly.value
      ? visibleGrantIds(
          menuTree.value,
          filterText.value,
          selectedOnly.value ? checked.value : undefined
        )
      : null
  )
  const filterNode = (_value: unknown, data: Record<string, unknown>) =>
    !visibleIds.value || visibleIds.value.has(String(data.id))

  watch(visibleIds, (ids) => treeRef.value?.filter(ids ? 'active' : ''), { flush: 'post' })
  watch(
    generation,
    () => {
      if (reviewing.value) ElMessageBox.close()
      selectedOnly.value = false
      baseline.value = []
    },
    { flush: 'sync' }
  )

  watch(
    () => (props.visible ? props.roleData?.id : null),
    (id) => {
      filterText.value = ''
      allExpanded.value = true
      if (id == null) close()
      else void open(id)
    },
    { immediate: true, flush: 'sync' }
  )
  onDeactivated(() => {
    if (props.visible) dialogVisible.value = false
  })

  const collectNodeIds = (nodes: MenuNode[], out: Array<number | string>): void => {
    for (const item of nodes || []) {
      if (item.id != null) out.push(item.id)
      if (item.children?.length) collectNodeIds(item.children, out)
    }
  }

  const selectAllNodes = (): void => {
    const ids: Array<number | string> = []
    collectNodeIds(menuTree.value, ids)
    treeRef.value?.setCheckedKeys(ids, false)
    syncCheckedCount()
  }

  const clearAllNodes = (): void => {
    treeRef.value?.setCheckedKeys([], false)
    syncCheckedCount()
  }

  const toggleExpandAll = (): void => {
    const next = !allExpanded.value
    allExpanded.value = next
    const nodesMap = treeRef.value?.store?.nodesMap || {}
    Object.values(nodesMap).forEach((node: TreeNodeInstance) => {
      node.expanded = next
    })
  }

  // 树不联动：联动模式下回显角色已有的目录 id 会把整棵子树勾上，原样保存就悄悄扩权。
  // 联动只在用户点击时手动做：勾上带上全部下级和上级；取消带走下级，上级下面没有勾选时一并取消。
  const handleCheck = (data: Record<string, unknown>) => {
    const tree = treeRef.value
    if (!tree || (typeof data.id !== 'string' && typeof data.id !== 'number')) return
    const node = tree.getNode(data.id)
    if (!node) return
    const checked: boolean = node.checked
    const setDescendants = (parent: TreeNodeInstance): void => {
      for (const child of parent.childNodes) {
        tree.setChecked(child.data.id, checked, false)
        setDescendants(child)
      }
    }
    setDescendants(node)
    for (let p = node.parent; p && p.level > 0; p = p.parent) {
      if (checked) tree.setChecked(p.data.id, true, false)
      else if (!p.childNodes.some((c) => c.checked)) tree.setChecked(p.data.id, false, false)
      else break
    }
    syncCheckedCount()
  }

  const handleSubmit = async () => {
    if (!props.visible || !canSave.value || !treeRef.value || reviewing.value) return
    syncCheckedCount()
    if (diff.value.highRisk && checked.value.length) {
      const seq = generation.value
      const name = props.roleData?.roleName || String(props.roleData?.id)
      reviewing.value = true
      try {
        await ElMessageBox.confirm(
          t('c5RbacTenant.role.confirm', { name, count: diff.value.removed.total }),
          t('c5RbacTenant.review'),
          {
            type: 'warning',
            confirmButtonText: t('common.confirm'),
            cancelButtonText: t('common.cancel')
          }
        )
      } catch {
        return
      } finally {
        reviewing.value = false
      }
      if (seq !== generation.value || !props.visible || !canSave.value) return
    }
    if (await submit(props.roleData?.roleName || String(props.roleData?.id), grantRole)) {
      ElMessage.success(t('pages.system.role.grantSuccess'))
      dialogVisible.value = false
      emit('success')
    }
  }
</script>

<style scoped>
  .perm-tree-header {
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .perm-tree-filter {
    flex: 1 1 160px;
    min-width: 140px;
  }

  .perm-tree-search-icon {
    font-size: 13px;
    color: var(--el-text-color-placeholder);
  }

  .perm-tree-actions {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .perm-tree-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  /* 定高内滚杜绝菜单树加载前后弹窗高度跳变（CLS=0），并留足底边距防底行被裁半 */
  .perm-tree-body {
    height: min(440px, 52vh);
    padding-bottom: 14px;
  }

  .grant-review {
    padding: 8px 12px;
    margin-block: 8px;
    font-size: 13px;
    line-height: 1.8;
    background: var(--el-fill-color-lighter);
    border-radius: var(--el-border-radius-base);
  }

  .grant-review summary {
    cursor: pointer;
  }

  .grant-review span,
  .grant-code,
  .grant-kind {
    margin-inline-start: 8px;
  }

  .grant-review .added {
    color: var(--el-color-success);
  }

  .grant-review .removed {
    color: var(--el-color-danger);
  }

  .grant-code {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .grant-items {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 128px;
    overflow: auto;
  }

  .perm-tree-header,
  .perm-tree-actions {
    flex-wrap: wrap;
    min-width: 0;
  }

  .grant-items :deep(.el-tag) {
    max-width: 100%;
    height: auto;
    min-height: 20px;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  .perm-tree-body {
    overflow: auto;
  }

  .perm-tree :deep(.el-tree-node__content) {
    width: max-content;
    min-width: 100%;
  }
</style>
