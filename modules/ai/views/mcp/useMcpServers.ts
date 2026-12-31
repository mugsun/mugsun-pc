import { computed, h, onScopeDispose, reactive, ref } from 'vue'
import { ElSwitch } from 'element-plus'
import { useI18n } from 'vue-i18n'
import type { ColumnOption } from '@/types/component'
import { type AiId, fetchAiMcpServerList, fetchToggleAiMcpServer } from '../../api'
import { useLatestRequest } from '../datasource/useLatestRequest'

type Server = { id: AiId; name?: string; description?: string; status?: number }
export function useMcpServers() {
  const { t } = useI18n()
  const request = useLatestRequest()
  const servers = ref<Server[]>([])
  const toggling = reactive(new Set<AiId>())
  let epoch = 0
  function loadServers() {
    return request.load(
      () => fetchAiMcpServerList(),
      (rows) => {
        servers.value = (rows ?? []).flatMap((row) =>
          row.id == null ? [] : [{ ...row, id: row.id }]
        )
      }
    )
  }
  function leaveServers() {
    epoch++
    toggling.clear()
    request.invalidate()
    servers.value = []
  }
  onScopeDispose(leaveServers)
  const serverColumns = computed<ColumnOption<Server>[]>(() => [
    { prop: 'name', label: t('aiMcpList.colTool'), minWidth: 160 },
    { prop: 'description', label: t('aiMcpList.colDescription'), minWidth: 200 },
    {
      prop: 'enabled',
      label: t('aiMcpList.colEnabled'),
      width: 100,
      showOverflowTooltip: false,
      formatter: (row: Server) =>
        h(ElSwitch, {
          modelValue: row.status === 1,
          loading: toggling.has(row.id),
          'onUpdate:modelValue': async (v: string | number | boolean) => {
            if (!request.active() || toggling.has(row.id)) return
            const started = epoch
            toggling.add(row.id)
            try {
              await fetchToggleAiMcpServer({ id: row.id, status: v ? 1 : 0 })
              if (started !== epoch) return
              const current = servers.value.find((server) => server.id === row.id)
              if (request.active() && current) {
                current.status = v ? 1 : 0
                await loadServers()
              }
            } catch {
              // The controlled switch retains its previous value on failure.
            } finally {
              if (started === epoch) toggling.delete(row.id)
            }
          }
        })
    }
  ])
  return {
    servers,
    serverColumns,
    loadServers,
    leaveServers,
    serverLoading: request.loading,
    serverFailed: request.failed
  }
}
