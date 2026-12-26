<!-- 任务服务：登记多套调度地址，保存时尝试同步，口令不回显 -->
<template>
  <div class="job-server-page art-full-height">
    <ElCard class="art-table-card">
      <div class="toolbar">
        <ElInput
          v-model="name"
          clearable
          class="name-input"
          :placeholder="$t('pages.system.jobServer.namePlaceholder')"
          @keyup.enter="handleSearch"
          @clear="reset"
        />
        <ElButton data-gate-action="query" @click="handleSearch">{{
          $t('pages.system.jobServer.search')
        }}</ElButton>
        <ElButton data-gate-action="query" @click="reset">{{
          $t('pages.system.jobServer.reset')
        }}</ElButton>
        <ElButton
          data-gate-action="create"
          v-perm="'sys:job-server:save'"
          type="primary"
          @click="openCreate"
          ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
            $t('pages.system.jobServer.create')
          }}</ElButton
        >
        <ElButton data-gate-action="edit" v-perm="'sys:job-server:sync'" @click="syncAll">{{
          $t('pages.system.jobServer.syncAll')
        }}</ElButton>
        <ElButton
          data-gate-action="delete"
          v-perm="'sys:job-server:remove'"
          type="danger"
          :disabled="!selected.length"
          plain
          @click="removeSelected"
          ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
            $t('pages.system.jobServer.removeBatch')
          }}</ElButton
        >
      </div>
      <ElAlert
        v-if="!loading && rows.length === 0"
        type="info"
        :closable="false"
        :title="$t('pages.system.jobServer.empty')"
      />
      <div class="js-table-scroll">
        <ElTable v-loading="loading" :data="rows" border @selection-change="onSelect">
          <ElTableColumn type="selection" width="48" />
          <ElTableColumn type="index" :label="$t('table.column.index')" width="64" />
          <ElTableColumn
            prop="serverName"
            :label="$t('pages.system.jobServer.name')"
            min-width="120"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="serverUrl"
            :label="$t('pages.system.jobServer.url')"
            min-width="180"
            show-overflow-tooltip
          />
          <ElTableColumn
            prop="appName"
            :label="$t('pages.system.jobServer.appName')"
            min-width="100"
            show-overflow-tooltip
          />
          <ElTableColumn :label="$t('pages.system.jobServer.syncStatus')" width="88">
            <template #default="{ row }">
              <ElTag
                :type="row.syncStatus === 1 ? 'success' : row.syncStatus === 0 ? 'danger' : 'info'"
              >
                {{ syncLabel(row.syncStatus) }}
              </ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn
            :label="$t('table.column.operation')"
            width="268"
            :fixed="narrow ? false : 'right'"
          >
            <template #default="{ row }">
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:job-server:sync'"
                link
                type="primary"
                @click="syncOne(row)"
                ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.sync')
                }}</ElButton
              >
              <ElButton data-gate-action="edit" link type="primary" @click="openUrl(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.open')
                }}</ElButton
              >
              <ElButton
                data-gate-action="edit"
                v-perm="'sys:job-server:save'"
                link
                type="primary"
                @click="openEdit(row)"
                ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                  $t('common.edit')
                }}</ElButton
              >
              <ElButton
                data-gate-action="delete"
                v-perm="'sys:job-server:remove'"
                link
                type="danger"
                @click="removeOne(row)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.system.jobServer.remove')
                }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
      </div>
      <div class="js-pager">
        <ElPagination
          v-model:current-page="pageNum"
          v-model:page-size="pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          :layout="narrow ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          background
          @size-change="onSizeChange"
          @current-change="load"
        />
      </div>
    </ElCard>

    <ElDialog
      v-model="visible"
      :title="form.id ? $t('pages.system.jobServer.edit') : $t('pages.system.jobServer.create')"
      width="min(480px, 94vw)"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" :rules="rules" label-width="auto" autocomplete="off">
        <ElFormItem :label="$t('pages.system.jobServer.name')" prop="serverName">
          <ElInput
            v-model="form.serverName"
            :placeholder="$t('pages.system.jobServer.namePlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.url')" prop="serverUrl">
          <ElInput
            v-model="form.serverUrl"
            :placeholder="$t('pages.system.jobServer.urlPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.appName')" prop="appName">
          <ElInput
            v-model="form.appName"
            :placeholder="$t('pages.system.jobServer.appPlaceholder')"
          />
        </ElFormItem>
        <ElFormItem
          :label="$t('pages.system.jobServer.password')"
          prop="password"
          :required="!form.id"
        >
          <ElInput
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            show-password
            :placeholder="
              form.id
                ? $t('pages.system.jobServer.passwordKeep')
                : $t('pages.system.jobServer.passwordPlaceholder')
            "
          />
        </ElFormItem>
        <ElFormItem :label="$t('pages.system.jobServer.remark')">
          <ElInput
            v-model="form.remark"
            :placeholder="$t('pages.system.jobServer.remarkPlaceholder')"
          />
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
  import type { FormInstance, FormRules } from 'element-plus'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    fetchJobServerPage,
    fetchRemoveJobServer,
    fetchSaveJobServer,
    fetchSyncJobServer
  } from '@/api/system-manage'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'JobServer' })

  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const narrow = computed(() => viewportWidth.value <= 768)
  const name = ref('')
  const rows = ref<any[]>([])
  const pageNum = ref(1)
  const pageSize = ref(10)
  const total = ref(0)
  const loading = ref(false)
  const selected = ref<any[]>([])
  const visible = ref(false)
  const saving = ref(false)
  const formRef = ref<FormInstance>()
  const form = reactive({
    id: '' as string,
    serverName: '',
    serverUrl: '',
    appName: '',
    password: '',
    remark: ''
  })

  const rules = computed<FormRules>(() => ({
    serverName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.name'),
        trigger: 'blur'
      }
    ],
    serverUrl: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.url'),
        trigger: 'blur'
      }
    ],
    appName: [
      {
        required: true,
        whitespace: true,
        message: t('pages.system.jobServer.appName'),
        trigger: 'blur'
      }
    ],
    password: [
      {
        validator: (_rule, value, callback) => {
          if (!form.id && (!value || !String(value).trim())) {
            callback(new Error(t('pages.system.jobServer.password')))
          } else {
            callback()
          }
        },
        trigger: 'blur'
      }
    ]
  }))

  function syncLabel(status?: number) {
    if (status === 1) return t('pages.system.jobServer.synced')
    if (status === 0) return t('pages.system.jobServer.failed')
    return t('pages.system.jobServer.pending')
  }

  async function load() {
    loading.value = true
    try {
      const page = await fetchJobServerPage({
        pageNum: pageNum.value,
        pageSize: pageSize.value,
        name: name.value || undefined
      })
      rows.value = page?.records || []
      total.value = Number(page?.totalRow ?? 0)
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      loading.value = false
    }
  }

  function handleSearch() {
    pageNum.value = 1
    load()
  }

  function reset() {
    name.value = ''
    pageNum.value = 1
    load()
  }

  function onSizeChange() {
    pageNum.value = 1
    load()
  }

  function onSelect(list: any[]) {
    selected.value = list
  }

  function openCreate() {
    Object.assign(form, {
      id: '',
      serverName: '',
      serverUrl: '',
      appName: '',
      password: '',
      remark: ''
    })
    visible.value = true
  }

  function openEdit(row: any) {
    Object.assign(form, {
      id: String(row.id),
      serverName: row.serverName,
      serverUrl: row.serverUrl,
      appName: row.appName,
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
        const result = await fetchSaveJobServer({ ...form, id: form.id || undefined })
        visible.value = false
        if (result?.synced) ElMessage.success(t('pages.system.jobServer.savedSynced'))
        else ElMessage.warning(result?.message || t('pages.system.jobServer.failed'))
        await load()
      } catch {
        /* http 拦截器已弹错 */
      } finally {
        saving.value = false
      }
    })
  }

  function showSync(result?: { fail: number; message: string }) {
    if (result && result.fail > 0) ElMessage.warning(result.message)
    else ElMessage.success(result?.message || t('pages.system.jobServer.synced'))
  }

  async function syncOne(row: any) {
    try {
      const result = await fetchSyncJobServer(String(row.id))
      showSync(result)
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  async function syncAll() {
    try {
      const result = await fetchSyncJobServer()
      showSync(result)
      await load()
    } catch {
      /* http 拦截器已弹错 */
    }
  }

  function openUrl(row: any) {
    const url = String(row.serverUrl || '')
    if (url.startsWith('http://') || url.startsWith('https://'))
      window.open(url, '_blank', 'noopener')
  }

  async function removeIds(ids: string[]) {
    try {
      await ElMessageBox.confirm(
        t('pages.system.jobServer.removeConfirm', { count: ids.length }),
        t('pages.system.jobServer.removeTitle'),
        { type: 'warning' }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveJobServer(ids)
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
      ElMessage.warning(t('pages.system.jobServer.selectDelete'))
      return
    }
    removeIds(selected.value.map((row) => String(row.id)))
  }

  onMounted(load)
  onDeactivated(() => {
    visible.value = false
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

  .js-table-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .js-pager {
    display: flex;
    flex-shrink: 0;
    justify-content: flex-end;
    margin-top: 12px;
  }

  .name-input {
    width: 220px;
  }

  .art-table-card :deep(.el-alert) {
    margin-bottom: 12px;
  }
</style>
