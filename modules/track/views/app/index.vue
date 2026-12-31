<!-- 埋点应用：应用 CRUD（appKey 复制 + 新增成功展示接入片段）+ 事件定义/符号表/圈选规则管理 tab -->
<template>
  <div class="track-app-page art-full-height">
    <ElCard class="art-table-card">
      <ElTabs v-model="tab">
        <!-- ===== 应用管理 ===== -->
        <ElTabPane :label="$t('pages.track.app.tabApp')" name="app">
          <div class="track-app-toolbar">
            <ElButton
              data-gate-action="create"
              type="primary"
              v-perm="'sys:track-app:add'"
              @click="showDialog('add')"
              ><ArtSvgIcon icon="ri:add-line" class="btn-icon" />
              {{ $t('pages.track.app.addApp') }}
            </ElButton>
          </div>

          <ArtTable
            :loading="loading"
            :data="data"
            :columns="displayAppColumns"
            :pagination="pagination"
            @pagination:size-change="handleSizeChange"
            @pagination:current-change="handleCurrentChange"
          >
          </ArtTable>
        </ElTabPane>

        <!-- ===== 事件定义 ===== -->
        <ElTabPane :label="$t('pages.track.app.tabEventDef')" name="eventDef" lazy>
          <div class="track-app-toolbar">
            <ElSelect
              v-model="appKey"
              :loading="appsLoading"
              :placeholder="$t('pages.track.shared.appPlaceholder')"
              class="track-app-select"
            >
              <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
            </ElSelect>
            <ElInput
              v-model="defEventName"
              :placeholder="$t('pages.track.shared.eventFilterPlaceholder')"
              clearable
              class="track-def-input"
              @keyup.enter="loadDefs"
              @clear="loadDefs"
            />
            <ElSelect
              v-model="defStatus"
              :placeholder="$t('pages.track.shared.status')"
              clearable
              class="track-def-status"
            >
              <ElOption :label="$t('pages.track.shared.enabled')" :value="1" />
              <ElOption :label="$t('pages.track.shared.disabled')" :value="0" />
            </ElSelect>
            <ElButton data-gate-action="query" @click="loadDefs"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.track.shared.search')
              }}</ElButton
            >
          </div>

          <ArtTable
            :loading="defLoading"
            :data="defData"
            :columns="defColumns"
            :pagination="defPagination"
            @pagination:size-change="handleDefSizeChange"
            @pagination:current-change="handleDefCurrentChange"
          >
          </ArtTable>
        </ElTabPane>
        <!-- ===== 符号表（sourcemap） ===== -->
        <ElTabPane :label="$t('pages.track.app.tabSourcemap')" name="sourcemap" lazy>
          <div class="track-app-toolbar">
            <ElSelect
              v-model="appKey"
              :loading="appsLoading"
              :placeholder="$t('pages.track.shared.appPlaceholder')"
              class="track-app-select"
            >
              <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
            </ElSelect>
            <ElInput
              v-model="smRelease"
              :placeholder="$t('pages.track.app.releaseFilterPlaceholder')"
              clearable
              class="track-sm-release"
              @keyup.enter="loadSourcemaps"
              @clear="loadSourcemaps"
            />
            <ElButton data-gate-action="query" @click="searchSourcemaps"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.track.shared.search')
              }}</ElButton
            >
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:track-app:edit'"
              type="primary"
              @click="smUploadVisible = true"
            >
              <ArtSvgIcon icon="ri:upload-line" class="btn-icon" />{{
                $t('pages.track.app.uploadSourcemap')
              }}
            </ElButton>
          </div>

          <ArtTable
            :loading="smLoading"
            :data="smData"
            :columns="smColumns"
            :pagination="smPagination"
            @pagination:size-change="handleSmSizeChange"
            @pagination:current-change="handleSmCurrentChange"
          >
          </ArtTable>
        </ElTabPane>

        <!-- ===== 圈选规则（可视化埋点） ===== -->
        <ElTabPane :label="$t('pages.track.app.tabVisual')" name="visual" lazy>
          <div class="track-app-toolbar">
            <ElSelect
              v-model="appKey"
              :loading="appsLoading"
              :placeholder="$t('pages.track.shared.appPlaceholder')"
              class="track-app-select"
            >
              <ElOption v-for="o in appOptions" :key="o.value" :label="o.label" :value="o.value" />
            </ElSelect>
            <ElButton
              data-gate-action="edit"
              v-perm="'sys:track-visual:edit'"
              type="primary"
              @click="enterVisual"
            >
              <ArtSvgIcon icon="ri:crosshair-2-line" class="btn-icon" />{{
                $t('pages.track.app.enterVisual')
              }}
            </ElButton>
            <ElSelect
              v-model="vrStatus"
              :placeholder="$t('pages.track.shared.status')"
              class="track-def-status"
            >
              <ElOption :label="$t('pages.track.shared.all')" value="" />
              <ElOption :label="$t('pages.track.shared.enabled')" :value="1" />
              <ElOption :label="$t('pages.track.shared.disabled')" :value="0" />
            </ElSelect>
            <ElButton data-gate-action="query" @click="searchVisualRules"
              ><ArtSvgIcon icon="ri:search-line" class="btn-icon" />{{
                $t('pages.track.shared.search')
              }}</ElButton
            >
            <span class="track-visual-hint">{{ $t('pages.track.app.visualHint') }}</span>
          </div>

          <!-- 圈选草稿条：令牌有效期内常驻，3s 轮询草稿；令牌仅存内存，刷新即失效 -->
          <ElAlert
            v-if="visualToken"
            type="info"
            show-icon
            :closable="false"
            class="track-visual-bar"
          >
            <template #title>
              <span class="track-visual-bar-text">
                {{ $t('pages.track.app.visualBarText', { min: visualRemainMin }) }}
              </span>
              <ElButton
                data-gate-action="edit"
                size="small"
                class="track-visual-bar-end"
                @click="endVisual"
              >
                <ArtSvgIcon icon="ri:close-line" class="btn-icon" />
                {{ $t('pages.track.app.endVisual') }}
              </ElButton>
            </template>
          </ElAlert>

          <!-- 草稿列表：有草稿才显示 -->
          <div v-if="visualDrafts.length" class="track-visual-drafts">
            <div v-for="d in visualDrafts" :key="d.draftId" class="track-visual-draft">
              <ElTag size="small" effect="plain" class="track-visual-draft-name">
                {{ d.eventName || $t('pages.track.app.unnamed') }}
              </ElTag>
              <ElTooltip :content="d.selector" placement="top">
                <span class="track-visual-draft-selector">{{ d.selector }}</span>
              </ElTooltip>
              <span class="track-visual-draft-text">{{ d.matchText || '-' }}</span>
              <span class="track-visual-draft-route">{{ d.routePath || d.urlPath || '-' }}</span>
              <span class="track-visual-draft-time">
                {{ fmtTrackTimeAuto(d.ts ?? d.createTime) }}
              </span>
              <span class="track-visual-draft-ops">
                <ElButton
                  data-gate-action="edit"
                  v-perm="'sys:track-visual:edit'"
                  link
                  type="primary"
                  size="small"
                  @click="confirmDraft(d)"
                >
                  <ArtSvgIcon icon="ri:check-line" class="btn-icon" />
                  {{ $t('pages.track.app.confirmDraft') }}
                </ElButton>
                <ElButton
                  data-gate-action="delete"
                  v-perm="'sys:track-visual:edit'"
                  link
                  type="danger"
                  size="small"
                  @click="discardDraft(d)"
                >
                  <ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />
                  {{ $t('pages.track.app.discardDraft') }}
                </ElButton>
              </span>
            </div>
          </div>

          <ArtTable
            :loading="vrLoading"
            :data="vrData"
            :columns="vrColumns"
            :pagination="vrPagination"
            @pagination:size-change="handleVrSizeChange"
            @pagination:current-change="handleVrCurrentChange"
          >
          </ArtTable>
        </ElTabPane>

        <ElTabPane :label="t('c5TrackDeep.sdk.title')" name="sdk" lazy>
          <SdkIntegrationGuide
            v-if="tab === 'sdk'"
            v-model="appKey"
            :options="appOptions"
            :loading="appsLoading"
          />
        </ElTabPane>
        <!-- ===== 接入健康（自检） ===== -->
        <ElTabPane :label="$t('pages.track.app.tabHealth')" name="health" lazy>
          <AppHealth />
        </ElTabPane>
      </ElTabs>

      <AppDialog
        v-model:visible="dialogVisible"
        :type="dialogType"
        :app-data="currentRow"
        @submit="onSubmitApp"
      />

      <EventDefDialog
        v-model:visible="defDialogVisible"
        :def-data="currentDef"
        @submit="onSubmitDef"
      />

      <SourcemapUploadDialog
        v-model:visible="smUploadVisible"
        :app-key="appKey"
        @submit="onSubmitSourcemap"
      />

      <VisualRuleDialog
        v-model:visible="vrDialogVisible"
        :rule-data="currentRule"
        @submit="onSubmitRule"
      />

      <!-- 新增成功：展示 appKey + 接入代码片段 -->
      <ElDialog
        v-model="createdVisible"
        :title="$t('pages.track.app.createdTitle')"
        width="min(560px, 94vw)"
        align-center
        destroy-on-close
        :close-on-click-modal="false"
      >
        <ElAlert
          type="success"
          :closable="false"
          show-icon
          :title="$t('pages.track.app.createdTip')"
        />
        <div class="track-created-appkey">
          <span class="track-created-value">{{ createdApp.appKey }}</span>
          <ElButton data-gate-action="create" size="small" @click="copyAppKey(createdApp.appKey)"
            ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
              $t('pages.track.shared.copy')
            }}</ElButton
          >
        </div>
        <p class="track-created-tip">{{ $t('pages.track.app.snippetLabel') }}</p>
        <pre class="track-created-snippet">{{ createdSnippet }}</pre>
        <template #footer>
          <ElButton data-gate-action="create" type="primary" @click="createdVisible = false"
            ><ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{
              $t('pages.track.app.gotIt')
            }}</ElButton
          >
        </template>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { ref, onActivated, onDeactivated } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import {
    ElAlert,
    ElButton,
    ElInput,
    ElMessageBox,
    ElOption,
    ElSelect,
    ElTag,
    ElTooltip
  } from 'element-plus'
  import { fmtTrackTimeAuto, useTrackApp } from '../shared/useTrackApp'
  import SdkIntegrationGuide from './modules/SdkIntegrationGuide.vue'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import AppDialog from './modules/app-dialog.vue'
  import AppHealth from './modules/app-health.vue'
  import EventDefDialog from './modules/event-def-dialog.vue'
  import SourcemapUploadDialog from './modules/sourcemap-upload-dialog.vue'
  import VisualRuleDialog from './modules/visual-rule-dialog.vue'
  import { useAppManagement } from './composables/useAppManagement'
  import { useEventDefinitions } from './composables/useEventDefinitions'
  import { useSourcemaps } from './composables/useSourcemaps'
  import { useVisualRules } from './composables/useVisualRules'
  defineOptions({ name: 'TrackApp' })

  const { t } = useI18n()

  const tab = ref('app')
  const { appOptions, appKey, appsLoading, loadApps } = useTrackApp()
  const {
    data,
    loading,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    dialogVisible,
    dialogType,
    currentRow,
    showDialog,
    displayAppColumns,
    createdVisible,
    createdApp,
    createdSnippet,
    copyAppKey,
    onSubmitApp
  } = useAppManagement(loadApps)
  const {
    defEventName,
    defStatus,
    defDialogVisible,
    currentDef,
    defColumns,
    defData,
    defLoading,
    defPagination,
    handleDefSizeChange,
    handleDefCurrentChange,
    loadDefs,
    onSubmitDef
  } = useEventDefinitions(tab, appKey)
  const {
    smRelease,
    smUploadVisible,
    smColumns,
    smData,
    smLoading,
    smPagination,
    handleSmSizeChange,
    handleSmCurrentChange,
    loadSourcemaps,
    searchSourcemaps,
    onSubmitSourcemap
  } = useSourcemaps(tab, appKey)
  const {
    vrStatus,
    vrDialogVisible,
    currentRule,
    visualToken,
    visualRemainMin,
    visualDrafts,
    pauseDraftPoll,
    resumeDraftPoll,
    enterVisual,
    endVisual,
    confirmDraft,
    discardDraft,
    vrColumns,
    vrData,
    vrLoading,
    vrPagination,
    handleVrSizeChange,
    handleVrCurrentChange,
    searchVisualRules,
    onSubmitRule
  } = useVisualRules(tab, appKey)

  const closeOverlays = (): void => {
    dialogVisible.value = false
    defDialogVisible.value = false
    smUploadVisible.value = false
    vrDialogVisible.value = false
    createdVisible.value = false
    ElMessageBox.close()
  }

  onDeactivated(() => {
    pauseDraftPoll()
    closeOverlays()
  })
  onBeforeRouteLeave(() => {
    closeOverlays()
  })
  onActivated(() => {
    if (visualToken.value) resumeDraftPoll()
  })
</script>

<style lang="scss" scoped>
  .track-app-page {
    // 视口偏矮时事件定义等 tab 的表格+分页超出卡片分得高度，被全局
    // .art-table-card .el-card__body 的 overflow:hidden 横切：卡片改自然高度 + 页面级纵向滚动
    overflow-y: auto;

    > .art-table-card {
      flex: none;
    }

    .track-app-toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 12px;

      :deep(.el-button) {
        flex-shrink: 0;
        white-space: nowrap;
      }

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }

      .track-app-select {
        width: 220px;
      }

      .track-def-input {
        width: 240px;
      }

      .track-def-status {
        width: 120px;
      }

      .track-sm-release {
        width: 200px;
      }
    }

    // 表格单元格由 ArtTable 渲染（h() 产物不带本页 scopeId），formatter 定制样式须走 :deep()
    :deep(.track-appkey-cell) {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      width: 100%;
      max-width: 100%;
      overflow: hidden;

      .track-appkey-value {
        // min-width:0 让 flex 子元素可收缩，超长 AppKey 省略而不挤出单元格撞邻居列
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        font-family: var(--art-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12.5px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .track-appkey-copy {
        flex-shrink: 0;
      }
    }

    .track-visual-hint {
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    .track-visual-bar {
      margin-bottom: 12px;

      .track-visual-bar-end {
        margin-left: 12px;
      }
    }

    .track-visual-drafts {
      padding: 4px 12px;
      margin-bottom: 12px;
      background: var(--el-fill-color-lighter);
      border-radius: 6px;

      .track-visual-draft {
        display: flex;
        gap: 12px;
        align-items: center;
        padding: 8px 0;
        font-size: 13px;

        & + .track-visual-draft {
          border-top: 1px dashed var(--el-border-color-lighter);
        }

        .track-visual-draft-name {
          flex-shrink: 0;
        }

        .track-visual-draft-selector {
          max-width: 260px;
          overflow: hidden;
          text-overflow: ellipsis;
          font-family: monospace;
          font-size: 12px;
          white-space: nowrap;
        }

        .track-visual-draft-text,
        .track-visual-draft-route {
          max-width: 160px;
          overflow: hidden;
          text-overflow: ellipsis;
          color: var(--el-text-color-secondary);
          white-space: nowrap;
        }

        .track-visual-draft-time {
          color: var(--el-text-color-placeholder);
        }

        .track-visual-draft-ops {
          flex-shrink: 0;
          margin-left: auto;
        }
      }
    }

    // 规则表选择器列：formatter 产物不带本页 scopeId，须走 :deep()
    :deep(.track-visual-selector-cell) {
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      font-family: monospace;
      font-size: 12px;
      vertical-align: middle;
      white-space: nowrap;
    }

    :deep(.track-op-cell) {
      display: inline-flex;
      gap: 4px;
      align-items: center;
      white-space: nowrap;
    }

    .track-created-appkey {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      margin-top: 16px;

      .track-created-value {
        font-family: monospace;
        font-size: 15px;
        font-weight: 600;
        word-break: break-all;
      }
    }

    .track-created-tip {
      margin-top: 16px;
      font-size: 13px;
      color: var(--el-text-color-secondary);
    }

    .track-created-snippet {
      padding: 12px;
      margin-top: 8px;
      overflow-x: auto;
      font-family: monospace;
      font-size: 12px;
      line-height: 1.6;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      background: var(--el-fill-color-light);
      border-radius: 6px;
    }
  }
</style>
