import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWindowSize } from '@vueuse/core'
import { ElButton, ElMessage, ElTooltip } from 'element-plus'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
import { useCrud } from '@/hooks/core/useCrud'
import { hasPerm } from '@/utils/permission'
import { copyText } from '@/utils/clipboard'
import { fetchRemoveTrackApp, fetchSaveTrackApp, fetchTrackAppPage } from '@/api/track'
import { fmtTrackTimeAuto } from '../../shared/useTrackApp'
import { useEnabledTag } from './trackTable'
import { buildSdkSnippet, runtimeEndpoint } from './sdkSnippets'

export function useAppManagement(loadApps: (force: boolean) => Promise<void>) {
  const { t } = useI18n()
  const { width: viewportWidth } = useWindowSize()
  const isNarrow = computed(() => viewportWidth.value <= 640)
  const enabledTag = useEnabledTag()
  const copyAppKey = async (key?: string) => {
    if (!key) return
    if (await copyText(key)) ElMessage.success(t('c5TrackDeep.sdk.keyCopied'))
    else ElMessage.error(t('c5TrackDeep.copyFailed'))
  }
  const {
    columns,
    data,
    loading,
    pagination,
    handleSizeChange,
    handleCurrentChange,
    dialogVisible,
    dialogType,
    currentRow,
    showDialog,
    handleDelete,
    refreshCreate,
    refreshUpdate
  } = useCrud({
    listApi: fetchTrackAppPage,
    removeApi: fetchRemoveTrackApp,
    serverSuccess: true,
    label: t('pages.track.app.entity'),
    rowName: (row) => row.appName,
    columnsFactory: () => [
      { type: 'index', width: 54, fixed: 'left', label: t('pages.track.shared.index') },
      {
        prop: 'appName',
        label: t('pages.track.app.appName'),
        minWidth: 112,
        fixed: 'left',
        showOverflowTooltip: true
      },
      {
        prop: 'appKey',
        label: 'AppKey',
        minWidth: 146,
        showOverflowTooltip: false,
        formatter: (row: ApiRow<'TrackApp'>) =>
          h('div', { class: 'track-appkey-cell' }, [
            h(
              ElTooltip,
              { content: row.appKey ?? '', placement: 'top' },
              { default: () => h('span', { class: 'track-appkey-value' }, row.appKey ?? '') }
            ),
            h(
              ElButton,
              {
                class: 'track-appkey-copy',
                'data-gate-action': 'query',
                link: true,
                type: 'primary',
                size: 'small',
                onClick: () => copyAppKey(row.appKey)
              },
              () => [
                h(ArtSvgIcon, { icon: 'ri:file-copy-line', class: 'btn-icon' }),
                t('pages.track.shared.copy')
              ]
            )
          ])
      },
      { prop: 'platform', label: t('pages.track.app.platform'), width: 66 },
      {
        prop: 'sampleRate',
        label: t('pages.track.app.sampleRate'),
        width: 72,
        align: 'right',
        headerAlign: 'right',
        className: 'tabular-nums',
        // 后端 sample_rate 为百分比整数（1..100，100=全量）
        formatter: (row: ApiRow<'TrackApp'>) => `${row.sampleRate ?? 100}%`
      },
      {
        prop: 'enabled',
        label: t('pages.track.shared.status'),
        width: 70,
        showOverflowTooltip: false,
        formatter: (row: ApiRow<'TrackApp'>) => enabledTag(row.enabled)
      },
      {
        prop: 'retentionDays',
        label: t('pages.track.app.retentionDays'),
        width: 72,
        align: 'right',
        headerAlign: 'right',
        className: 'tabular-nums',
        formatter: (row: ApiRow<'TrackApp'>) =>
          t('pages.track.app.retentionDaysValue', { days: row.retentionDays ?? '-' })
      },
      {
        prop: 'replayEnabled',
        label: t('pages.track.shared.replay'),
        width: 70,
        showOverflowTooltip: false,
        formatter: (row: ApiRow<'TrackApp'>) => enabledTag(row.replayEnabled)
      },
      {
        prop: 'createTime',
        label: t('pages.track.shared.createTime'),
        width: 140,
        className: 'tabular-nums',
        formatter: (row: ApiRow<'TrackApp'>) => fmtTrackTimeAuto(row.createTime)
      },
      {
        prop: 'operation',
        label: t('pages.track.shared.operation'),
        width: 96,
        fixed: 'right',
        // 操作列由 h() 渲染（指令够不到），用 hasPerm() 函数按真实权限码门控
        formatter: (row: ApiRow<'TrackApp'>) =>
          h('div', { class: 'track-op-cell' }, [
            hasPerm('sys:track-app:edit')
              ? h(ArtButtonTable, { type: 'edit', onClick: () => showDialog('edit', row) })
              : null,
            hasPerm('sys:track-app:edit')
              ? h(ArtButtonTable, {
                  type: 'delete',
                  onClick: () => {
                    Promise.resolve(handleDelete(row)).catch(() => {
                      /* cancel */
                    })
                  }
                })
              : null
          ])
      }
    ]
  })

  const displayAppColumns = computed(() =>
    (columns?.value ?? []).map((col) => (isNarrow.value ? { ...col, fixed: undefined } : col))
  )

  // ===== 新增成功展示 appKey + 接入片段 =====
  const createdVisible = ref(false)
  const createdApp = ref<ApiEntity<'TrackApp'>>({})
  const createdSnippet = computed(() =>
    buildSdkSnippet(
      'web',
      createdApp.value.appKey ?? '',
      runtimeEndpoint(window.location.origin, import.meta.env.VITE_TRACK_ENDPOINT)
    )
  )
  const onSubmitApp = async (form: ApiEntity<'TrackApp'>): Promise<void> => {
    let saved: ApiEntity<'TrackApp'> | undefined
    try {
      saved = await fetchSaveTrackApp(form)
    } catch {
      return
    }
    dialogVisible.value = false
    if (dialogType.value === 'add') {
      await refreshCreate()
      // 强制刷新共享应用缓存，所有 tab 与看板页立即可选新应用
      void loadApps(true)
      if (saved?.appKey) {
        createdApp.value = saved
        createdVisible.value = true
      }
    } else {
      await refreshUpdate()
      // 编辑改名或开关（如会话回放/精确位置）后同步刷新共享应用缓存
      void loadApps(true)
    }
  }

  return {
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
  }
}
