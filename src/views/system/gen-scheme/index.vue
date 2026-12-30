<!-- 生成方案：保存一套模块、包名和作者，启用后导入表会自动带上 -->
<template>
  <div class="gen-scheme-page art-full-height">
    <ElCard class="art-table-card">
      <div class="toolbar">
        <ElInput
          v-model="name"
          clearable
          class="name-input"
          :placeholder="$t('pages.system.genScheme.namePlaceholder')"
          @keyup.enter="handleSearch"
        />
        <ElButton data-gate-action="query" @click="handleSearch"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('pages.system.genScheme.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="reset">{{
          $t('pages.system.genScheme.reset')
        }}</ElButton>
        <ElButton
          data-gate-action="create"
          v-perm="'sys:gen-scheme:save'"
          type="primary"
          @click="openCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.genScheme.create')
          }}</ElButton
        >
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:gen-scheme:remove'"
          type="danger"
          :disabled="!selected.length"
          plain
          @click="removeSelected"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.genScheme.removeBatch')
          }}</ElButton
        >
      </div>
      <ElAlert
        v-if="!loading && rows.length === 0"
        type="info"
        :closable="false"
        :title="$t('pages.system.genScheme.empty')"
      />
      <div class="gen-scheme-table-wrap">
        <ElTable
          v-loading="loading"
          :data="rows"
          class="gen-scheme-table"
          height="100%"
          @selection-change="onSelect"
        >
          <ElTableColumn type="selection" width="44" :fixed="fixedLeft" />
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="52"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="schemeName"
            :label="$t('pages.system.genScheme.name')"
            min-width="108"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="schemeCode"
            :label="$t('pages.system.genScheme.code')"
            min-width="112"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="moduleName"
            :label="$t('pages.system.genScheme.module')"
            min-width="80"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="basePackage"
            :label="$t('pages.system.genScheme.basePackage')"
            min-width="140"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="author"
            :label="$t('pages.system.genScheme.author')"
            width="84"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.genScheme.status')" width="84">
            <template #default="{ row }">
              <ElTag :type="row.status === 1 ? 'success' : 'info'">{{
                row.status === 1
                  ? $t('pages.system.genScheme.enabled')
                  : $t('pages.system.genScheme.disabled')
              }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn :label="$t('table.column.operation')" width="196" :fixed="fixedRight">
            <template #default="{ row }">
              <div class="gen-scheme-op-actions">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:gen-scheme:save'"
                  link
                  type="primary"
                  @click="openEdit(row)"
                  ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                    $t('common.edit')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="toggle"
                  v-if="row.status !== 1"
                  v-perm="'sys:gen-scheme:enable'"
                  link
                  type="primary"
                  @click="enableOne(row)"
                  ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
                    $t('pages.system.genScheme.enable')
                  }}</ElButton
                >
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:gen-scheme:remove'"
                  link
                  type="danger"
                  @click="removeOne(row)"
                  ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                    $t('pages.system.genScheme.remove')
                  }}</ElButton
                >
              </div>
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="pagination.total > 0" class="gen-scheme-pager">
        <ElPagination
          v-model:current-page="pagination.current"
          v-model:page-size="pagination.size"
          background
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          :total="pagination.total"
          @current-change="load"
          @size-change="handleSizeChange"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :title="form.id ? $t('pages.system.genScheme.edit') : $t('pages.system.genScheme.create')"
      width="min(640px, 94vw)"
      align-center
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" :label-width="formLabelWidth">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.name')" prop="schemeName">
              <ElInput v-model="form.schemeName" maxlength="64" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.code')" prop="schemeCode">
              <ElInput v-model="form.schemeCode" maxlength="40" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.module')" prop="moduleName">
              <ElInput v-model="form.moduleName" maxlength="32" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.basePackage')" prop="basePackage">
              <ElInput v-model="form.basePackage" maxlength="120" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.prefix')" prop="tablePrefix">
              <ElInput v-model="form.tablePrefix" maxlength="20" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.author')" prop="author">
              <ElInput v-model="form.author" maxlength="32" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.menu')" prop="parentMenuId">
              <ElInput
                v-model="form.parentMenuId"
                :placeholder="$t('pages.system.genScheme.menuPlaceholder')"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem :label="$t('pages.system.genScheme.remark')" prop="remark">
              <ElInput v-model="form.remark" maxlength="200" />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
          $t('common.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="submit">{{
          $t('common.confirm')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>

<script setup lang="ts">
  import { computed, onDeactivated, onMounted, reactive, ref } from 'vue'
  import { useWindowSize } from '@vueuse/core'
  import { useI18n } from 'vue-i18n'
  import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
  import {
    fetchEnableGenScheme,
    fetchGenSchemePage,
    fetchRemoveGenScheme,
    fetchSaveGenScheme
  } from '@/api/system-manage'

  defineOptions({ name: 'GenScheme' })

  const { t, locale } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const formLabelWidth = computed(() => (locale.value === 'en' ? '122px' : '84px'))
  const name = ref('')
  const loading = ref(true)
  const rows = ref<any[]>([])
  const selected = ref<any[]>([])
  const pagination = reactive({ current: 1, size: 20, total: 0 })
  const visible = ref(false)
  const saving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    schemeName: '',
    schemeCode: '',
    moduleName: 'system',
    basePackage: 'com.mugsun.boot',
    tablePrefix: '',
    author: '',
    parentMenuId: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    schemeName: [
      { required: true, message: t('pages.system.genScheme.nameRequired'), trigger: 'blur' }
    ],
    schemeCode: [
      { required: true, message: t('pages.system.genScheme.codeRequired'), trigger: 'blur' }
    ],
    moduleName: [
      { required: true, message: t('pages.system.genScheme.moduleRequired'), trigger: 'blur' }
    ],
    basePackage: [
      { required: true, message: t('pages.system.genScheme.packageRequired'), trigger: 'blur' }
    ],
    author: [
      { required: true, message: t('pages.system.genScheme.authorRequired'), trigger: 'blur' }
    ]
  }))

  async function load() {
    loading.value = true
    try {
      const page = await fetchGenSchemePage({
        pageNum: pagination.current,
        pageSize: pagination.size,
        name: name.value.trim() || undefined
      })
      rows.value = page?.records || []
      pagination.total = Number(page?.totalRow || 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  function handleSearch() {
    pagination.current = 1
    load()
  }

  function handleSizeChange() {
    pagination.current = 1
    load()
  }

  function reset() {
    name.value = ''
    pagination.current = 1
    load()
  }

  function onSelect(list: any[]) {
    selected.value = list
  }

  function openCreate() {
    Object.assign(form, {
      id: '',
      schemeName: '',
      schemeCode: '',
      moduleName: 'system',
      basePackage: 'com.mugsun.boot',
      tablePrefix: '',
      author: '',
      parentMenuId: '',
      remark: ''
    })
    visible.value = true
  }

  function openEdit(row: any) {
    Object.assign(form, {
      id: String(row.id),
      schemeName: row.schemeName,
      schemeCode: row.schemeCode,
      moduleName: row.moduleName,
      basePackage: row.basePackage,
      tablePrefix: row.tablePrefix || '',
      author: row.author,
      parentMenuId: row.parentMenuId ? String(row.parentMenuId) : '',
      remark: row.remark || ''
    })
    visible.value = true
  }

  async function submit() {
    if (!formRef.value || saving.value) return
    await formRef.value.validate(async (valid) => {
      if (!valid) return
      saving.value = true
      try {
        await fetchSaveGenScheme({ ...form, id: form.id || undefined })
        visible.value = false
        ElMessage.success(t('pages.system.genScheme.saved'))
        await load()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  async function enableOne(row: any) {
    try {
      await fetchEnableGenScheme(String(row.id))
      ElMessage.success(t('pages.system.genScheme.enabledDone', { name: row.schemeName }))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function removeIds(ids: string[]) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.genScheme.removeConfirm', { count: ids.length }),
        t('pages.system.genScheme.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveGenScheme(ids)
    } catch {
      return
    }
    await load()
  }

  function removeOne(row: any) {
    removeIds([String(row.id)])
  }

  function removeSelected() {
    if (!selected.value.length) {
      ElMessage.warning(t('pages.system.genScheme.selectDelete'))
      return
    }
    removeIds(selected.value.map((row) => String(row.id)))
  }

  onMounted(load)
  onDeactivated(() => {
    visible.value = false
    ElMessageBox.close()
  })
</script>

<style scoped>
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .toolbar {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .toolbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .name-input {
    width: min(220px, 100%);
  }

  .gen-scheme-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .gen-scheme-table :deep(.el-table__header .cell) {
    white-space: nowrap;
  }

  .gen-scheme-table :deep(.el-table__cell .cell) {
    padding: 0 8px;
  }

  .gen-scheme-op-actions {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    white-space: nowrap;
  }

  .gen-scheme-op-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .gen-scheme-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .art-table-card :deep(.el-alert) {
    flex-shrink: 0;
    margin-bottom: 12px;
  }
</style>
