<!-- 角色菜单授权弹窗（对接后端 /system/role/grant，el-tree 勾选 + /menu-ids 回显） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :title="dialogTitle"
    width="min(560px, 94vw)"
    align-center
    :close-on-click-modal="false"
  >
    <div class="art-tree-panel">
      <div class="art-tree-panel__header perm-tree-header">
        <ElInput
          v-model="filterText"
          size="small"
          clearable
          class="perm-tree-filter"
          :placeholder="$t('pages.system.menu.placeholder.menuName')"
        >
          <template #prefix>
            <ArtSvgIcon icon="ri:search-line" class="perm-tree-search-icon" />
          </template>
        </ElInput>
        <div class="perm-tree-actions">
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
          ref="treeRef"
          class="perm-tree"
          :data="menuTree"
          :empty-text="loading ? '' : undefined"
          node-key="id"
          show-checkbox
          check-strictly
          default-expand-all
          :filter-node-method="filterNode"
          :props="{ label: 'menuName', children: 'children' }"
          @check="handleCheck"
        />
      </div>
    </div>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="dialogVisible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :disabled="loading"
          :loading="submitting"
          @click="handleSubmit"
          >{{ $t('pages.system.role.save') }}</ElButton
        >
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { computed, nextTick, ref, watch } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElMessage } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { fetchMenuTree } from '@/api/system-manage'
  import { fetchRoleMenuIds, grantRole } from '@/api/role'

  interface Props {
    visible: boolean
    roleData?: Record<string, any>
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'success'): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const dialogTitle = computed(() => {
    const roleName = props.roleData?.roleName
    return roleName
      ? `${t('pages.system.role.grantTitle')} — ${roleName}`
      : t('pages.system.role.grantTitle')
  })

  const treeRef = ref<any>()
  const menuTree = ref<any[]>([])
  const filterText = ref('')
  const allExpanded = ref(true)
  const checkedCount = ref(0)
  const loading = ref(false)
  const submitting = ref(false)
  let loadSeq = 0

  const selectedCountText = computed(() =>
    locale.value === 'en' ? `${checkedCount.value} selected` : `已选 ${checkedCount.value} 项`
  )

  const syncCheckedCount = (): void => {
    checkedCount.value = treeRef.value?.getCheckedKeys(false)?.length ?? 0
  }

  const filterNode = (value: string, data: Record<string, any>): boolean => {
    const keyword = value.trim().toLowerCase()
    if (!keyword) return true
    return String(data.menuName || '')
      .toLowerCase()
      .includes(keyword)
  }

  watch(filterText, (val) => {
    treeRef.value?.filter(val)
  })

  watch(
    () => props.visible,
    async (visible) => {
      if (visible && props.roleData?.id) {
        const seq = ++loadSeq
        filterText.value = ''
        allExpanded.value = true
        checkedCount.value = 0
        loading.value = true
        try {
          const [tree, checkedIds] = await Promise.all([
            fetchMenuTree().then((res) => res || []),
            fetchRoleMenuIds(props.roleData.id).then((res) => res || [])
          ])
          if (seq !== loadSeq || !props.visible) return
          menuTree.value = tree
          await nextTick()
          treeRef.value?.setCheckedKeys(checkedIds, false)
          syncCheckedCount()
        } finally {
          if (seq === loadSeq) loading.value = false
        }
      }
    }
  )

  const collectNodeIds = (nodes: any[], out: Array<number | string>): void => {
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
    Object.values(nodesMap).forEach((node: any) => {
      node.expanded = next
    })
  }

  // 树不联动：联动模式下回显角色已有的目录 id 会把整棵子树勾上，原样保存就悄悄扩权。
  // 联动只在用户点击时手动做：勾上带上全部下级和上级；取消带走下级，上级下面没有勾选时一并取消。
  const handleCheck = (data: { id: number | string }) => {
    const tree = treeRef.value
    const node = tree?.getNode(data.id)
    if (!node) return
    const checked: boolean = node.checked
    const setDescendants = (parent: any) => {
      for (const child of parent.childNodes) {
        tree.setChecked(child.data.id, checked, false)
        setDescendants(child)
      }
    }
    setDescendants(node)
    for (let p = node.parent; p && p.level > 0; p = p.parent) {
      if (checked) tree.setChecked(p.data.id, true, false)
      else if (!p.childNodes.some((c: any) => c.checked)) tree.setChecked(p.data.id, false, false)
      else break
    }
    syncCheckedCount()
  }

  const handleSubmit = async () => {
    if (!treeRef.value || !props.roleData?.id) return
    const menuIds = treeRef.value.getCheckedKeys(false)
    submitting.value = true
    try {
      await grantRole(props.roleData.id, menuIds)
      ElMessage.success(t('pages.system.role.grantSuccess'))
      dialogVisible.value = false
      emit('success')
    } finally {
      submitting.value = false
    }
  }
</script>

<style scoped>
  .perm-tree-header {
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
    flex-shrink: 0;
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
</style>
