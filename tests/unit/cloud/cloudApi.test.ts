import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn()
}))

vi.mock('@/utils/http', () => ({
  default: requestMock
}))

import {
  fetchCloudInstanceLoggers,
  fetchCloudLanes,
  fetchCloudObservabilityLinks,
  fetchCloudOutboxSummary,
  fetchCloudOverview,
  fetchCloudRoutes,
  fetchCloudSecurity,
  fetchCloudServiceInstances,
  fetchCloudServices,
  replayCloudOutboxEvents,
  updateCloudInstanceLogger
} from '@/api/cloud'

describe('modules/cloud/api.ts 路径与参数编码', () => {
  beforeEach(() => {
    requestMock.get.mockReset().mockResolvedValue({})
    requestMock.post.mockReset().mockResolvedValue({})
  })

  it('全部 9 个接口走 /api/system/cloud/* 且路径段经过 encodeURIComponent 编码', async () => {
    await fetchCloudOverview()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/overview',
      showErrorMessage: false
    })

    await fetchCloudServices()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/services',
      showErrorMessage: false
    })

    await fetchCloudServiceInstances('mugsun/system service')
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/services/mugsun%2Fsystem%20service/instances',
      showErrorMessage: false
    })

    await fetchCloudInstanceLoggers('mugsun-system', '10.0.0.1:8101/a', '  com.mugsun.cloud  ')
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/instances/mugsun-system/10.0.0.1%3A8101%2Fa/loggers',
      params: { prefix: 'com.mugsun.cloud' },
      showErrorMessage: false
    })

    await fetchCloudInstanceLoggers('mugsun-system', 'inst-1', '   ')
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/instances/mugsun-system/inst-1/loggers',
      params: undefined,
      showErrorMessage: false
    })

    await updateCloudInstanceLogger('mugsun-system', '10.0.0.1:8101', {
      loggerName: 'com.mugsun.cloud.system',
      configuredLevel: 'DEBUG'
    })
    expect(requestMock.post).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/instances/mugsun-system/10.0.0.1%3A8101/loggers',
      data: {
        loggerName: 'com.mugsun.cloud.system',
        configuredLevel: 'DEBUG'
      },
      showErrorMessage: false
    })

    await updateCloudInstanceLogger('mugsun-system', 'inst-2', {
      loggerName: 'ROOT',
      configuredLevel: null
    })
    expect(requestMock.post).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/instances/mugsun-system/inst-2/loggers',
      data: { loggerName: 'ROOT', configuredLevel: null },
      showErrorMessage: false
    })

    await fetchCloudSecurity()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/security',
      showErrorMessage: false
    })

    await fetchCloudLanes()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/lanes',
      showErrorMessage: false
    })

    await fetchCloudRoutes()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/routes',
      showErrorMessage: false
    })

    await fetchCloudObservabilityLinks()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/observability/links',
      showErrorMessage: false
    })

    await fetchCloudOutboxSummary()
    expect(requestMock.get).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/outbox/summary',
      showErrorMessage: false
    })

    await replayCloudOutboxEvents()
    expect(requestMock.post).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/outbox/replay',
      data: { ids: [] },
      showErrorMessage: false
    })

    await replayCloudOutboxEvents(['evt-1', 'evt-2'])
    expect(requestMock.post).toHaveBeenLastCalledWith({
      url: '/api/system/cloud/outbox/replay',
      data: { ids: ['evt-1', 'evt-2'] },
      showErrorMessage: false
    })
  })
})
