<!-- 行政区划页（懒加载树 + 导入导出，对接 /system/region） -->
<template>
  <div class="region-page art-full-height">
    <ElCard class="art-table-card">
      <ArtTableHeader
        :loading="loading"
        layout="refresh,size,fullscreen,settings"
        class="region-header"
        @refresh="loadRoot"
      >
        <template #left>
          <ElButton
            data-gate-action="create"
            v-perm="'sys:region:save'"
            type="primary"
            @click="showDialog(null)"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('pages.system.region.addProvince')
            }}</ElButton
          >
          <ElButton
            data-gate-action="export"
            v-perm="'sys:region:export'"
            :loading="exporting"
            @click="doExport"
            ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('pages.system.region.export')
            }}</ElButton
          >
          <ElButton
            data-gate-action="import"
            v-perm="'sys:region:import'"
            :loading="templating"
            @click="doTemplate"
            ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
              $t('pages.system.region.template')
            }}</ElButton
          >
          <ElButton
            data-gate-action="import"
            v-perm="'sys:region:import'"
            :loading="importing"
            @click="triggerImport"
            ><ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
              $t('pages.system.region.import')
            }}</ElButton
          >
          <input
            ref="fileInput"
            type="file"
            accept=".xlsx"
            style="display: none"
            @change="onFile"
          />
        </template>
      </ArtTableHeader>
      <ElAlert
        v-if="!loading && tableData.length === 0"
        :title="$t('pages.system.region.empty')"
        type="info"
        show-icon
        :closable="false"
        style="margin-bottom: 12px"
      />

      <div class="region-table-wrap">
        <ElTable
          v-loading="loading"
          :key="tableKey"
          :data="tableData"
          height="100%"
          row-key="code"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          lazy
          :load="loadChildren"
          :tree-props="{ children: 'children', hasChildren: 'hasChildren' }"
        >
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.region.fields.name')"
            min-width="240"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="code"
            :label="$t('pages.system.region.fields.code')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.region.fields.level')" width="104" align="center">
            <template #default="{ row }">{{ levelText(row.regionLevel) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.region.fields.operation')"
            width="248"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="create"
                v-if="row.regionLevel < 5"
                v-perm="'sys:region:save'"
                link
                type="primary"
                @click="showDialog(row)"
                ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                  $t('pages.system.region.addChild')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:region:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.region.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:region:remove'"
                link
                type="danger"
                @click="remove(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.region.delete')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
    </ElCard>

    <ElDialog
      v-if="dialogVisible"
      v-model="dialogVisible"
      :before-close="beforeClose"
      :title="editing ? $t('pages.system.region.editRegion') : $t('pages.system.region.addRegion')"
      width="min(460px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto">
        <ElFormItem :label="$t('pages.system.region.fields.parent')">
          <ElInput :model-value="parentName" disabled />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.region.fields.name')" prop="name">
          <ElInput v-model="form.name" :placeholder="$t('pages.system.region.placeholder.name')" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.region.fields.code')" prop="code">
          <ElInput
            v-model="form.code"
            :disabled="editing"
            :placeholder="$t('pages.system.region.placeholder.code')"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="dialogSaving" @click="handleCancel">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton
          data-gate-action="edit"
          type="primary"
          :loading="dialogSaving"
          :disabled="dialogSaving"
          @click="submit"
          >{{ $t('table.form.submit') }}</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { useFormDirtyGuard } from '@/hooks/core/useFormDirtyGuard'
  import { ref, reactive, computed, onMounted, onDeactivated } from 'vue'
  import { storeToRefs } from 'pinia'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance, FormRules } from 'element-plus'
  import ArtTableHeader from '@/components/core/tables/art-table-header/index.vue'
  import { useTableStore } from '@/store/modules/table'
  import {
    fetchRegionLazyTree,
    fetchSaveRegion,
    fetchRemoveRegion,
    exportRegion,
    exportRegionTemplate,
    importRegion
  } from '@/api/system-manage'
  import { ElMessage, ElMessageBox } from 'element-plus'

  defineOptions({ name: 'Region' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  const tableData = ref<any[]>([])
  const tableKey = ref(0)
  const loading = ref(true)
  const importing = ref(false)
  const exporting = ref(false)
  const templating = ref(false)
  const editing = ref(false)
  const dialogVisible = ref(false)
  const dialogSaving = ref(false)
  const parentName = ref(t('pages.system.region.topLevel'))
  const formRef = ref<FormInstance>()
  const fileInput = ref<HTMLInputElement>()

  const form = reactive<Record<string, any>>({
    id: undefined,
    name: '',
    code: '',
    parentCode: '0',
    regionLevel: 1,
    sort: 0
  })

  const rules = computed<FormRules>(() => ({
    name: [
      {
        required: true,
        message: t('pages.system.region.placeholder.name'),
        trigger: ['blur', 'change']
      }
    ],
    code: [
      {
        required: true,
        message: t('pages.system.region.codeRequired'),
        trigger: ['blur', 'change']
      },
      {
        pattern: /^[0-9]{2,12}$/,
        message: t('pages.system.region.codeRule'),
        trigger: ['blur', 'change']
      }
    ]
  }))

  const { markClean, beforeClose } = useFormDirtyGuard(() => form, {
    enabled: dialogVisible
  })
  const handleCancel = () =>
    beforeClose(() => {
      dialogVisible.value = false
    })

  const levelText = (l?: number | null): string =>
    (l == null
      ? undefined
      : {
          1: t('pages.system.region.levels.province'),
          2: t('pages.system.region.levels.city'),
          3: t('pages.system.region.levels.district'),
          4: t('pages.system.region.levels.town'),
          5: t('pages.system.region.levels.village')
        }[l]) || '—'

  const mapNodes = (list: any[]): any[] => list.map((r) => ({ ...r, hasChildren: !r.leaf }))

  const loadRoot = async (): Promise<void> => {
    loading.value = true
    try {
      tableData.value = mapNodes((await fetchRegionLazyTree('0')) || [])
      tableKey.value++
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  const loadChildren = async (
    row: any,
    _node: any,
    resolve: (data: any[]) => void
  ): Promise<void> => {
    try {
      const children = mapNodes((await fetchRegionLazyTree(row.code)) || [])
      resolve(children)
    } catch {
      resolve([])
    }
  }

  onMounted(loadRoot)

  onDeactivated(() => {
    dialogVisible.value = false
    ElMessageBox.close()
  })

  const showDialog = (row: any): void => {
    editing.value = false
    parentName.value = row ? row.name : t('pages.system.region.topLevel')
    Object.assign(form, {
      id: undefined,
      name: '',
      code: '',
      parentCode: row ? row.code : '0',
      regionLevel: row ? row.regionLevel + 1 : 1,
      sort: 0
    })
    markClean()
    dialogVisible.value = true
  }

  const openEdit = (row: any): void => {
    editing.value = true
    parentName.value =
      !row.parentCode || row.parentCode === '0' ? t('pages.system.region.topLevel') : row.parentCode
    Object.assign(form, {
      id: row.id,
      name: row.name,
      code: row.code,
      parentCode: row.parentCode || '0',
      regionLevel: row.regionLevel,
      sort: row.sort || 0
    })
    markClean()
    dialogVisible.value = true
  }

  const submit = async (): Promise<void> => {
    if (!formRef.value || dialogSaving.value) return
    try {
      await formRef.value.validate()
    } catch {
      return
    }
    dialogSaving.value = true
    try {
      await fetchSaveRegion({ ...form })
      dialogVisible.value = false
      ElMessage.success(t('pages.system.region.saveSuccess'))
      await loadRoot()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }

  const remove = (row: any): void => {
    ElMessageBox.confirm(
      t('pages.system.region.deleteConfirm', { name: row.name }),
      t('pages.system.region.deleteRegion'),
      {
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
        type: 'warning'
      }
    )
      .then(async () => {
        await fetchRemoveRegion(row.id)
        ElMessage.success(t('pages.system.region.deleteSuccess'))
        loadRoot()
      })
      .catch(() => {})
  }

  const doTemplate = async (): Promise<void> => {
    templating.value = true
    try {
      await exportRegionTemplate()
      ElMessage.success(t('pages.system.region.exportSuccess'))
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      templating.value = false
    }
  }

  const doExport = async (): Promise<void> => {
    exporting.value = true
    try {
      await exportRegion()
      ElMessage.success(t('pages.system.region.exportSuccess'))
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      exporting.value = false
    }
  }

  const triggerImport = (): void => fileInput.value?.click()

  const onFile = async (e: Event): Promise<void> => {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    importing.value = true
    try {
      const count = await importRegion(file)
      ElMessage.success(t('pages.system.region.importSuccess', { count }))
      loadRoot()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      importing.value = false
      // 无论成败都清空选择，导入失败后重选同一文件才能再次触发 change
      input.value = ''
    }
  }
</script>

<style scoped>
  /* 卡片体改为纵向 flex，懒加载树表区占满剩余高度并由 ElTable 内部滚动，空态垂直居中 */
  .region-page :deep(.art-table-card > .el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .region-header {
    flex-shrink: 0;
    margin-bottom: 12px;
  }

  .region-table-wrap {
    flex: 1;
    min-height: 0;
  }
</style>
