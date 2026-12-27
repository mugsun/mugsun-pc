<!-- 代码生成数据源：登记多套库，口令不回显，连不上用警告说明下一步 -->
<template>
  <div class="gen-ds-page art-full-height">
    <ElCard class="art-table-card">
      <div class="toolbar">
        <ElInput
          v-model="name"
          clearable
          class="name-input"
          :placeholder="$t('pages.system.genDatasource.namePlaceholder')"
          @keyup.enter="handleSearch"
        />
        <ElButton data-gate-action="query" @click="handleSearch"
          ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
            $t('pages.system.genDatasource.search')
          }}</ElButton
        >
        <ElButton data-gate-action="query" @click="reset">{{
          $t('pages.system.genDatasource.reset')
        }}</ElButton>
        <ElButton
          data-gate-action="create"
          v-perm="'sys:gen-ds:save'"
          type="primary"
          @click="openCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.genDatasource.create')
          }}</ElButton
        >
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:gen-ds:remove'"
          type="danger"
          :disabled="!selected.length"
          plain
          @click="removeSelected"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.genDatasource.removeBatch')
          }}</ElButton
        >
      </div>
      <ElAlert
        v-if="!loading && rows.length === 0"
        type="info"
        :closable="false"
        :title="$t('pages.system.genDatasource.empty')"
      />
      <div class="gen-ds-table-wrap">
        <ElTable v-loading="loading" :data="rows" height="100%" @selection-change="onSelect">
          <ElTableColumn type="selection" width="48" :fixed="fixedLeft" />
          <ElTableColumn
            type="index"
            :label="$t('table.column.index')"
            width="64"
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="dsName"
            :label="$t('pages.system.genDatasource.name')"
            min-width="130"
            show-overflow-tooltip
            :fixed="fixedLeft"
          />
          <ElTableColumn
            prop="jdbcUrl"
            :label="$t('pages.system.genDatasource.url')"
            min-width="240"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="username"
            :label="$t('pages.system.genDatasource.username')"
            min-width="110"
            class-name="font-mono-code"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.genDatasource.status')" width="108">
            <template #default="{ row }">
              <ElTag :type="row.connectStatus === 1 ? 'success' : 'warning'">{{
                statusLabel(row.connectStatus)
              }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            prop="connectMsg"
            :label="$t('pages.system.genDatasource.message')"
            min-width="180"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('table.column.operation')" width="240" :fixed="fixedRight">
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:gen-ds:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="query"
                v-perm="'sys:gen-ds:test'"
                link
                type="primary"
                @click="testOne(row)"
                ><ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.test')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:gen-ds:remove'"
                link
                type="danger"
                @click="removeOne(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.genDatasource.remove')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div v-if="pagination.total > 0" class="gen-ds-pager">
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
      :title="
        form.id ? $t('pages.system.genDatasource.edit') : $t('pages.system.genDatasource.create')
      "
      width="min(520px, 94vw)"
      append-to-body
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="96px">
        <ElFormItem :label="$t('pages.system.genDatasource.name')" prop="dsName">
          <ElInput v-model="form.dsName" maxlength="64" />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.url')" prop="jdbcUrl">
          <ElInput
            v-model="form.jdbcUrl"
            maxlength="300"
            :placeholder="$t('pages.system.genDatasource.urlPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.username')" prop="username">
          <ElInput v-model="form.username" maxlength="64" />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.genDatasource.password')"
          prop="password"
          :required="!form.id"
        >
          <ElInput
            v-model="form.password"
            type="password"
            show-password
            maxlength="128"
            autocomplete="new-password"
            :placeholder="
              form.id
                ? $t('pages.system.genDatasource.passwordKeepPlaceholder')
                : $t('pages.system.genDatasource.passwordPlaceholder')
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.genDatasource.remark')" prop="remark">
          <ElInput v-model="form.remark" maxlength="200" />
        </ElFormItem>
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
    fetchGenDatasourcePage,
    fetchRemoveGenDatasource,
    fetchSaveGenDatasource,
    fetchTestGenDatasource
  } from '@/api/system-manage'

  defineOptions({ name: 'GenDatasource' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const fixedLeft = computed(() => (viewportWidth.value >= 768 ? 'left' : false))
  const fixedRight = computed(() => (viewportWidth.value >= 768 ? 'right' : false))
  const name = ref('')
  const loading = ref(false)
  const rows = ref<any[]>([])
  const selected = ref<any[]>([])
  const pagination = reactive({ current: 1, size: 20, total: 0 })
  const visible = ref(false)
  const saving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    dsName: '',
    jdbcUrl: '',
    username: '',
    password: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    dsName: [
      { required: true, message: t('pages.system.genDatasource.nameRequired'), trigger: 'blur' }
    ],
    jdbcUrl: [
      { required: true, message: t('pages.system.genDatasource.urlRequired'), trigger: 'blur' }
    ],
    username: [
      { required: true, message: t('pages.system.genDatasource.usernameRequired'), trigger: 'blur' }
    ],
    password: [
      {
        validator: (_rule, value, callback) => {
          if (!form.id && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.genDatasource.passwordRequired')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  function statusLabel(status?: number) {
    if (status === 1) return t('pages.system.genDatasource.connected')
    if (status === 0) return t('pages.system.genDatasource.disconnected')
    return t('pages.system.genDatasource.pending')
  }

  async function load() {
    loading.value = true
    try {
      const page = await fetchGenDatasourcePage({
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
    Object.assign(form, { id: '', dsName: '', jdbcUrl: '', username: '', password: '', remark: '' })
    visible.value = true
  }

  function openEdit(row: any) {
    Object.assign(form, {
      id: String(row.id),
      dsName: row.dsName,
      jdbcUrl: row.jdbcUrl,
      username: row.username,
      password: '',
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
        const result = await fetchSaveGenDatasource({ ...form, id: form.id || undefined })
        visible.value = false
        if (result?.connected) ElMessage.success(t('pages.system.genDatasource.savedConnected'))
        else ElMessage.warning(result?.message || t('pages.system.genDatasource.disconnected'))
        await load()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  async function testOne(row: any) {
    try {
      const result = await fetchTestGenDatasource(String(row.id))
      if (result?.connected)
        ElMessage.success(result.message || t('pages.system.genDatasource.connected'))
      else ElMessage.warning(result?.message || t('pages.system.genDatasource.disconnected'))
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function removeIds(ids: string[]) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.genDatasource.removeConfirm', { count: ids.length }),
        t('pages.system.genDatasource.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveGenDatasource(ids)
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
      ElMessage.warning(t('pages.system.genDatasource.selectDelete'))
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

  .gen-ds-table-wrap {
    flex: 1;
    min-height: 0;
  }

  .gen-ds-pager {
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
