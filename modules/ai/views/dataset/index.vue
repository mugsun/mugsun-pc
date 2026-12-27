<template>
  <div class="art-card-page art-full-height">
    <ElCard class="art-table-card" shadow="never">
      <div class="art-page-toolbar">
        <div class="art-page-toolbar__left">
          <ElInput
            v-model="keyword"
            clearable
            :placeholder="$t('aiDatasetList.searchPh')"
            style="width: 220px"
            @keyup.enter="reload"
            @clear="reload"
          />
          <ElButton data-gate-action="query" @click="reload"
            ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
              $t('aiDatasetList.search')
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
              $t('aiDatasetList.add')
            }}</ElButton
          >
        </div>
      </div>
      <div v-loading="loading" class="art-card-grid">
        <div v-for="row in records" :key="row.id" class="art-resource-card">
          <div class="art-resource-card__head">
            <div class="art-resource-card__icon">
              <ArtSvgIcon icon="ri:database-line" />
            </div>
            <div class="art-resource-card__title-wrap">
              <div class="art-resource-card__title" :title="row.name">{{ row.name }}</div>
            </div>
          </div>
          <div class="art-resource-card__desc" :title="row.description || ''">
            {{ row.description || $t('aiDatasetList.noDesc') }}
          </div>
          <div class="art-resource-card__meta">
            <span class="art-resource-card__meta-item">
              <ArtSvgIcon icon="ri:table-line" />
              <span>{{ $t('aiDatasetList.meta') }}</span>
            </span>
          </div>
          <div class="art-resource-card__footer">
            <ElButton data-gate-action="edit" link type="primary" @click="goConfig(row)"
              ><ArtSvgIcon icon="ri:settings-3-line" class="btn-icon" />{{
                $t('aiDatasetList.config')
              }}</ElButton
            >
            <ElButton data-gate-action="edit" link @click="goRun(row)"
              ><ArtSvgIcon icon="ri:play-circle-line" class="btn-icon" />{{
                $t('aiDatasetList.run')
              }}</ElButton
            >
            <ElButton data-gate-action="edit" link @click="goDash(row)"
              ><ArtSvgIcon icon="ri:dashboard-line" class="btn-icon" />{{
                $t('aiDatasetList.dashboard')
              }}</ElButton
            >
            <ArtButtonMore
              class="card-action-more"
              :list="cardMoreActions"
              @click="(item) => onCardMore(item, row)"
            />
          </div>
        </div>
        <ArtEmptyState
          scene="empty-ai"
          v-if="!loading && !records.length"
          :description="searched ? $t('aiDatasetList.emptySearched') : $t('aiDatasetList.empty')"
        >
          <template v-if="!searched" #actions>
            <ElButton data-gate-action="edit" type="primary" @click="openEdit()"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />{{
                $t('aiDatasetList.add')
              }}</ElButton
            >
          </template>
        </ArtEmptyState>
      </div>
    </ElCard>
    <ElDialog
      v-model="visible"
      class="ai-dataset-dialog"
      :title="form.id ? $t('aiForm.editDataset') : $t('aiForm.newDataset')"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
    >
      <ElForm ref="formRef" :model="form" label-width="auto">
        <ElFormItem :label="$t('aiForm.name')" prop="name" :rules="requiredRule($t('aiForm.name'))">
          <ElInput
            v-model="form.name"
            maxlength="64"
            show-word-limit
            :placeholder="$t('aiForm.phListName')"
          />
        </ElFormItem>
        <ElFormItem :label="$t('aiForm.description')">
          <ElInput
            v-model="form.description"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            :placeholder="$t('aiForm.phDatasetTables')"
          />
        </ElFormItem>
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
  import type { FormInstance } from 'element-plus'
  import { useI18n } from 'vue-i18n'
  import { requiredRule } from '../shared/formRules'
  import { computed, onMounted, reactive, ref, nextTick } from 'vue'
  import { useRouter } from 'vue-router'
  import { ElMessageBox } from 'element-plus'
  import {
    fetchAiDatasetPage,
    fetchCopyAiDataset,
    fetchRemoveAiDataset,
    fetchSaveAiDataset
  } from '../../api'
  defineOptions({ name: 'AiDataset' })
  const { t } = useI18n()
  const formRef = ref<FormInstance>()
  const router = useRouter()
  const keyword = ref('')
  const searched = ref(false)
  const loading = ref(false)
  const records = ref<any[]>([])
  const visible = ref(false)
  const saving = ref(false)
  const form = reactive<Record<string, any>>({})
  function onReset() {
    keyword.value = ''
    void reload()
  }
  async function reload() {
    loading.value = true
    searched.value = !!keyword.value.trim()
    try {
      const res = await fetchAiDatasetPage({
        pageNum: 1,
        pageSize: 50,
        name: keyword.value || undefined
      })
      records.value = res?.records ?? []
    } finally {
      loading.value = false
    }
  }
  function goConfig(row: any) {
    router.push(`/ai/dataset/config/${row.id}`)
  }
  function goRun(row: any) {
    router.push(`/ai/dataset/run/${row.id}`)
  }
  function goDash(row: any) {
    router.push(`/ai/dashboard/design/${row.id}`)
  }
  function openEdit(row?: any) {
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(form, row ? { ...row } : {})
    visible.value = true
    nextTick(() => formRef.value?.clearValidate())
  }
  async function save() {
    if (!(await formRef.value?.validate().catch(() => false))) return
    saving.value = true
    try {
      await fetchSaveAiDataset({ id: form.id, name: form.name, description: form.description })
      visible.value = false
      await reload()
    } catch {
      /* 失败时弹窗留着，方便改完再保存 */
    } finally {
      saving.value = false
    }
  }
  async function copy(row: any) {
    try {
      await fetchCopyAiDataset(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  async function remove(row: any) {
    try {
      await ElMessageBox.confirm(
        t('aiDatasetList.removeConfirm', { name: row.name }),
        t('aiDatasetList.confirm')
      )
    } catch {
      return
    }
    try {
      await fetchRemoveAiDataset(row.id)
      await reload()
    } catch {
      /* 失败提示由请求层展示 */
    }
  }
  const cardMoreActions = computed<ButtonMoreItem[]>(() => [
    { key: 'edit', label: t('aiDatasetList.edit'), icon: 'ri:edit-line' },
    { key: 'copy', label: t('aiDatasetList.copy'), icon: 'ri:file-copy-line' },
    {
      key: 'remove',
      label: t('aiDatasetList.remove'),
      icon: 'ri:delete-bin-line',
      color: 'var(--el-color-danger)'
    }
  ])
  function onCardMore(item: ButtonMoreItem, row: any) {
    if (item.key === 'edit') openEdit(row)
    else if (item.key === 'copy') void copy(row)
    else if (item.key === 'remove') void remove(row)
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
