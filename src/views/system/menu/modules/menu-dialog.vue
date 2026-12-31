<!-- 菜单新增/编辑弹窗（对接后端 /system/menu/submit） -->
<template>
  <ElDialog
    v-model="dialogVisible"
    :before-close="beforeClose"
    :title="type === 'add' ? $t('pages.system.menu.addMenu') : $t('pages.system.menu.editMenu')"
    width="min(680px, 94vw)"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
  >
    <ElForm
      ref="formRef"
      :model="formData"
      :rules="rules"
      :label-width="formLabelWidth"
      class="menu-dialog-form"
    >
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.parent')" prop="parentId">
            <ElSelect v-model="formData.parentId" style="width: 100%">
              <ElOption :label="$t('pages.system.menu.topMenu')" :value="0" />
              <ElOption
                v-for="opt in menuOptions"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </ElSelect>
            <div
              data-testid="menu-parent-breadcrumb"
              class="w-full text-xs text-[var(--el-text-color-regular)]"
              style="min-width: 0; line-height: 1.6; overflow-wrap: anywhere"
              aria-live="polite"
            >
              {{ parentPath.join(' / ') }}
            </div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.menuName')" prop="menuName">
            <ElInput
              v-model="formData.menuName"
              :placeholder="$t('pages.system.menu.placeholder.menuName')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.menuType')" prop="menuType">
            <ElSelect v-model="formData.menuType" style="width: 100%">
              <ElOption :label="$t('pages.system.menu.type.directory')" value="M" />
              <ElOption :label="$t('pages.system.menu.type.menu')" value="C" />
              <ElOption :label="$t('pages.system.menu.type.button')" value="F" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.icon')" prop="icon">
            <IconSelector v-model="formData.icon" style="width: 100%" />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.path')" prop="path">
            <ElInput
              v-model="formData.path"
              :placeholder="$t('pages.system.menu.placeholder.path')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.component')" prop="component">
            <ElInput
              v-model="formData.component"
              :placeholder="$t('pages.system.menu.placeholder.path')"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.permission')" prop="permission">
            <ElInput
              v-model="formData.permission"
              :placeholder="$t('pages.system.menu.placeholder.permission')"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.sort')" prop="sort">
            <ElInputNumber
              v-model="formData.sort"
              :min="0"
              controls-position="right"
              style="width: 100%"
            />
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.isHideForm')" prop="isHide">
            <div class="switch-field">
              <ElSwitch v-model="formData.isHide" :active-value="1" :inactive-value="0" />
              <span class="switch-tip">{{ $t('pages.system.menu.tips.hide') }}</span>
            </div>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.pageCache')" prop="isKeepAlive">
            <div class="switch-field">
              <ElSwitch v-model="formData.isKeepAlive" :active-value="1" :inactive-value="0" />
              <span class="switch-tip">{{ $t('pages.system.menu.tips.keepAlive') }}</span>
            </div>
          </ElFormItem>
        </ElCol>

        <ElCol :xs="24" :sm="12">
          <ElFormItem :label="$t('pages.system.menu.fields.isExternalForm')" prop="isExternal">
            <div class="switch-field">
              <ElSwitch v-model="formData.isExternal" :active-value="1" :inactive-value="0" />
              <span class="switch-tip">{{ $t('pages.system.menu.tips.external') }}</span>
            </div>
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <template #footer>
      <div class="dialog-footer">
        <ElButton data-gate-ignore="shell" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="handleSubmit">{{
          $t('table.form.submit')
        }}</ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<script setup lang="ts">
  import { parentBreadcrumb } from './menuWorkbenchUtils'
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import type { MenuId, MenuForm } from './menuWorkbenchUtils'
  import { useDialogSession } from '@/views/system/role/modules/useDialogSession'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import IconSelector from './icon-selector.vue'
  import type { MenuNode } from './menuWorkbenchUtils'

  interface Props {
    visible: boolean
    type: string
    menuData?: Partial<MenuForm>
    menuTree?: MenuNode[]
    /** 父级保存进行中（防重复提交） */
    saving?: boolean
  }

  interface Emits {
    (e: 'update:visible', value: boolean): void
    (e: 'submit', form: MenuForm): void
  }

  const props = defineProps<Props>()
  const emit = defineEmits<Emits>()

  const { t, locale } = useI18n()

  const formLabelWidth = computed(() => (locale.value === 'en' ? '132px' : '84px'))

  const dialogVisible = computed({
    get: () => props.visible,
    set: (value) => emit('update:visible', value)
  })

  const parentPath = computed(() =>
    parentBreadcrumb(props.menuTree ?? [], formData.parentId, t('pages.system.menu.topMenu'))
  )

  // 上级菜单选项：菜单树扁平化（按层级缩进）；编辑态剔除自身及全部后代（防父级成环致子树蒸发）
  const menuOptions = computed(() => {
    const selfId = formData.id
    const exclude = new Set<MenuId>()
    if (selfId != null) {
      const mark = (nodes: MenuNode[]) => {
        ;(nodes || []).forEach((node) => {
          if (node.id === selfId) {
            const all = (ns: MenuNode[]) =>
              ns.forEach((n) => {
                exclude.add(n.id)
                if (n.children?.length) all(n.children)
              })
            all([node])
          } else if (node.children?.length) {
            mark(node.children)
          }
        })
      }
      mark(props.menuTree || [])
    }
    const out: Array<{ label: string; value: MenuId }> = []
    const walk = (nodes: MenuNode[], prefix: string) => {
      ;(nodes || []).forEach((node) => {
        if (!exclude.has(node.id)) {
          out.push({ label: prefix + node.menuName, value: node.id })
          if (node.children?.length) walk(node.children, prefix + '　')
        }
      })
    }
    walk(props.menuTree || [], '')
    return out
  })

  const formRef = ref<FormInstance>()

  const formData = reactive<MenuForm>({
    id: undefined,
    parentId: 0,
    menuName: '',
    menuType: 'M',
    icon: '',
    path: '',
    component: '',
    permission: '',
    sort: 0,
    isHide: 0,
    isKeepAlive: 1,
    isExternal: 0,
    isPublic: 0
  })

  const rules = computed<FormRules>(() => ({
    menuName: [
      { required: true, message: t('pages.system.menu.placeholder.menuName'), trigger: 'blur' }
    ],
    menuType: [
      { required: true, message: t('pages.system.menu.rules.menuTypeRequired'), trigger: 'change' }
    ]
  }))

  const dirtyGuard = useFormDirtyGuard(() => formData, {
    enabled: dialogVisible
  })
  const { markClean, beforeClose, beginOpen, captureOpen } = useDialogSession(
    dialogVisible,
    dirtyGuard,
    formRef
  )
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  watch(
    () => [props.visible, props.type, props.menuData] as const,
    ([visible]) => {
      if (visible) {
        const d = props.menuData || {}
        Object.assign(formData, {
          id: d.id ?? undefined,
          parentId: d.parentId ?? 0,
          menuName: d.menuName ?? '',
          menuType: d.menuType ?? 'M',
          icon: d.icon ?? '',
          path: d.path ?? '',
          component: d.component ?? '',
          permission: d.permission ?? '',
          sort: d.sort ?? 0,
          isHide: d.isHide ?? 0,
          isKeepAlive: d.isKeepAlive ?? 1,
          isExternal: d.isExternal ?? 0,
          isPublic: d.isPublic ?? 0
        })
        markClean()
        beginOpen()
      }
    },
    { immediate: true }
  )

  const handleSubmit = async () => {
    if (!formRef.value || props.saving) return
    const current = captureOpen()
    await formRef.value.validate((valid) => {
      if (valid && current()) {
        emit('submit', { ...formData })
      }
    })
  }
</script>

<style scoped>
  .menu-dialog-form :deep(.el-form-item) {
    margin-bottom: 16px;
  }

  .switch-field {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: flex-start;
  }

  .switch-tip {
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }
</style>
