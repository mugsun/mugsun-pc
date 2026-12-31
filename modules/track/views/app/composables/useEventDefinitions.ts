import { h, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtButtonTable from '@/components/core/forms/art-button-table/index.vue'
import { useTable } from '@/hooks/core/useTable'
import { hasPerm } from '@/utils/permission'
import { fmtTrackTimeAuto } from '../../shared/useTrackApp'
import { fetchSaveTrackEventDef, fetchTrackEventDefPage } from '@/api/track'
import { useEnabledTag, adaptTrackPage } from './trackTable'

type Definition = Awaited<ReturnType<typeof fetchTrackEventDefPage>>['records'][number] & {
  firstSeenTime?: string
  lastSeenTime?: string
}

export function useEventDefinitions(tab: Ref<string>, appKey: Ref<string>) {
  const { t } = useI18n()
  const enabledTag = useEnabledTag()
  const defEventName = ref('')
  const defStatus = ref<number | undefined>(undefined)
  const defDialogVisible = ref(false)
  const currentDef = ref<ApiEntity<'TrackEventDef'>>({})

  const {
    columns: defColumns,
    data: defData,
    loading: defLoading,
    pagination: defPagination,
    handleSizeChange: handleDefSizeChange,
    handleCurrentChange: handleDefCurrentChange,
    fetchData: fetchDefs,
    replaceSearchParams: replaceDefParams
  } = useTable({
    core: {
      apiFn: fetchTrackEventDefPage,
      apiParams: { pageNum: 1, pageSize: 20 },
      // 首载等切到该 tab 且 appKey 就绪后手动触发
      immediate: false,
      paginationKey: { current: 'pageNum', size: 'pageSize' },
      columnsFactory: () => [
        { type: 'index', width: 54, fixed: 'left', label: t('pages.track.shared.index') },
        {
          prop: 'eventName',
          label: t('pages.track.shared.eventName'),
          minWidth: 130,
          fixed: 'left',
          className: 'font-mono-code',
          showOverflowTooltip: true
        },
        {
          prop: 'displayName',
          label: t('pages.track.app.displayName'),
          minWidth: 100,
          showOverflowTooltip: true
        },
        {
          prop: 'description',
          label: t('pages.track.app.description'),
          minWidth: 120,
          showOverflowTooltip: true
        },
        {
          prop: 'owner',
          label: t('pages.track.app.owner'),
          width: 84,
          formatter: (row: Definition) => row.owner || '-'
        },
        {
          prop: 'status',
          label: t('pages.track.shared.status'),
          width: 72,
          showOverflowTooltip: false,
          formatter: (row: Definition) => enabledTag(row.status)
        },
        {
          prop: 'firstSeenTime',
          label: t('pages.track.app.firstReport'),
          width: 140,
          className: 'tabular-nums',
          formatter: (row: Definition) => fmtTrackTimeAuto(row.firstSeenTime)
        },
        {
          prop: 'lastSeenTime',
          label: t('pages.track.app.lastReport'),
          width: 140,
          className: 'tabular-nums',
          formatter: (row: Definition) => fmtTrackTimeAuto(row.lastSeenTime)
        },
        {
          prop: 'operation',
          label: t('pages.track.shared.operation'),
          width: 76,
          fixed: 'right',
          formatter: (row: Definition) =>
            hasPerm('sys:track-app:edit')
              ? h(ArtButtonTable, { type: 'edit', onClick: () => showDefDialog(row) })
              : null
        }
      ]
    },
    transform: {
      responseAdapter: adaptTrackPage
    }
  })

  const loadDefs = async (): Promise<void> => {
    if (tab.value !== 'eventDef' || !appKey.value) return
    const params: Record<string, string | number> = {
      appKey: appKey.value,
      pageNum: 1,
      pageSize: 20
    }
    if (defEventName.value) params.eventName = defEventName.value
    if (defStatus.value !== undefined) params.status = defStatus.value
    replaceDefParams(params)
    await fetchDefs()
  }

  // 切到事件定义 tab / 应用变化时加载（首载在 appKey 就绪后触发）
  watch([tab, appKey], loadDefs, { immediate: true })

  const showDefDialog = (row: Definition): void => {
    currentDef.value = { ...row }
    defDialogVisible.value = true
  }

  const onSubmitDef = async (form: ApiEntity<'TrackEventDef'>): Promise<void> => {
    // 仅 displayName/description/owner/status 可改（后端契约）
    try {
      await fetchSaveTrackEventDef({
        id: form.id,
        displayName: form.displayName,
        description: form.description,
        owner: form.owner,
        status: form.status
      })
    } catch {
      return
    }
    defDialogVisible.value = false
    await fetchDefs()
  }

  return {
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
  }
}
