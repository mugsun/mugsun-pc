<template>
  <div class="ai-crud-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiDatasourceList.searchPh')"
            style="width: 220px"
            @keyup.enter="onSearch"
            @clear="onSearch"
          />
          <ElButton data-gate-action="query" @click="onSearch"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiDatasourceList.search')
            }}</ElButton
          >
          <ElButton data-gate-action="query" @click="onReset"
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('common.reset')
            }}</ElButton
          >
        </div>
        <div class="art-page-toolbar__right">
          <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
              $t('aiDatasourceList.add')
            }}</ElButton
          >
        </div>
      </div>
      <ElAlert
        v-if="latest"
        class="last-check"
        :type="latest.outcome.success ? 'success' : 'error'"
        :closable="false"
        :title="
          t('c5AiRagOps.connection.last', { name: latest.name, status: statusText(latest.outcome) })
        "
      >
        {{ diagnostic(latest.outcome) }}
      </ElAlert>
      <AiLoadError v-if="failed" :loading="loading" @retry="reload" />
      <ArtTable
        v-else
        :loading="loading"
        :data="records"
        :columns="columns"
        :pagination="pager"
        :empty-text="emptyText"
        @pagination:size-change="onSize"
        @pagination:current-change="onPage"
      />
    </ElCard>
    <ElDialog
      v-model="visible"
      :before-close="beforeClose"
      :show-close="!saving"
      :close-on-press-escape="!saving"
      class="ai-datasource-dialog"
      :title="form.id ? $t('aiForm.editDatasource') : $t('aiForm.newDatasource')"
      width="min(600px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElTag v-if="dirty" type="warning" class="dirty-tag">{{ t('c5AiRagOps.unsaved') }}</ElTag>
      <ElForm :disabled="saving" ref="formRef" :model="form" label-width="auto" autocomplete="off">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))">
          <ElInput v-model="form.name" maxlength="64" :placeholder="$t('aiForm.phListName')" />
        </ElFormItem>
        <ElFormItem
          :label="$t('aiForm.type')"
          prop="dbType"
          :rules="requiredRule($t('aiForm.type'), true)"
        >
          <ElSelect v-model="form.dbType" style="width: 100%">
            <ElOption label="PostgreSQL" value="postgresql" />
            <ElOption label="MySQL" value="mysql" />
            <ElOption :label="$t('aiForm.optKingbase')" value="kingbase" />
            <ElOption :label="$t('aiForm.optDm')" value="dm" />
            <ElOption label="MariaDB" value="mariadb" />
            <ElOption label="StarRocks" value="starrocks" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          :label="$t('aiForm.jdbcUrl')"
          prop="jdbcUrl"
          :rules="requiredRule($t('aiForm.jdbcUrl'))"
        >
          <ElInput v-model="form.jdbcUrl" :placeholder="$t('aiForm.phJdbcExample')" />
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.username')"><ElInput v-model="form.username" /></ElFormItem>
        <ElFormItem :label="$t('aiForm.password')"
          ><ElInput
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            show-password
            :placeholder="form.id ? $t('aiForm.phKeepUnchanged') : $t('aiForm.phPassword')"
        /></ElFormItem>
        <ElFormItem :label="$t('aiForm.remark')"><ElInput v-model="form.remark" /></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" :disabled="saving" @click="cancel">{{
          $t('aiForm.cancel')
        }}</ElButton>
        <ElButton data-gate-action="edit" type="primary" :loading="saving" @click="save">{{
          $t('aiForm.save')
        }}</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<script setup lang="ts">
  import AiLoadError from './AiLoadError.vue'
  import { useLatestRequest } from './useLatestRequest'
  import { useConnectionOps } from './useConnectionOps'
  import type { DatasourceRow } from './datasourceOps'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import type { FormInstance } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { requiredRule } from '../shared/formRules'
  import type { ColumnOption } from '@/types/component'
  import { computed, h, onBeforeMount, reactive, ref, nextTick } from 'vue'
  import { ElButton, ElTag } from 'element-plus'
  import {
    fetchAiDatasourcePage,
    fetchRemoveAiDatasource,
    fetchSaveAiDatasource,
    fetchTestAiDatasource
  } from '../../api'
  defineOptions({ name: 'AiDatasource' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const TYPE_LABEL: Record<string, string> = {
    postgresql: 'PostgreSQL',
    mysql: 'MySQL',
    kingbase: 'Kingbase',
    dm: 'DM',
    mariadb: 'MariaDB',
    starrocks: 'StarRocks'
  }
  /** 国产库在中文界面显示中文名，英文界面显示 Kingbase / DM */
  const DB_LABEL_KEYS: Record<string, string> = {
    kingbase: 'aiDatasourceList.dbKingbase',
    dm: 'aiDatasourceList.dbDm'
  }
  const keyword = ref('')
  const searched = ref(false)
  const list = useLatestRequest()
  const { loading, failed } = list
  const records = ref<DatasourceRow[]>([])
  const pageNum = ref(1)
  const pageSize = ref(20)
  const total = ref(0)
  const visible = ref(false)
  const form = reactive<Partial<DatasourceRow> & { password?: string }>({})
  const {
    testingIds,
    removingIds,
    outcomes,
    latest,
    saving,
    dirty,
    confirming,
    submit,
    busy,
    resetForm,
    beforeClose,
    clearOutcome,
    invalidateTests,
    runTest,
    runRemove,
    statusText,
    diagnostic
  } = useConnectionOps(form, ['name', 'dbType', 'jdbcUrl', 'username', 'password', 'remark'])
  function cancel() {
    void beforeClose(() => {
      visible.value = false
    })
  }
  const pager = computed(() => ({
    current: pageNum.value,
    size: pageSize.value,
    total: total.value
  }))
  const emptyText = computed(() =>
    searched.value ? t('aiDatasourceList.emptySearched') : t('aiDatasourceList.empty')
  )
  const columns = computed<ColumnOption[]>(() => [
    { type: 'index', width: 64, fixed: 'left', label: t('table.column.index') },
    { prop: 'name', label: t('aiDatasourceList.colName'), minWidth: 140, fixed: 'left' },
    {
      prop: 'dbType',
      label: t('aiDatasourceList.colType'),
      width: 132,
      showOverflowTooltip: false,
      formatter: (row: DatasourceRow) => {
        const label = DB_LABEL_KEYS[row.dbType]
          ? t(DB_LABEL_KEYS[row.dbType])
          : TYPE_LABEL[row.dbType] || row.dbType || ''
        if (!label) return '-'
        const tagTypes: Record<string, 'primary' | 'success' | 'warning' | 'info'> = {
          postgresql: 'primary',
          mysql: 'success',
          mariadb: 'success',
          kingbase: 'warning',
          dm: 'warning',
          starrocks: 'info'
        }
        return h(
          ElTag,
          { size: 'small', type: tagTypes[row.dbType] || 'info', effect: 'light' },
          () => label
        )
      }
    },
    {
      prop: 'jdbcUrl',
      label: 'JDBC',
      minWidth: 220,
      className: 'font-mono-code',
      showOverflowTooltip: true
    },
    {
      prop: 'connection',
      label: t('c5AiRagOps.connection.title'),
      minWidth: 188,
      showOverflowTooltip: false,
      formatter: (row: DatasourceRow) => {
        const outcome = outcomes.get(row.id)
        if (!outcome) return t('c5AiRagOps.connection.untested')
        return h('div', { class: 'diagnostic' }, [
          h(ElTag, { size: 'small', type: outcome.success ? 'success' : 'danger' }, () =>
            statusText(outcome)
          ),
          h('span', diagnostic(outcome))
        ])
      }
    },
    {
      prop: 'operation',
      label: t('aiDatasourceList.colOps'),
      width: 244,
      fixed: 'right',
      formatter: (row: DatasourceRow) =>
        h('div', { class: 'ops' }, [
          h(
            ElButton,
            {
              'data-gate-action': 'edit',
              link: true,
              type: 'primary',
              size: 'small',
              disabled: busy(row.id),
              onClick: () => openEdit(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:edit-line', class: 'btn-icon' }),
              t('aiDatasourceList.edit')
            ]
          ),
          h(
            ElButton,
            {
              'data-gate-action': 'query',
              link: true,
              size: 'small',
              loading: testingIds.has(row.id),
              disabled: busy(row.id),
              onClick: () => test(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:flashlight-line', class: 'btn-icon' }),
              t('aiDatasourceList.test')
            ]
          ),
          h(
            ElButton,
            {
              'data-gate-action': 'delete',
              link: true,
              type: 'danger',
              size: 'small',
              loading: removingIds.has(row.id),
              disabled: busy(row.id),
              onClick: () => remove(row)
            },
            () => [
              h(ArtSvgIcon, { icon: 'ri:delete-bin-line', class: 'btn-icon' }),
              t('aiDatasourceList.remove')
            ]
          )
        ])
    }
  ])
  function onSearch() {
    pageNum.value = 1
    void reload()
  }
  function onReset() {
    keyword.value = ''
    pageNum.value = 1
    void reload()
  }
  let lastQuery = ''
  async function reload() {
    const name = keyword.value.trim()
    const query = JSON.stringify([name, pageNum.value, pageSize.value])
    if (query !== lastQuery) invalidateTests()
    lastQuery = query
    searched.value = name.length > 0
    return list.load(
      () =>
        fetchAiDatasourcePage({
          pageNum: pageNum.value,
          pageSize: pageSize.value,
          name: name || undefined
        }),
      (res) => {
        records.value = (res?.records ?? []).map((row) => ({
          ...row,
          name: row.name || String(row.id),
          dbType: row.dbType ?? ''
        }))
        total.value = res?.totalRow ?? res?.total ?? 0
      }
    )
  }
  function onSize(s: number) {
    pageNum.value = 1
    pageSize.value = s
    reload()
  }
  function onPage(p: number) {
    pageNum.value = p
    reload()
  }
  function openEdit(row?: DatasourceRow) {
    if (visible.value || confirming.value || saving.value || (row && busy(row.id))) return
    resetForm(row ? { ...row, password: '' } : { dbType: 'postgresql' })
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  function save() {
    if (!visible.value) return
    return submit(
      () => formRef.value?.validate(),
      () => fetchSaveAiDatasource({ ...form, password: form.password || undefined }),
      () => {
        clearOutcome(form.id)
        visible.value = false
        void reload()
      }
    )
  }
  function test(row: DatasourceRow) {
    return runTest(row, () => fetchTestAiDatasource(row.id))
  }
  function remove(row: DatasourceRow) {
    return runRemove(
      row.id,
      t('aiDatasourceList.removeConfirm', { name: row.name || t('aiDatasourceList.thisOne') }),
      t('aiDatasourceList.confirm'),
      () => fetchRemoveAiDatasource(row.id),
      reload
    )
  }
  onBeforeMount(reload)
</script>
<style scoped>
  .dirty-tag {
    margin-bottom: 12px;
  }

  .last-check {
    flex: none;
    margin-bottom: 12px;
    overflow-wrap: anywhere;
  }

  :deep(.diagnostic) {
    display: grid;
    gap: 4px;
    justify-items: start;
    font-size: 12px;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  :deep(.ops) {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    align-items: center;
  }

  :deep(.ops .el-button + .el-button) {
    margin-left: 0;
  }

  @media (width <= 640px) {
    .art-page-toolbar,
    .art-page-toolbar__left {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .art-page-toolbar__left :deep(.el-input) {
      max-width: 100%;
    }

    .art-page-toolbar :deep(.el-button) {
      margin-left: 0;
    }
  }
</style>
