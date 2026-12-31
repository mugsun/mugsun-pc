<template>
  <div class="art-card-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <ElTabs v-model="appType" @tab-change="reload">
        <ElTabPane :label="$t('aiAppList.tabAll')" name="" />
        <ElTabPane :label="$t('aiAppList.typeWorkflow')" name="workflow" />
        <ElTabPane :label="$t('aiAppList.typeText')" name="text" />
        <ElTabPane :label="$t('aiAppList.typeChat')" name="chat" />
        <ElTabPane :label="$t('aiAppList.typeChatflow')" name="chatflow" />
      </ElTabs>
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiAppList.searchPlaceholder')"
            style="width: 220px"
            @keyup.enter="reload"
            @clear="reload"
          />
          <ElButton data-gate-action="query" @click="reload"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiAppList.search')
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
            ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiAppList.add') }}</ElButton
          >
        </div>
      </div>
      <div v-loading="loading" class="art-card-grid">
        <div v-for="row in records" :key="row.id" class="art-resource-card">
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <ArtSvgIcon icon="ri:flow-chart" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
              <div class="art-resource-card__tags">
                <ElTag size="small" :type="appTypeTag(row.appType)" effect="light">{{
                  typeLabel(row.appType)
                }}</ElTag>
              </div>
            </div>
          </div>
          <div class="art-resource-card__desc" :title="row.description || ''">
            {{ row.description || $t('aiAppList.noDescription') }}
          </div>
          <div class="art-resource-card__footer">
            <ElButton data-gate-action="edit" link type="primary" @click="design(row)"
              ><ArtSvgIcon icon="ri:flow-chart" class="btn-icon" />{{
                $t('aiAppList.design')
              }}</ElButton
            >
            <ElButton data-gate-action="edit" link @click="openEdit(row)"
              ><ArtSvgIcon icon="ri:edit-line" class="btn-icon" />{{
                $t('aiAppList.edit')
              }}</ElButton
            >
            <ArtButtonMore
              class="card-action-more"
              :list="cardMoreActions"
              @click="(item) => onCardMore(item, row)"
            />
          </div>
        </div>
        <ArtEmptyState scene="empty-ai" v-if="!loading && !records.length" :description="emptyText">
          <template v-if="!searching" #actions>
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{ $t('aiAppList.add') }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>
    </ElCard>
    <ElDialog
      v-model="visible"
      :title="form.id ? $t('aiForm.editApp') : $t('aiForm.newApp')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))"
          ><ElInput v-model="form.name"
        /></ElFormItem>
        <ElFormItem
          :label="$t('aiForm.type')"
          prop="appType"
          :rules="requiredRule($t('aiForm.type'), true)"
        >
          <ElSelect v-model="form.appType" style="width: 100%">
            <ElOption :label="$t('aiForm.optWorkflow')" value="workflow" /><ElOption
              :label="$t('aiForm.optTextGen')"
              value="text"
            />
            <ElOption :label="$t('aiForm.optChatAssistant')" value="chat" /><ElOption
              :label="$t('aiForm.optChatflow')"
              value="chatflow"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.description')"
          ><ElInput
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
        /></ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton data-gate-ignore="shell" @click="visible = false">{{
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
  import ArtButtonMore, {
    type ButtonMoreItem
  } from '@/components/core/forms/art-button-more/index.vue'
  import ArtEmptyState from '@/components/core/others/art-empty-state/index.vue'
  import { useI18n } from 'vue-i18n'
  import type { FormInstance } from 'element-plus'
  import { requiredRule } from '../shared/formRules'
  import { computed, onMounted, ref, nextTick } from 'vue'
  import { useRouter } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import {
    fetchAiAppPage,
    fetchCopyAiApp,
    fetchExportAiApp,
    fetchRemoveAiApp,
    fetchSaveAiApp,
    type AiId
  } from '../../api'
  defineOptions({ name: 'AiApp' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const router = useRouter()
  const appType = ref('')
  const keyword = ref('')
  const searching = ref(false)
  const loading = ref(false)
  type AppForm = Parameters<typeof fetchSaveAiApp>[0]
  type AppRow = AppForm & { id: AiId }
  const records = ref<AppRow[]>([])
  let reloadSeq = 0
  const visible = ref(false)
  const saving = ref(false)
  const form = ref<AppForm>({})
  function appTypeTag(type = ''): 'primary' | 'success' | 'warning' | 'info' {
    const map: Record<string, 'primary' | 'success' | 'warning' | 'info'> = {
      workflow: 'primary',
      chatflow: 'success',
      chat: 'warning',
      text: 'info'
    }
    return Object.hasOwn(map, type) ? map[type] : 'info'
  }
  function typeLabel(type = '') {
    const labels: Record<string, string> = {
      workflow: t('aiAppList.typeWorkflow'),
      text: t('aiAppList.typeText'),
      chat: t('aiAppList.typeChat'),
      chatflow: t('aiAppList.typeChatflow')
    }
    return Object.hasOwn(labels, type) ? labels[type] : type
  }
  const emptyText = computed(() =>
    searching.value ? t('aiAppList.emptySearched') : t('aiAppList.empty')
  )
  function onReset() {
    keyword.value = ''
    void reload()
  }
  async function reload() {
    const seq = ++reloadSeq
    loading.value = true
    searching.value = !!keyword.value.trim()
    try {
      const res = await fetchAiAppPage({
        pageNum: 1,
        pageSize: 50,
        appType: appType.value || undefined,
        name: keyword.value.trim() || undefined
      })
      if (seq !== reloadSeq) return
      records.value = res?.records ?? []
    } finally {
      if (seq === reloadSeq) loading.value = false
    }
  }
  function design(row: AppRow) {
    router.push(`/ai/app/design/${row.id}`)
  }
  function openEdit(row?: AppRow) {
    form.value = row ? { ...row } : { appType: appType.value || 'workflow' }
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiApp({ ...form.value })
      visible.value = false
      await reload()
    } catch {
      /* 失败提示由请求层展示，弹窗留着方便改完再存 */
    } finally {
      saving.value = false
    }
  }
  async function copy(row: AppRow) {
    try {
      await fetchCopyAiApp(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function doExport(row: AppRow) {
    try {
      await fetchExportAiApp(row.id)
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function remove(row: AppRow) {
    try {
      await ElMessageBox.confirm(
        t('aiAppList.removeConfirm', { name: row.name }),
        t('aiAppList.confirmTitle')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiApp(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  const cardMoreActions = computed<ButtonMoreItem[]>(() => [
    { key: 'copy', label: t('aiAppList.copy'), icon: 'ri:file-copy-line' },
    { key: 'export', label: t('aiAppList.export'), icon: 'ri:download-line' },
    {
      key: 'delete',
      label: t('aiAppList.delete'),
      icon: 'ri:delete-bin-line',
      color: 'var(--el-color-danger)'
    }
  ])
  function onCardMore(item: ButtonMoreItem, row: AppRow) {
    if (item.key === 'copy') void copy(row)
    else if (item.key === 'export') void doExport(row)
    else if (item.key === 'delete') void remove(row)
  }
  onMounted(reload)
</script>
<style scoped>
  .art-resource-card__footer {
    flex-wrap: nowrap;
    gap: 2px;
  }

  .art-resource-card__footer :deep(.el-button.is-link) {
    padding: 0 6px;
  }

  .art-resource-card__footer .card-action-more {
    flex-shrink: 0;
    margin-left: auto;
  }
</style>
