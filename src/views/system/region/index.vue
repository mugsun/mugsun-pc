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
      <div class="region-navigation">
        <ElInput
          v-model="keyword"
          clearable
          :aria-label="$t('c6OrgDict.region.search')"
          :placeholder="$t('c6OrgDict.region.search')"
        >
          <template #prefix><ArtSvgIcon icon="ri:search-line" /></template>
        </ElInput>
        <ElBreadcrumb :aria-label="$t('c6OrgDict.region.path')">
          <ElBreadcrumbItem>
            <ElButton link type="primary" data-gate-action="query" @click="focusBranch()">
              {{ $t('pages.system.region.topLevel') }}
            </ElButton>
          </ElBreadcrumbItem>
          <ElBreadcrumbItem v-for="item in ancestry" :key="item.code">
            <ElButton link type="primary" data-gate-action="query" @click="focusBranch(item.code)">
              {{ item.name || item.code }}
            </ElButton>
          </ElBreadcrumbItem>
        </ElBreadcrumb>
      </div>
      <ElAlert
        v-if="failed"
        type="error"
        :closable="false"
        :title="$t('common.session.loadFailed')"
      >
        <ElButton link data-gate-action="query" @click="retry">{{
          $t('common.session.retry')
        }}</ElButton>
      </ElAlert>
      <ElAlert
        v-else-if="!loading && tableData.length === 0"
        :title="$t('pages.system.region.empty')"
        type="info"
        show-icon
        :closable="false"
        style="margin-bottom: 12px"
      />

      <div class="region-table-wrap">
        <ElTable
          v-loading="loading"
          :key="`region-${tableRevision}-${branch}-${searching}`"
          :data="visibleRows"
          highlight-current-row
          :current-row-key="selectedCode"
          @row-click="selectRegion"
          height="100%"
          row-key="code"
          :border="isBorder"
          :stripe="isZebra"
          :size="tableSize"
          :header-cell-style="headerCellStyle"
          :lazy="!searching"
          :load="loadChildren"
          :tree-props="{ children: 'children', hasChildren: 'hasChildren' }"
        >
          <template #empty>
            <span v-if="!loading && !failed">
              {{ searching ? $t('c6OrgDict.region.empty') : $t('common.noData') }}
            </span>
          </template>
          <ElTableColumn
            prop="name"
            :label="$t('pages.system.region.fields.name')"
            min-width="240"
            :fixed="narrow ? false : 'left'"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">
              <ElButton link data-gate-action="query" @click.stop="selectRegion(row)">
                <template
                  v-for="(segment, i) in splitHighlightSegments(row.name ?? '', keyword)"
                  :key="i"
                >
                  <mark v-if="segment.matched" class="region-highlight">{{ segment.text }}</mark>
                  <template v-else>{{ segment.text }}</template>
                </template>
              </ElButton>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="code"
            :label="$t('pages.system.region.fields.code')"
            min-width="160"
            class-name="font-mono-code"
            show-overflow-tooltip
          >
            <template v-slot:default="{ row }">
              <template
                v-for="(segment, i) in splitHighlightSegments(row.code ?? '', keyword)"
                :key="i"
              >
                <mark v-if="segment.matched" class="region-highlight">{{ segment.text }}</mark>
                <template v-else>{{ segment.text }}</template>
              </template>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('pages.system.region.fields.level')" width="104" align="center">
            <template v-slot:default="{ row }">{{ levelText(row.regionLevel) }}</template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('pages.system.region.fields.operation')"
            width="248"
            :fixed="narrow ? false : 'right'"
          >
            <template v-slot:default="{ row }">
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
            :placeholder="$t('c6OrgDict.region.placeholder')"
          />
          <small v-if="inferredLevel" class="level-hint">{{ levelText(inferredLevel) }}</small>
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

  import {
    buildRegionAncestry,
    inferRegionLevel,
    splitHighlightSegments,
    validateRegionCode,
    type RegionNode,
    type RegionRecord
  } from './regionCodeUtils'

  defineOptions({ name: 'Region' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const { isBorder, isZebra, tableSize, isHeaderBackground } = storeToRefs(useTableStore())
  const headerCellStyle = computed(() => ({
    background: isHeaderBackground.value ? 'var(--art-table-header-bg)' : 'var(--default-box-color)'
  }))

  type RegionRow = RegionNode & { hasChildren: boolean; regionLevel: number }
  const tableData = ref<RegionRow[]>([])
  const loadedChildren = reactive(new Map<string, RegionRow[]>())
  const loadedRows = computed(() => tableData.value.concat(...loadedChildren.values()))
  const selectedCode = ref('')
  const branch = ref('')
  const keyword = ref('')
  const searching = computed(() => !!keyword.value.trim())
  const failed = ref(false)
  const ancestry = computed(() => buildRegionAncestry(loadedRows.value, selectedCode.value))
  const visibleRows = computed(() => {
    if (searching.value) {
      const query = keyword.value.trim().toLowerCase()
      return loadedRows.value.filter(
        (row) => row.code.includes(query) || row.name?.toLowerCase().includes(query)
      )
    }
    if (!branch.value) return tableData.value
    return loadedRows.value.filter((row) => row.code === branch.value)
  })
  const selectRegion = (row: RegionRecord) => {
    selectedCode.value = row.code ?? ''
  }
  const focusBranch = (code = '') => {
    keyword.value = ''
    selectedCode.value = code
    branch.value = code
  }
  const tableRevision = ref(0)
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

  const form = reactive<RegionRecord>({
    id: undefined,
    name: '',
    code: '',
    parentCode: '0',
    regionLevel: 1,
    sort: 0
  })

  const inferredLevel = computed(() => inferRegionLevel(form.code ?? ''))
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
        validator: (_rule, value: string, done) => {
          if (!value) return done()
          if (!validateRegionCode(value)) return done(new Error(t('c6OrgDict.region.invalid')))
          if (!editing.value && !validateRegionCode(value, form.parentCode)) {
            const hint =
              form.parentCode === '0'
                ? t('c6OrgDict.region.province')
                : t('c6OrgDict.region.parent', { code: form.parentCode })
            return done(new Error(hint))
          }
          done()
        },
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

  const mapNodes = (list: RegionRecord[], parentCode: string): RegionRow[] =>
    list.flatMap((row) => {
      if (!row.code) return []
      const regionLevel = row.regionLevel ?? inferRegionLevel(row.code) ?? 1
      return [
        {
          ...row,
          code: row.code,
          parentCode,
          name: row.name ?? row.code,
          regionLevel,
          hasChildren: !row.leaf && regionLevel < 5
        }
      ]
    })

  let generation = 0
  const loadRoot = async (): Promise<void> => {
    const seq = ++generation
    loading.value = true
    failed.value = false
    try {
      const roots = await fetchRegionLazyTree('0')
      if (seq !== generation) return
      loadedChildren.clear()
      focusBranch()
      tableData.value = mapNodes(roots || [], '0')
      tableRevision.value++
    } catch {
      if (seq === generation) failed.value = true
    } finally {
      if (seq === generation) loading.value = false
    }
  }

  const loadChildren = async (
    row: RegionRow,
    _node: unknown,
    resolve: (data: RegionRow[]) => void
  ): Promise<void> => {
    const seq = generation
    selectRegion(row)
    try {
      const children =
        loadedChildren.get(row.code) ??
        mapNodes((await fetchRegionLazyTree(row.code)) || [], row.code)
      if (seq !== generation) return
      loadedChildren.set(row.code, children)
      resolve(children)
    } catch {
      if (seq === generation) {
        failed.value = true
        resolve([])
      }
    }
  }

  const retry = () => loadRoot()

  onMounted(loadRoot)

  onDeactivated(() => {
    dialogVisible.value = false
    ElMessageBox.close()
  })

  const showDialog = (row: RegionRecord | null): void => {
    editing.value = false
    parentName.value = row ? row.name || row.code || '' : t('pages.system.region.topLevel')
    Object.assign(form, {
      id: undefined,
      name: '',
      code: '',
      parentCode: row ? row.code : '0',
      regionLevel: (row?.regionLevel ?? 0) + 1,
      sort: 0
    })
    markClean()
    dialogVisible.value = true
  }

  const openEdit = (row: RegionRecord): void => {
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
      await fetchSaveRegion({
        ...form,
        regionLevel: editing.value ? form.regionLevel : inferredLevel.value
      })
      dialogVisible.value = false
      ElMessage.success(t('pages.system.region.saveSuccess'))
      await loadRoot()
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      dialogSaving.value = false
    }
  }

  const remove = (row: RegionRecord): void => {
    const id = row.id
    if (id == null) return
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
        await fetchRemoveRegion(id)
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

  .region-navigation {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    margin-bottom: 12px;
  }

  .region-navigation .el-input {
    width: min(100%, 320px);
  }

  .region-navigation :deep(.el-breadcrumb) {
    display: flex;
    flex-wrap: wrap;
    row-gap: 8px;
  }

  .region-highlight {
    color: var(--el-text-color-primary);
    background-color: var(--el-color-warning-light-5);
    border-radius: 2px;
  }

  .level-hint {
    color: var(--el-text-color-regular);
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
