import { h, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import { useTable } from '@/hooks/core/useTable'
import { hasPerm } from '@/utils/permission'
import { fmtTrackTimeAuto } from '../../shared/useTrackApp'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  fetchRemoveTrackSourcemap,
  fetchTrackSourcemapPage,
  fetchUploadTrackSourcemap,
  type TrackSourcemap
} from '@/api/track'
import { fmtTrackSize } from '../../shared/useTrackApp'
import { adaptTrackPage } from './trackTable'

export function useSourcemaps(tab: Ref<string>, appKey: Ref<string>) {
  const { t } = useI18n()
  // ===== 符号表 tab：按共享选中应用过滤 + release 精确筛；上传/删除走应用编辑权限码 =====
  const smRelease = ref('')
  const smUploadVisible = ref(false)

  const {
    columns: smColumns,
    data: smData,
    loading: smLoading,
    pagination: smPagination,
    handleSizeChange: handleSmSizeChange,
    handleCurrentChange: handleSmCurrentChange,
    fetchData: fetchSourcemaps,
    replaceSearchParams: replaceSmParams
  } = useTable({
    core: {
      apiFn: fetchTrackSourcemapPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等切到该 tab 且 appKey 就绪后手动触发
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 64, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'appRelease',
          label: 'Release',
          minWidth: 140,
          fixed: 'left',
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'filename',
          label: t('pages.track.app.filename'),
          minWidth: 220,
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'sizeBytes',
          label: t('pages.track.shared.size'),
          width: 100,
          align: 'right',
          headerAlign: 'right',
          className: 'tabular-nums',
          formatter: (row: TrackSourcemap) => fmtTrackSize(row.sizeBytes)
        },
        {
          prop: 'createTime',
          label: t('pages.track.app.uploadTime'),
          width: 176,
          className: 'tabular-nums',
          formatter: (row: TrackSourcemap) => fmtTrackTimeAuto(row.createTime)
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 92,
          fixed: 'right',
          formatter: (row: TrackSourcemap) =>
            hasPerm('sys:track-app:edit')
              ? h(ArtButtonTable, { type: 'delete', onClick: () => handleSmDelete(row) })
              : null
        }
      ]
    },
    transform: {
      responseAdapter: adaptTrackPage
    }
  })

  const loadSourcemaps = async (): Promise<void> => {
    if (tab.value !== 'sourcemap' || !appKey.value) return
    const params: Record<string, string | number> = {
      appKey: appKey.value,
      pageNum: 1,
      pageSize: 20
    }
    if (smRelease.value) params.appRelease = smRelease.value
    replaceSmParams(params)
    await fetchSourcemaps()
  }

  const searchSourcemaps = (): void => {
    if (!appKey.value) {
      ElMessage.warning(t('pages.track.app.sourcemapNeedApp'))
      return
    }
    void loadSourcemaps()
  }

  // 切到符号表 tab / 应用变化时加载（首载在 appKey 就绪后触发）
  watch([tab, appKey], loadSourcemaps, { immediate: true })

  const onSubmitSourcemap = async (payload: { appRelease: string; file: File }): Promise<void> => {
    const form = new FormData()
    form.append('file', payload.file)
    form.append('appKey', appKey.value)
    form.append('appRelease', payload.appRelease)
    try {
      await fetchUploadTrackSourcemap(form)
    } catch {
      return
    }
    smUploadVisible.value = false
    await fetchSourcemaps()
  }

  const handleSmDelete = async (row: TrackSourcemap): Promise<void> => {
    try {
      await ElMessageBox.confirm(
        t('pages.track.app.deleteSourcemapConfirm', {
          filename: row.filename,
          release: row.appRelease
        }),
        t('pages.track.shared.deleteConfirmTitle'),
        {
          type: 'warning',
          confirmButtonText: t('pages.track.shared.del'),
          cancelButtonText: t('common.cancel')
        }
      )
    } catch {
      return
    }
    try {
      await fetchRemoveTrackSourcemap(row.id)
    } catch {
      return
    }
    await fetchSourcemaps()
  }

  return {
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
  }
}
