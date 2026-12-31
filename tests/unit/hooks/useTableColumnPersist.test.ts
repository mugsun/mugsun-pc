import { nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

const fetchGetTableColumn = vi.fn()
const fetchSaveTableColumn = vi.fn().mockResolvedValue(undefined)
const fetchResetTableColumn = vi.fn().mockResolvedValue(undefined)
vi.mock('@/api/table-column', () => ({
  fetchGetTableColumn: (key: string) => fetchGetTableColumn(key),
  fetchSaveTableColumn: (key: string, config: string) => fetchSaveTableColumn(key, config),
  fetchResetTableColumn: (key: string) => fetchResetTableColumn(key)
}))

const { useTableColumnPersist } = await import('@/hooks/core/useTableColumnPersist')
const { withSetup } = await import('../helpers/withSetup')

describe('useTableColumnPersist 乱序恢复保护', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const setupColumns = () => {
    vi.useFakeTimers()
    fetchSaveTableColumn.mockClear()
    const load = Promise.withResolvers<{ configJson: string } | null>()
    fetchGetTableColumn.mockReturnValueOnce(load.promise)
    const factory = () => [{ prop: 'name', width: 120, visible: true }]
    const columnChecks = ref(factory())
    const setColumns = vi.fn((columns) => {
      columnChecks.value = columns
    })
    const resetColumns = vi.fn(() => {
      columnChecks.value = factory()
    })
    const { result, app } = withSetup(() =>
      useTableColumnPersist({
        tableKey: 's1',
        columnChecks,
        columnsFactory: factory,
        setColumns,
        resetColumns
      })
    )
    return { ...result, app, columnChecks, setColumns, resetColumns, load }
  }

  it('出厂列宽未变化时恢复默认也废弃旧加载，旧配置不会被回写', async () => {
    const { resetToDefault, app, columnChecks, setColumns, resetColumns, load } = setupColumns()
    await resetToDefault()
    expect(resetColumns).toHaveBeenCalledTimes(1)
    load.resolve({ configJson: JSON.stringify([{ key: 'name', width: 190, visible: true }]) })
    await vi.runAllTimersAsync()
    expect(setColumns).not.toHaveBeenCalled()
    expect(columnChecks.value[0].width).toBe(120)
    app.unmount()
    expect(fetchSaveTableColumn).not.toHaveBeenCalled()
  })

  it('加载先结束不释放恢复操作的锁，恢复期间的本地调整只在恢复结束后保存', async () => {
    const reset = Promise.withResolvers<void>()
    fetchResetTableColumn.mockReturnValueOnce(reset.promise)
    const { resetToDefault, app, columnChecks, resetColumns, load } = setupColumns()
    const pending = resetToDefault()
    load.resolve(null)
    await load.promise
    columnChecks.value[0].width = 150
    await nextTick()
    await vi.runAllTimersAsync()
    expect(fetchSaveTableColumn).not.toHaveBeenCalled()
    reset.resolve()
    await pending
    await vi.runAllTimersAsync()
    expect(resetColumns).not.toHaveBeenCalled()
    expect(fetchSaveTableColumn).toHaveBeenCalledTimes(1)
    expect(columnChecks.value[0].width).toBe(150)
    app.unmount()
  })

  it('重置失败保留持久化基线，防抖结束前卸载仅写回一次未保存的列宽', async () => {
    const { resetToDefault, app, columnChecks, resetColumns, load } = setupColumns()
    load.resolve({ configJson: JSON.stringify([{ key: 'name', width: 150, visible: true }]) })
    await vi.runAllTimersAsync()
    expect(columnChecks.value[0].width).toBe(150)
    columnChecks.value[0].width = 190
    await nextTick()
    fetchResetTableColumn.mockRejectedValueOnce(new Error('v1'))
    await expect(resetToDefault()).rejects.toThrow('v1')
    expect(resetColumns).not.toHaveBeenCalled()
    expect(columnChecks.value[0].width).toBe(190)
    expect(fetchSaveTableColumn).not.toHaveBeenCalled()
    app.unmount()
    expect(fetchSaveTableColumn).toHaveBeenCalledOnce()
    const [key, config] = fetchSaveTableColumn.mock.calls[0]
    expect(key).toBe('s1')
    expect(JSON.parse(config)).toEqual([{ key: 'name', width: 190, visible: true }])
    await vi.runAllTimersAsync()
    expect(fetchSaveTableColumn).toHaveBeenCalledOnce()
  })

  it('本地列宽在远程配置迟到时优先，不被旧快照覆盖', async () => {
    let resolveLoad!: (value: { configJson: string }) => void
    fetchGetTableColumn.mockReset()
    fetchSaveTableColumn.mockClear()
    fetchGetTableColumn.mockReturnValue(
      new Promise<{ configJson: string }>((resolve) => {
        resolveLoad = resolve
      })
    )
    const columnChecks = ref([{ key: 'name', width: 120, visible: true }])
    const setColumns = vi.fn()
    const { app } = withSetup(() =>
      useTableColumnPersist({
        tableKey: 's1',
        columnChecks,
        columnsFactory: () => [{ key: 'name', width: 120, visible: true }],
        setColumns,
        resetColumns: vi.fn(),
        debounce: 0
      } as never)
    )
    await vi.waitFor(() => expect(fetchGetTableColumn).toHaveBeenCalledWith('s1'))
    columnChecks.value[0].width = 190
    await nextTick()
    resolveLoad({ configJson: JSON.stringify([{ key: 'name', width: 120, visible: true }]) })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(setColumns).not.toHaveBeenCalled()
    expect(fetchSaveTableColumn).toHaveBeenCalled()
    app.unmount()
  })
})
