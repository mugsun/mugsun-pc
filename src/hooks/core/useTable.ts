/**
 * useTable - 企业级表格数据管理方案
 *
 * 功能完整的表格数据管理解决方案，专为后台管理系统设计。
 * 封装了表格开发中的所有常见需求，让你专注于业务逻辑。
 *
 * ## 主要功能
 *
 * 1. 数据管理 - 自动处理 API 请求、响应转换、加载状态和错误处理
 * 2. 分页控制 - 自动同步分页状态、移动端适配、智能页码边界处理
 * 3. 搜索功能 - 防抖搜索优化、参数管理、一键重置、参数过滤
 * 4. 缓存系统 - 智能请求缓存、多种清理策略、自动过期管理、统计信息
 * 5. 刷新策略 - 提供 5 种刷新方法适配不同业务场景（新增/更新/删除/手动/定时）
 * 6. 列配置管理 - 动态显示/隐藏列、列排序、配置持久化、批量操作（可选）
 *
 * @module useTable
 */

import {
  ref,
  reactive,
  computed,
  watch,
  onMounted,
  onScopeDispose,
  nextTick,
  readonly,
  getCurrentInstance,
  getCurrentScope
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { hash } from 'ohash'
import { useTableColumns } from './useTableColumns'
import type { ColumnOption } from '@/types/component'
import {
  TableCache,
  CacheInvalidationStrategy,
  type ApiResponse
} from '../../utils/table/tableCache'
import {
  type TableError,
  defaultResponseAdapter,
  extractTableData,
  updatePaginationFromResponse,
  createSmartDebounce,
  isDebouncedCanceledError,
  createErrorHandler
} from '../../utils/table/tableUtils'
import { tableConfig } from '../../utils/table/tableConfig'

// 类型推导工具类型
type TableApi = (...args: never[]) => Promise<unknown>
type TableRequest<P, R> = (params: P, options?: { signal: AbortSignal }) => Promise<R>
type InferApiParams<T extends TableApi> = NonNullable<Parameters<T>[0]> & object
type InferApiResponse<T extends TableApi> = Awaited<ReturnType<T>>
type InferRecordType<T> = T extends { records?: (infer U)[] }
  ? U
  : T extends (infer U)[]
    ? U
    : never

/** URL Query 双向同步配置 */
export interface UseTableSyncUrlOptions {
  /** 允许同步到 URL 的筛选字段白名单（未传时同步除排除项外的全部查询字段） */
  keys?: string[]
}

// 优化的配置接口 - 支持自动类型推导
export interface UseTableConfig<
  TApiFn extends TableApi = TableApi,
  TRecord = InferRecordType<InferApiResponse<TApiFn>>,
  TParams = InferApiParams<TApiFn>,
  TResponse = InferApiResponse<TApiFn>
> {
  // 核心配置
  core: {
    /** API 请求函数 */
    apiFn: TApiFn & TableRequest<TParams, TResponse>
    /** 默认请求参数 */
    apiParams?: Partial<TParams>
    /** 排除 apiParams 中的属性 */
    excludeParams?: string[]
    /** 是否立即加载数据 */
    immediate?: boolean
    /** 是否向 apiFn 第二参透传 { signal }（默认仅在 apiFn.length >= 2 时透传） */
    passSignal?: boolean
    /** 列配置工厂函数 */
    columnsFactory?: () => ColumnOption<TRecord>[]
    /** 自定义分页字段映射 */
    paginationKey?: {
      /** 当前页码字段名，默认为 'current' */
      current?: string
      /** 每页条数字段名，默认为 'size' */
      size?: string
    }
  }

  /** URL Query 双向同步（开启后支持刷新恢复与浏览器前进/后退） */
  syncUrl?: boolean | UseTableSyncUrlOptions

  // 数据处理
  transform?: {
    /** 数据转换函数 */
    dataTransformer?: (data: TRecord[]) => TRecord[]
    /** 响应数据适配器 */
    responseAdapter?: (response: TResponse) => ApiResponse<TRecord>
  }

  // 性能优化
  performance?: {
    /** 是否启用缓存 */
    enableCache?: boolean
    /** 缓存时间（毫秒） */
    cacheTime?: number
    /** 防抖延迟时间（毫秒） */
    debounceTime?: number
    /** 最大缓存条数限制 */
    maxCacheSize?: number
  }

  // 生命周期钩子
  hooks?: {
    /** 数据加载成功回调（仅网络请求成功时触发） */
    onSuccess?: (data: TRecord[], response: ApiResponse<TRecord>) => void
    /** 错误处理回调 */
    onError?: (error: TableError) => void
    /** 缓存命中回调（从缓存获取数据时触发） */
    onCacheHit?: (data: TRecord[], response: ApiResponse<TRecord>) => void
    /** 加载状态变化回调 */
    onLoading?: (loading: boolean) => void
    /** 重置表单回调函数 */
    resetFormCallback?: () => void
    /** URL Query 恢复或浏览器前进/后退同步回调 */
    onUrlSync?: (params: Record<string, unknown>) => void
  }

  // 调试配置
  debug?: {
    /** 是否启用日志输出 */
    enableLog?: boolean
    /** 日志级别 */
    logLevel?: 'info' | 'warn' | 'error'
  }
}

export function useTable<TApiFn extends TableApi>(config: UseTableConfig<TApiFn>) {
  return useTableImpl(config)
}

/**
 * useTable 的核心实现 - 强大的表格数据管理 Hook
 *
 * 提供完整的表格解决方案，包括：
 * - 数据获取与缓存
 * - 分页控制
 * - 搜索功能
 * - 智能刷新策略
 * - 错误处理
 * - 列配置管理
 */
function useTableImpl<TApiFn extends TableApi>(config: UseTableConfig<TApiFn>) {
  type TRecord = InferRecordType<InferApiResponse<TApiFn>>
  type TParams = InferApiParams<TApiFn>
  const {
    core: {
      apiFn,
      apiParams = {} as Partial<TParams>,
      excludeParams = [],
      immediate = true,
      passSignal,
      columnsFactory,
      paginationKey
    },
    syncUrl,
    transform: { dataTransformer, responseAdapter = defaultResponseAdapter } = {},
    performance: {
      enableCache = false,
      cacheTime = 5 * 60 * 1000,
      debounceTime = 300,
      maxCacheSize = 50
    } = {},
    hooks: { onSuccess, onError, onCacheHit, resetFormCallback, onUrlSync } = {},
    debug: { enableLog = false } = {}
  } = config

  const pageKey = paginationKey?.current || tableConfig.paginationKey.current
  const sizeKey = paginationKey?.size || tableConfig.paginationKey.size
  const defaultApiParamsRecord = (apiParams || {}) as Record<string, unknown>
  const defaultPageNum =
    Number.isInteger(Number(defaultApiParamsRecord[pageKey])) &&
    Number(defaultApiParamsRecord[pageKey]) > 0
      ? Number(defaultApiParamsRecord[pageKey])
      : 1
  const defaultPageSize =
    Number.isInteger(Number(defaultApiParamsRecord[sizeKey])) &&
    Number(defaultApiParamsRecord[sizeKey]) > 0
      ? Number(defaultApiParamsRecord[sizeKey])
      : 10

  // 响应式触发器，用于缓存变更后通知 cacheInfo 重算
  const cacheUpdateTrigger = ref(0)

  const logger = {
    log: (message: string, ...args: unknown[]) => {
      if (enableLog) {
        console.log(`[useTable] ${message}`, ...args)
      }
    },
    warn: (message: string, ...args: unknown[]) => {
      if (enableLog) {
        console.warn(`[useTable] ${message}`, ...args)
      }
    },
    error: (message: string, ...args: unknown[]) => {
      if (enableLog) {
        console.error(`[useTable] ${message}`, ...args)
      }
    }
  }

  const cache = enableCache ? new TableCache<TRecord>(cacheTime, maxCacheSize, enableLog) : null

  type LoadingState = 'idle' | 'loading' | 'success' | 'error'
  const loadingState = ref<LoadingState>('idle')
  const loading = computed(() => loadingState.value === 'loading')

  const error = ref<TableError | null>(null)
  const data = ref<TRecord[]>([])
  let abortController: AbortController | null = null
  let requestSeq = 0
  let disposed = false
  let cacheCleanupTimer: NodeJS.Timeout | null = null

  const searchParams = reactive(
    Object.assign(
      {
        [pageKey]: defaultPageNum,
        [sizeKey]: defaultPageSize
      },
      apiParams || {}
    ) as TParams
  )

  const pagination = reactive<Api.Common.PaginationParams>({
    current: ((searchParams as Record<string, unknown>)[pageKey] as number) || defaultPageNum,
    size: ((searchParams as Record<string, unknown>)[sizeKey] as number) || defaultPageSize,
    total: 0
  })

  // ===== URL Query 双向同步（按需启用，避免无 Router 的单测与普通表格受影响） =====
  const hasInstance = Boolean(getCurrentInstance())
  const syncUrlEnabled = Boolean(syncUrl) && hasInstance
  const syncUrlRoute = syncUrlEnabled ? useRoute() : undefined
  const syncUrlRouter = syncUrlEnabled ? useRouter() : undefined
  const urlSyncActive = Boolean(syncUrlRoute && syncUrlRouter)
  const allowedUrlKeys =
    typeof syncUrl === 'object' && Array.isArray(syncUrl.keys) ? new Set(syncUrl.keys) : null
  const initialRoutePath = urlSyncActive ? syncUrlRoute!.path : ''
  const trackedUrlKeys = new Set<string>([
    ...Object.keys(defaultApiParamsRecord).filter(
      (k) =>
        k !== pageKey &&
        k !== sizeKey &&
        !excludeParams.includes(k) &&
        (!allowedUrlKeys || allowedUrlKeys.has(k))
    )
  ])
  if (allowedUrlKeys) {
    allowedUrlKeys.forEach((k) => trackedUrlKeys.add(k))
  }
  let isSyncingToUrl = false
  let isRestoringFromUrl = false
  let lastWrittenQuerySnapshot = ''

  const isTrackableUrlKey = (key: string): boolean => {
    if (key === pageKey || key === sizeKey) return true
    if (excludeParams.includes(key)) return false
    if (allowedUrlKeys) return allowedUrlKeys.has(key)
    return true
  }

  const normalizeQueryValueForCompare = (value: unknown): string | string[] | undefined => {
    if (value === undefined || value === null || value === '') return undefined
    if (Array.isArray(value)) {
      const cleaned = value
        .filter((item) => item !== undefined && item !== null && item !== '')
        .map((item) => String(item))
      return cleaned.length > 0 ? cleaned : undefined
    }
    return String(value)
  }

  const serializeQuery = (query: Record<string, unknown>): string => {
    const entries: Array<[string, string | string[]]> = []
    Object.keys(query)
      .sort()
      .forEach((key) => {
        const normalized = normalizeQueryValueForCompare(query[key])
        if (normalized !== undefined) {
          entries.push([key, normalized])
        }
      })
    return JSON.stringify(entries)
  }

  const parseQueryValue = (key: string, raw: unknown): unknown => {
    if (raw === undefined || raw === null || raw === '') return undefined
    if (key === pageKey || key === sizeKey) {
      const str = Array.isArray(raw) ? raw[0] : raw
      const num = Number(str)
      return Number.isInteger(num) && num > 0 ? num : undefined
    }
    const defaultVal = defaultApiParamsRecord[key]
    if (Array.isArray(raw)) {
      const cleaned = raw
        .filter((item) => item !== undefined && item !== null && String(item) !== '')
        .map((item) => String(item))
      if (cleaned.length === 0) return undefined
      return Array.isArray(defaultVal) ? cleaned : cleaned[0]
    }
    const str = String(raw)
    if (typeof defaultVal === 'number') {
      const num = Number(str)
      return Number.isFinite(num) ? num : undefined
    }
    if (typeof defaultVal === 'boolean') {
      if (str === 'true' || str === '1') return true
      if (str === 'false' || str === '0') return false
      return undefined
    }
    return str
  }

  const buildNextUrlQuery = (
    source: Record<string, unknown>
  ): Record<string, string | string[]> => {
    const nextQuery: Record<string, string | string[]> = {}
    const currentQuery = (syncUrlRoute?.query || {}) as Record<string, unknown>

    // 保留非本表格管理的无关 query 参数
    Object.entries(currentQuery).forEach(([key, val]) => {
      if (key === pageKey || key === sizeKey) return
      if (trackedUrlKeys.has(key)) return
      if (allowedUrlKeys && allowedUrlKeys.has(key)) return
      if (!allowedUrlKeys && key in source) return
      const normalized = normalizeQueryValueForCompare(val)
      if (normalized !== undefined) {
        nextQuery[key] = normalized
      }
    })

    const rawPage = Number(source[pageKey] ?? pagination.current)
    if (Number.isInteger(rawPage) && rawPage > 0 && rawPage !== defaultPageNum) {
      nextQuery[pageKey] = String(rawPage)
    }

    const rawSize = Number(source[sizeKey] ?? pagination.size)
    if (Number.isInteger(rawSize) && rawSize > 0 && rawSize !== defaultPageSize) {
      nextQuery[sizeKey] = String(rawSize)
    }

    Object.entries(source).forEach(([key, val]) => {
      if (key === pageKey || key === sizeKey) return
      if (!isTrackableUrlKey(key)) return
      trackedUrlKeys.add(key)
      const normalized = normalizeQueryValueForCompare(val)
      if (normalized !== undefined) {
        nextQuery[key] = normalized
      }
    })

    return nextQuery
  }

  const writeParamsToUrl = (source: Record<string, unknown>): void => {
    if (!urlSyncActive || !syncUrlRoute || !syncUrlRouter || isRestoringFromUrl) return
    if (syncUrlRoute.path !== initialRoutePath) return

    const nextQuery = buildNextUrlQuery(source)
    const nextSnapshot = serializeQuery(nextQuery)
    const currentSnapshot = serializeQuery(syncUrlRoute.query as Record<string, unknown>)
    lastWrittenQuerySnapshot = nextSnapshot

    if (nextSnapshot === currentSnapshot) return

    isSyncingToUrl = true
    Promise.resolve(syncUrlRouter.replace({ query: nextQuery }))
      .catch(() => {
        // 忽略重复导航或被用户中断的 replace
      })
      .finally(() => {
        isSyncingToUrl = false
      })
  }

  const restoreParamsFromUrl = (notify = false): Record<string, unknown> => {
    if (!urlSyncActive || !syncUrlRoute) return {}

    const query = syncUrlRoute.query as Record<string, unknown>
    const paramsRecord = searchParams as Record<string, unknown>
    const restored: Record<string, unknown> = {}

    // 清理之前已跟踪但当前 URL 中已被移除的筛选字段（回退到默认值或删除）
    if (notify) {
      trackedUrlKeys.forEach((key) => {
        if (key === pageKey || key === sizeKey) return
        if (!(key in query)) {
          if (key in defaultApiParamsRecord) {
            paramsRecord[key] = defaultApiParamsRecord[key]
          } else {
            delete paramsRecord[key]
          }
        }
      })
    }

    const parsedPage = parseQueryValue(pageKey, query[pageKey])
    const nextPage = typeof parsedPage === 'number' ? parsedPage : defaultPageNum
    const parsedSize = parseQueryValue(sizeKey, query[sizeKey])
    const nextSize = typeof parsedSize === 'number' ? parsedSize : defaultPageSize

    if (notify || pageKey in query) {
      pagination.current = nextPage
      paramsRecord[pageKey] = nextPage
      restored[pageKey] = nextPage
    }
    if (notify || sizeKey in query) {
      pagination.size = nextSize
      paramsRecord[sizeKey] = nextSize
      restored[sizeKey] = nextSize
    }

    Object.entries(query).forEach(([key, raw]) => {
      if (key === pageKey || key === sizeKey) return
      if (!isTrackableUrlKey(key)) return
      const parsed = parseQueryValue(key, raw)
      if (parsed === undefined) return
      trackedUrlKeys.add(key)
      paramsRecord[key] = parsed
      restored[key] = parsed
    })

    lastWrittenQuerySnapshot = serializeQuery(query)
    if (onUrlSync && (notify || Object.keys(restored).length > 0)) {
      onUrlSync(restored)
    }
    return restored
  }

  if (urlSyncActive) {
    restoreParamsFromUrl(false)
    watch(
      () => syncUrlRoute!.query,
      (newQuery) => {
        if (isSyncingToUrl) return
        if (syncUrlRoute!.path !== initialRoutePath) return
        const snapshot = serializeQuery(newQuery as Record<string, unknown>)
        if (snapshot === lastWrittenQuerySnapshot) return

        isRestoringFromUrl = true
        try {
          restoreParamsFromUrl(true)
          void getData()
        } finally {
          isRestoringFromUrl = false
        }
      }
    )
  }

  const { width } = useWindowSize()
  const mobilePagination = computed(() => ({
    ...pagination,
    small: width.value < 768
  }))

  const columnConfig = columnsFactory ? useTableColumns<TRecord>(columnsFactory) : null
  const columns = columnConfig?.columns
  const columnChecks = columnConfig?.columnChecks

  const hasData = computed(() => data.value.length > 0)

  const cacheInfo = computed(() => {
    void cacheUpdateTrigger.value
    if (!cache) return { total: 0, size: '0KB', hitRate: '0 avg hits' }
    return cache.getStats()
  })

  const handleError = createErrorHandler(onError, enableLog)

  const clearCache = (strategy: CacheInvalidationStrategy, context?: string): void => {
    if (!cache) return

    let clearedCount: number

    switch (strategy) {
      case CacheInvalidationStrategy.CLEAR_ALL:
        cache.clear()
        logger.log(`清空所有缓存 - ${context || ''}`)
        break

      case CacheInvalidationStrategy.CLEAR_CURRENT:
        clearedCount = cache.clearCurrentSearch(searchParams)
        logger.log(`清空当前搜索缓存 ${clearedCount} 条 - ${context || ''}`)
        break

      case CacheInvalidationStrategy.CLEAR_PAGINATION:
        clearedCount = cache.clearPagination()
        logger.log(`清空分页缓存 ${clearedCount} 条 - ${context || ''}`)
        break

      case CacheInvalidationStrategy.KEEP_ALL:
      default:
        logger.log(`保持缓存不变 - ${context || ''}`)
        break
    }
    cacheUpdateTrigger.value++
  }

  const startFetch = (params?: Partial<TParams>, useCache?: boolean) => {
    const seq = ++requestSeq
    if (disposed) return { seq, result: Promise.resolve() }
    return { seq, result: fetchData(params, useCache) }
  }

  const fetchData = async (
    params?: Partial<TParams>,
    useCache = enableCache
  ): Promise<ApiResponse<TRecord>> => {
    if (abortController) {
      abortController.abort()
    }

    const currentController = new AbortController()
    abortController = currentController

    loadingState.value = 'loading'
    error.value = null

    try {
      let requestParams = Object.assign(
        {},
        searchParams,
        {
          [pageKey]: pagination.current,
          [sizeKey]: pagination.size
        },
        params || {}
      ) as TParams

      if (excludeParams.length > 0) {
        const filteredParams = Object.assign({}, requestParams)
        excludeParams.forEach((key) => {
          delete (filteredParams as Record<string, unknown>)[key]
        })
        requestParams = filteredParams as TParams
      }

      if (urlSyncActive) {
        // getData({ q }) 直接传参时，翻页也要沿用刚写入 URL 的筛选值。
        if (params) {
          const current = searchParams as Record<string, unknown>
          for (const [key, value] of Object.entries(params)) {
            if (key !== pageKey && key !== sizeKey && isTrackableUrlKey(key)) current[key] = value
          }
        }
        writeParamsToUrl(requestParams as Record<string, unknown>)
      }

      if (useCache && cache) {
        const cachedItem = cache.get(requestParams)
        if (cachedItem) {
          data.value = cachedItem.data
          updatePaginationFromResponse(pagination, cachedItem.response)

          // 避免重复赋相同值触发响应式循环更新
          const paramsRecord = searchParams as Record<string, unknown>
          if (paramsRecord[pageKey] !== pagination.current) {
            paramsRecord[pageKey] = pagination.current
          }
          if (paramsRecord[sizeKey] !== pagination.size) {
            paramsRecord[sizeKey] = pagination.size
          }

          loadingState.value = 'success'

          // 缓存命中时触发专门的回调，而不是 onSuccess
          if (onCacheHit) {
            onCacheHit(cachedItem.data, cachedItem.response)
          }

          logger.log(`缓存命中`)
          return cachedItem.response
        }
      }

      const shouldPassSignal =
        passSignal === true || (passSignal === undefined && apiFn.length >= 2)
      const invoke: TableRequest<TParams, InferApiResponse<TApiFn>> = apiFn
      const response = shouldPassSignal
        ? await invoke(requestParams, { signal: currentController.signal })
        : await invoke(requestParams)

      // 已被新请求取代的陈旧请求静默丢弃（不碰活跃请求状态）
      if (abortController !== currentController) {
        return { records: [], total: 0, current: 1, size: 10 }
      }
      // 仍是当前请求但被外部 cancelRequest() 主动取消：恢复 idle 状态防永久卡在 loading
      if (currentController.signal.aborted) {
        loadingState.value = 'idle'
        return { records: [], total: 0, current: 1, size: 10 }
      }

      const standardResponse = responseAdapter(response)
      let tableData = extractTableData(standardResponse)

      if (dataTransformer) {
        tableData = dataTransformer(tableData)
      }

      data.value = tableData
      updatePaginationFromResponse(pagination, standardResponse)

      // 避免重复赋相同值触发响应式循环更新
      const paramsRecord = searchParams as Record<string, unknown>
      if (paramsRecord[pageKey] !== pagination.current) {
        paramsRecord[pageKey] = pagination.current
      }
      if (paramsRecord[sizeKey] !== pagination.size) {
        paramsRecord[sizeKey] = pagination.size
      }

      if (useCache && cache) {
        cache.set(requestParams, tableData, standardResponse)
        cacheUpdateTrigger.value++
        logger.log(`数据已缓存`)
      }

      loadingState.value = 'success'

      if (onSuccess) {
        onSuccess(tableData, standardResponse)
      }

      return standardResponse
    } catch (err) {
      // 已被新请求取代的陈旧请求静默退出，绝不关闭活跃请求的 loading、不清空数据、不覆写 error
      if (abortController !== currentController) {
        return { records: [], total: 0, current: 1, size: 10 }
      }
      if (currentController.signal.aborted || isDebouncedCanceledError(err)) {
        // 仅当自身仍是当前活跃请求且被主动取消时才回到 idle
        loadingState.value = 'idle'
        return { records: [], total: 0, current: 1, size: 10 }
      }

      loadingState.value = 'error'
      data.value = []
      const tableError = handleError(err, '获取表格数据失败')
      // 对外暴露的 error 状态须落地，页面才能据此渲染失败态
      error.value = tableError
      throw tableError
    } finally {
      if (abortController === currentController) {
        abortController = null
      }
    }
  }

  const getData = async (params?: Partial<TParams>): Promise<ApiResponse<TRecord> | void> => {
    debouncedGetDataByPage.cancel()
    try {
      return await startFetch(params).result
    } catch {
      return Promise.resolve()
    }
  }

  const getDataByPage = async (params?: Partial<TParams>): Promise<ApiResponse<TRecord> | void> => {
    if (disposed) return
    pagination.current = 1
    ;(searchParams as Record<string, unknown>)[pageKey] = 1

    // 搜索时清空当前搜索条件的缓存，确保获取最新数据
    clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '搜索数据')

    try {
      return await startFetch(params, false).result
    } catch {
      return Promise.resolve()
    }
  }

  const debouncedGetDataByPage = createSmartDebounce(getDataByPage, debounceTime)

  const resetSearchParams = async (): Promise<void> => {
    if (disposed) return
    debouncedGetDataByPage.cancel()

    const paramsRecord = searchParams as Record<string, unknown>
    const defaultPagination = {
      [pageKey]: 1,
      [sizeKey]: (paramsRecord[sizeKey] as number) || 10
    }

    Object.keys(searchParams).forEach((key) => {
      delete paramsRecord[key]
    })

    Object.assign(searchParams, apiParams || {}, defaultPagination)

    pagination.current = 1
    pagination.size = defaultPagination[sizeKey] as number
    error.value = null

    clearCache(CacheInvalidationStrategy.CLEAR_ALL, '重置搜索')
    await getData()

    if (resetFormCallback) {
      await nextTick()
      if (!disposed) resetFormCallback()
    }
  }

  const invalidateRequest = () => {
    requestSeq++
    abortController?.abort()
    abortController = null
    if (loadingState.value === 'loading') loadingState.value = 'idle'
  }

  // 替换搜索参数：适用于表单查询，避免旧字段残留
  const replaceSearchParams = (params?: Partial<TParams>): void => {
    if (disposed) return
    debouncedGetDataByPage.cancel()
    invalidateRequest()
    const paramsRecord = searchParams as Record<string, unknown>
    const currentSize = pagination.size || ((paramsRecord[sizeKey] as number) ?? 10)

    Object.keys(searchParams).forEach((key) => {
      if (key !== pageKey && key !== sizeKey) {
        delete paramsRecord[key]
      }
    })

    Object.assign(
      searchParams,
      {
        [pageKey]: 1,
        [sizeKey]: currentSize
      },
      params || {}
    )

    pagination.current = 1
    pagination.size = currentSize
  }

  const handleSizeChange = async (newSize: number): Promise<void> => {
    if (disposed || !Number.isSafeInteger(newSize) || newSize <= 0) return

    debouncedGetDataByPage.cancel()

    const paramsRecord = searchParams as Record<string, unknown>
    pagination.size = newSize
    pagination.current = 1
    paramsRecord[sizeKey] = newSize
    paramsRecord[pageKey] = 1

    clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '分页大小变化')

    await getData()
  }

  const handleCurrentChange = async (newCurrent: number): Promise<void> => {
    if (disposed || !Number.isSafeInteger(newCurrent) || newCurrent <= 0) return

    if (pagination.current === newCurrent) {
      logger.log('分页页码未变化，跳过请求')
      return
    }

    // 同页已在上方去重。快速连续翻页由 startFetch 取消旧请求并忽略迟到的响应。
    debouncedGetDataByPage.cancel()
    pagination.current = newCurrent
    ;(searchParams as Record<string, unknown>)[pageKey] = newCurrent
    await getData()
  }

  const refreshCreate = async (): Promise<void> => {
    if (disposed) return
    debouncedGetDataByPage.cancel()
    pagination.current = 1
    ;(searchParams as Record<string, unknown>)[pageKey] = 1
    clearCache(CacheInvalidationStrategy.CLEAR_PAGINATION, '新增数据')
    await getData()
  }

  const refreshUpdate = async (): Promise<void> => {
    clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '编辑数据')
    await getData()
  }

  const refreshRemove = async (): Promise<void> => {
    const { current } = pagination
    const params = searchParams as Record<string, unknown>
    // 响应可能把当前页夹到新的末页，比较查询条件时排除页码。
    const filters = () => hash({ ...params, [pageKey]: undefined })
    const originalFilters = filters()
    const isCurrent = (seq: number) =>
      !disposed && seq === requestSeq && filters() === originalFilters

    clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '删除数据')
    // 这里必须保留刷新失败，让调用方看到原始错误，也禁止在失败时错误回退页码。
    const refresh = startFetch()
    await refresh.result
    if (!isCurrent(refresh.seq) || loadingState.value !== 'success') return

    // 当前页删空且非首页时自动回退到上一页
    if (data.value.length === 0 && current > 1) {
      pagination.current = current - 1
      params[pageKey] = current - 1
      const fallback = startFetch()
      try {
        await fallback.result
      } catch (reason) {
        if (isCurrent(fallback.seq)) {
          pagination.current = current
          params[pageKey] = current
        }
        throw reason
      }
    }
  }

  const refreshData = async (): Promise<void> => {
    debouncedGetDataByPage.cancel()
    clearCache(CacheInvalidationStrategy.CLEAR_ALL, '手动刷新')
    await getData()
  }

  const refreshSoft = async (): Promise<void> => {
    clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '软刷新')
    await getData()
  }

  const cancelRequest = (): void => {
    invalidateRequest()
    debouncedGetDataByPage.cancel()
  }

  const clearData = (): void => {
    data.value = []
    error.value = null
    clearCache(CacheInvalidationStrategy.CLEAR_ALL, '清空数据')
  }

  const clearExpiredCache = (): number => {
    if (!cache) return 0
    const cleanedCount = cache.cleanupExpired()
    if (cleanedCount > 0) {
      cacheUpdateTrigger.value++
    }
    return cleanedCount
  }

  if (enableCache && cache && getCurrentScope()) {
    cacheCleanupTimer = setInterval(() => {
      const cleanedCount = cache.cleanupExpired()
      if (cleanedCount > 0) {
        logger.log(`自动清理 ${cleanedCount} 条过期缓存`)
        cacheUpdateTrigger.value++
      }
    }, cacheTime / 2)
  }

  if (immediate) {
    onMounted(async () => {
      await getData()
    })
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      cancelRequest()
      if (cache) {
        cache.clear()
      }
      if (cacheCleanupTimer) {
        clearInterval(cacheCleanupTimer)
      }
    })
  }

  // 优化的返回值结构
  return {
    // 数据相关
    /** 表格数据 */
    data,
    /** 数据加载状态 */
    loading: readonly(loading),
    /** 错误状态 */
    error: readonly(error),
    /** 数据是否为空 */
    isEmpty: computed(() => data.value.length === 0),
    /** 是否有数据 */
    hasData,

    // 分页相关
    /** 分页状态信息 */
    pagination: readonly(pagination),
    /** 移动端分页配置 */
    paginationMobile: mobilePagination,
    /** 页面大小变化处理 */
    handleSizeChange,
    /** 当前页变化处理 */
    handleCurrentChange,

    // 搜索相关 - 统一前缀
    /** 搜索参数 */
    searchParams,
    /** 替换搜索参数（适用于表单查询，避免旧字段残留） */
    replaceSearchParams,
    /** 重置搜索参数 */
    resetSearchParams,

    // 数据操作 - 更明确的操作意图
    /** 加载数据 */
    fetchData: getData,
    /** 获取数据 */
    getData: (params?: Partial<TParams>) => {
      debouncedGetDataByPage.cancel()
      return getDataByPage(params)
    },
    /** 获取数据（防抖） */
    getDataDebounced: debouncedGetDataByPage,
    /** 清空数据 */
    clearData,

    // 刷新策略
    /** 全量刷新：清空所有缓存，重新获取数据（适用于手动刷新按钮） */
    refreshData,
    /** 轻量刷新：仅清空当前搜索条件的缓存，保持分页状态（适用于定时刷新） */
    refreshSoft,
    /** 新增后刷新：回到第一页并清空分页缓存（适用于新增数据后） */
    refreshCreate,
    /** 更新后刷新：保持当前页，仅清空当前搜索缓存（适用于更新数据后） */
    refreshUpdate,
    /** 删除后刷新：智能处理页码，避免空页面（适用于删除数据后） */
    refreshRemove,

    // 缓存控制
    /** 缓存统计信息 */
    cacheInfo,
    /** 清除缓存，根据不同的业务场景选择性地清理缓存： */
    clearCache,
    // 支持4种清理策略
    // clearCache(CacheInvalidationStrategy.CLEAR_ALL, '手动刷新')     // 清空所有缓存
    // clearCache(CacheInvalidationStrategy.CLEAR_CURRENT, '搜索数据') // 只清空当前搜索条件的缓存
    // clearCache(CacheInvalidationStrategy.CLEAR_PAGINATION, '新增数据') // 清空分页相关缓存
    // clearCache(CacheInvalidationStrategy.KEEP_ALL, '保持缓存')      // 不清理任何缓存
    /** 清理已过期的缓存条目，释放内存空间 */
    clearExpiredCache,

    // 请求控制
    /** 取消当前请求 */
    cancelRequest,

    // 列配置 (如果提供了 columnsFactory)
    ...(columnConfig && {
      /** 表格列配置 */
      columns,
      /** 列显示控制 */
      columnChecks,
      /** 新增列 */
      addColumn: columnConfig.addColumn,
      /** 删除列 */
      removeColumn: columnConfig.removeColumn,
      /** 切换列显示状态 */
      toggleColumn: columnConfig.toggleColumn,
      /** 更新列配置 */
      updateColumn: columnConfig.updateColumn,
      /** 批量更新列配置 */
      batchUpdateColumns: columnConfig.batchUpdateColumns,
      /** 重新排序列 */
      reorderColumns: columnConfig.reorderColumns,
      /** 获取指定列配置 */
      getColumnConfig: columnConfig.getColumnConfig,
      /** 获取所有列配置 */
      getAllColumns: columnConfig.getAllColumns,
      /** 重置所有列配置到默认状态 */
      resetColumns: columnConfig.resetColumns,
      /** 以完整列数组一次性重设列配置（持久化恢复用） */
      setColumns: columnConfig.setColumns
    })
  }
}

// 重新导出类型和枚举，方便使用
export { CacheInvalidationStrategy } from '../../utils/table/tableCache'
export type { ApiResponse, CacheItem } from '../../utils/table/tableCache'
export type { BaseRequestParams, TableError } from '../../utils/table/tableUtils'
