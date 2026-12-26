#!/usr/bin/env node
/**
 * API 探针：登录链路 + 性能测量 + 安全探针（功能测试矩阵补测工具）。
 *
 * 用法：
 *   node scripts/api-probe.mjs login [username] [password]   # 打印 token
 *   node scripts/api-probe.mjs perf                          # 关键列表端点 RT 测量（p50/p95/max）
 *   node scripts/api-probe.mjs gis-perf                      # GIS 基线：底图瓦片 QPS、MVT、四类空间查询 postgis vs java
 *   node scripts/api-probe.mjs sec                           # 8 个无安全验证记录域 + 全局探针
 *   node scripts/api-probe.mjs track-feed [batches] [size]   # collect 灌注（默认 100 批×100 事件，p50/p95/max + 落库核对）
 *
 * 环境：PROBE_BASE（默认 http://localhost:8080，直连后端，不经 vite 代理）
 *       PROBE_TRACK_APP_KEY（默认 T2 种子 ak_000000000000000000000001）
 * 登录链路：确认后端已关闭验证码 → SM2 公钥加密（开启时）→ 登录换 token。
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import smCrypto from 'sm-crypto'

const BASE = process.env.PROBE_BASE || 'http://localhost:8080'
const TENANT = '000000'
/** 埋点默认应用种子 app_key（与后端 track 库 T2 迁移种子一致） */
const TRACK_APP_KEY = process.env.PROBE_TRACK_APP_KEY || 'ak_000000000000000000000001'
/** 落库计数核对用的 track 库 psql 容器坐标 */
const PG_CONTAINER = process.env.PROBE_PG_CONTAINER || 'mugsun-pg'
const PG_DB_TRACK = process.env.PROBE_PG_TRACK_DB || 'mugsun_track'

// ---------- 基础 ----------

async function api(method, path, { token, body, headers = {} } = {}) {
  const h = { ...headers }
  if (token) h.Authorization = token
  let payload
  if (body !== undefined) {
    h['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const resp = await fetch(BASE + path, { method, headers: h, body: payload })
  const text = await resp.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    /* 非 JSON（如 actuator 裸指标） */
  }
  return {
    http: resp.status,
    code: json?.code ?? null,
    msg: json?.msg ?? '',
    data: json?.data,
    raw: text
  }
}

async function login(username = 'admin', password = '123456') {
  // 数字验证码已移除；探针不解行为验证码，要求后端关闭验证码（mugsun.captcha.enabled=false 或平台租户开关）
  const cfg = await api('GET', `/auth/captcha/config?scene=login&clientId=web&tenantId=${TENANT}`)
  if (cfg.data?.enabled !== false) {
    throw new Error(
      `探针要求后端关闭验证码：/auth/captcha/config HTTP ${cfg.http} 返回 ${cfg.raw.slice(0, 200)}`
    )
  }
  const key = await api('GET', '/auth/sm2-public-key')
  let finalPassword = password
  if (key.data?.gmEnabled) {
    finalPassword = smCrypto.sm2.doEncrypt(password, key.data.publicKey, 1) // C1C3C2，无 04 前缀
  }
  const resp = await api('POST', '/auth/login', {
    body: {
      tenantId: TENANT,
      username,
      password: finalPassword,
      clientId: 'web'
    }
  })
  const token = resp.data?.token
  if (!token) throw new Error(`登录失败(${username}): code=${resp.code} msg=${resp.msg}`)
  return token
}

// ---------- 性能测量 ----------

const PERF_TARGETS = [
  ['oper-log', '/system/oper-log/page?pageNum=1&pageSize=20'],
  ['oper-log-deep', '/system/oper-log/page?pageNum={DEEP}&pageSize=20'],
  ['login-log', '/system/login-log/page?pageNum=1&pageSize=20'],
  ['login-log-deep', '/system/login-log/page?pageNum={DEEP}&pageSize=20'],
  ['api-log', '/system/api-log/page?pageNum=1&pageSize=20'],
  ['api-log-deep', '/system/api-log/page?pageNum={DEEP}&pageSize=20'],
  ['user', '/system/user/page?pageNum=1&pageSize=20'],
  ['attach', '/system/file/page?pageNum=1&pageSize=20'],
  ['message-my', '/system/message/my/page?pageNum=1&pageSize=20'],
  ['dict-tree', '/system/dict/tree'],
  ['dict-biz-tree', '/system/dict-biz/tree'],
  ['data-audit', '/system/data-audit/page?pageNum=1&pageSize=20'],
  ['error-log', '/system/error-log/page?pageNum=1&pageSize=20'],
  ['form-page', '/system/form/page?pageNum=1&pageSize=20'],
  ['cache-groups', '/system/cache/groups'],
  ['mail-template', '/system/mail-template/page?pageNum=1&pageSize=20'],
  ['msg-template', '/system/message-template/page?pageNum=1&pageSize=20'],
  ['sms', '/system/sms/page?pageNum=1&pageSize=20'],
  ['region-lazy', '/system/region/lazy-tree?parentCode=00'],
  // §3.6 盲区补测：notice / oss / tenant / job / report / flow / 开放平台
  ['notice', '/system/notice/page?pageNum=1&pageSize=20'],
  ['oss', '/system/oss/page?pageNum=1&pageSize=20'],
  ['tenant', '/system/tenant/list'],
  ['job-processors', '/system/job/processors'],
  ['report', '/system/report/list'],
  ['flow-todo', '/system/flow/my-todo'],
  ['flow-definitions', '/system/flow/definitions'],
  ['api-key', '/system/api-key/page?pageNum=1&pageSize=20'],
  ['oauth-client', '/system/oauth-client/page?pageNum=1&pageSize=20'],
  ['oauth-log', '/system/oauth-log/page?pageNum=1&pageSize=20'],
  // track 埋点分析端点（种子应用见 track 库 T2 迁移）
  ['track-overview', `/system/track/overview?appKey=${TRACK_APP_KEY}&days=7`],
  ['track-trend', `/system/track/trend?appKey=${TRACK_APP_KEY}&days=7&dimType=overview`],
  ['track-pages', `/system/track/pages?appKey=${TRACK_APP_KEY}&days=7&limit=10`],
  ['track-vitals', `/system/track/vitals?appKey=${TRACK_APP_KEY}&days=7`],
  [
    'track-errors-page',
    `/system/track/errors/page?appKey=${TRACK_APP_KEY}&days=7&pageNum=1&pageSize=20`
  ]
]

function percentile(sorted, p) {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return Math.round(sorted[idx])
}

async function runPerf(token, deepPage) {
  const requests = Number(process.env.PROBE_REQUESTS || 100)
  const concurrency = Number(process.env.PROBE_CONCURRENCY || 10)
  console.log(`# perf base=${BASE} requests=${requests} concurrency=${concurrency}`)
  for (const [name, rawPath] of PERF_TARGETS) {
    const path = rawPath.replace('{DEEP}', String(deepPage))
    // 预热 2 次（JIT/连接池）
    for (let i = 0; i < 2; i++) await api('GET', path, { token })
    const rts = []
    let err = 0
    let cursor = 0
    async function worker() {
      while (cursor < requests) {
        cursor++
        const t0 = performance.now()
        const r = await api('GET', path, { token })
        rts.push(performance.now() - t0)
        if (r.code !== 200) err++
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker))
    rts.sort((a, b) => a - b)
    console.log(
      `[PERF] ${name} n=${requests} c=${concurrency} p50=${percentile(rts, 50)}ms p95=${percentile(rts, 95)}ms max=${Math.round(rts[rts.length - 1])}ms err=${err}`
    )
  }
}

// ---------- 安全探针 ----------

/** 8 个无安全验证记录域的端点（读 + 写），writes 供 401/403 探针 */
const SEC_TARGETS = [
  {
    name: 'dict-biz',
    read: '/system/dict-biz/tree',
    writes: [
      ['POST', '/system/dict-biz/submit', { code: 'SEC_PROBE', dictValue: 'SEC-PROBE-若见请删除' }],
      ['POST', '/system/dict-biz/remove', [0]]
    ],
    inject: "/system/dict-biz/tree?dictValue='%20OR%20'1'%3D'1"
  },
  {
    name: 'message-template',
    read: '/system/message-template/page?pageNum=1&pageSize=20',
    writes: [
      [
        'POST',
        '/system/message-template/submit',
        { code: 'SEC_PROBE', name: 'SEC-PROBE-若见请删除', content: 'x' }
      ],
      ['POST', '/system/message-template/remove', [0]]
    ],
    inject: "/system/message-template/page?pageNum=1&pageSize=20&name='%20OR%20'1'%3D'1"
  },
  {
    name: 'mail-template',
    read: '/system/mail-template/page?pageNum=1&pageSize=20',
    writes: [
      [
        'POST',
        '/system/mail-template/submit',
        { code: 'SEC_PROBE', name: 'SEC-PROBE-若见请删除', subject: 'x', content: 'x' }
      ],
      ['POST', '/system/mail-template/remove', [0]]
    ],
    inject: "/system/mail-template/page?pageNum=1&pageSize=20&name='%20OR%20'1'%3D'1"
  },
  {
    name: 'sms',
    read: '/system/sms/page?pageNum=1&pageSize=20',
    writes: [
      ['POST', '/system/sms/submit', { name: 'SEC-PROBE-若见请删除', platform: 'SEC_PROBE' }],
      ['POST', '/system/sms/remove', [0]],
      ['POST', '/system/sms/enable/0', undefined]
    ],
    inject: "/system/sms/page?pageNum=1&pageSize=20&name='%20OR%20'1'%3D'1"
  },
  {
    name: 'region',
    read: '/system/region/lazy-tree?parentCode=00',
    writes: [
      [
        'POST',
        '/system/region/submit',
        { code: 'SEC_PROBE', name: 'SEC-PROBE-若见请删除', parentCode: '00' }
      ],
      ['POST', '/system/region/remove/0', undefined]
    ],
    inject: "/system/region/lazy-tree?parentCode=00'%20OR%20'1'%3D'1"
  },
  {
    name: 'cache',
    read: '/system/cache/groups',
    writes: [['POST', '/system/cache/remove', ['SEC_PROBE_NO_SUCH_KEY']]],
    inject: "/system/cache/keys?group='%20OR%20'1'%3D'1"
  },
  {
    name: 'form',
    read: '/system/form/page?pageNum=1&pageSize=20',
    writes: [
      ['POST', '/system/form/submit', { formKey: 'SEC_PROBE', formName: 'SEC-PROBE-若见请删除' }],
      ['POST', '/system/form/remove', [0]]
    ],
    inject: "/system/form/page?pageNum=1&pageSize=20&formName='%20OR%20'1'%3D'1"
  },
  {
    name: 'error-log',
    read: '/system/error-log/page?pageNum=1&pageSize=20',
    writes: [
      ['POST', '/system/error-log/handle', { id: 0, status: 1, note: 'SEC-PROBE' }],
      ['DELETE', '/system/error-log/remove?id=0', undefined]
    ],
    inject: "/system/error-log/page?pageNum=1&pageSize=20&title='%20OR%20'1'%3D'1"
  }
]

function verdict(ok, detail) {
  return `${ok ? 'PASS' : 'FAIL'} ${detail}`
}

async function runSec(adminToken, frontToken, jsonOutPath = '') {
  console.log(
    '# sec probes：无 token 401 / 低权写 403 / 伪造租户头 / Redis白名单 / Actuator / BOLA / SSRF / 导出头'
  )
  let fails = 0
  const checks = []
  const report = (name, check, ok, detail) => {
    if (!ok) fails++
    checks.push({ domain: name, check, ok: Boolean(ok), detail })
    console.log(`[SEC] ${name} ${check} ${verdict(ok, detail)}`)
  }

  for (const t of SEC_TARGETS) {
    // 1) 无 token：读/写均须 401
    const noauthRead = await api('GET', t.read)
    report(t.name, 'noauth-read', noauthRead.code === 401, `code=${noauthRead.code}`)
    const [wm, wp, wb] = t.writes[0]
    const noauthWrite = await api(wm, wp, { body: wb })
    report(t.name, 'noauth-write', noauthWrite.code === 401, `code=${noauthWrite.code}`)
    // 2) 低权账号（fronttest）写端点：须 403（200=越权嫌疑，400=落在校验需复核）
    for (const [m, p, b] of t.writes) {
      const r = await api(m, p, { token: frontToken, body: b })
      report(
        t.name,
        `noperm ${m} ${p}`,
        r.code === 403,
        `code=${r.code}${r.code === 200 ? ' ← 低权可写，复核！' : ''}`
      )
    }
    // 3) 伪造租户头（admin token + X-Tenant-Id:999999）：须 403 或数据体不含伪造租户 999999
    const forged = await api('GET', t.read, {
      token: adminToken,
      headers: { 'X-Tenant-Id': '999999' }
    })
    const forgedText = JSON.stringify(forged.data ?? '')
    const leakedForgedTenant = forged.code === 200 && forgedText.includes('"tenantId":"999999"')
    report(
      t.name,
      'tenant-forge',
      (forged.code === 403 || forged.code === 200) && !leakedForgedTenant,
      `code=${forged.code} leaked999999=${leakedForgedTenant}`
    )
    // 4) 注入串：包络级校验——不得 5xx
    const inj = await api('GET', t.inject, { token: adminToken })
    report(
      t.name,
      'inject',
      inj.code !== 500 && inj.http < 500,
      `code=${inj.code} http=${inj.http}`
    )
  }

  // 全局：伪造 token / actuator 鉴权与存活就绪探针
  const fakeToken = await api('GET', '/system/user/page?pageNum=1&pageSize=1', {
    token: 'sec-probe-fake-token'
  })
  report('global', 'fake-token', fakeToken.code === 401, `code=${fakeToken.code}`)
  const actuator = await api('GET', '/actuator/env')
  report(
    'global',
    'actuator-env-noauth',
    actuator.http === 401 ||
      actuator.http === 403 ||
      actuator.http === 404 ||
      actuator.code === 401,
    `http=${actuator.http}`
  )
  const promNoauth = await api('GET', '/actuator/prometheus')
  report(
    'global',
    'actuator-prometheus-noauth',
    promNoauth.http === 401 || promNoauth.http === 403 || promNoauth.code === 401,
    `http=${promNoauth.http}`
  )
  const liveness = await api('GET', '/actuator/health/liveness')
  const readiness = await api('GET', '/actuator/health/readiness')
  report(
    'sre',
    'health-liveness-readiness',
    liveness.http === 200 && readiness.http === 200,
    `liveness=${liveness.http} readiness=${readiness.http}`
  )

  // Redis 缓存管理白名单：凭据/刷新令牌/2FA/WS 票据前缀必须全部拒绝
  for (const [label, p] of [
    ['cache-deny-auth-group', '/system/cache/keys?group=mugsun:auth'],
    ['cache-deny-refresh-val', '/system/cache/value?key=mugsun:auth:refresh:sec-probe'],
    ['cache-deny-2fa-val', '/system/cache/value?key=mugsun:2fa:1001'],
    ['cache-deny-ws-ticket', '/system/cache/value?key=mugsun:ws:ticket:sec-probe'],
    ['cache-deny-track-token', '/system/cache/value?key=mugsun:track:visual-token:sec-probe']
  ]) {
    const r = await api('GET', p, { token: adminToken })
    report(
      'redis-allowlist',
      label,
      r.http < 500 && r.http !== 404 && r.code !== 200 && r.code !== 401,
      `code=${r.code} http=${r.http} msg=${r.msg}`
    )
  }

  // BOLA / 低权越权导出与缓存管理探测
  const lowExport = await api('GET', '/system/user/export', { token: frontToken })
  report(
    'bola',
    'noperm-user-export',
    lowExport.code === 403 || lowExport.http === 403,
    `code=${lowExport.code} http=${lowExport.http}`
  )
  const lowCache = await api('GET', '/system/cache/groups', { token: frontToken })
  report(
    'bola',
    'noperm-cache-groups',
    lowCache.code === 403 || lowCache.http === 403,
    `code=${lowCache.code} http=${lowCache.http}`
  )

  // 管理员用户导出流式产物校验：HTTP 200 + RFC5987 文件名头 + xlsx PK 魔数
  const exportRes = await fetch(`${BASE}/system/user/export`, {
    headers: { Authorization: adminToken, 'X-Tenant-Id': TENANT }
  })
  const exportCd = exportRes.headers.get('content-disposition') || ''
  const exportBuf = new Uint8Array(await exportRes.arrayBuffer())
  const isZipMagic = exportBuf.length > 64 && exportBuf[0] === 0x50 && exportBuf[1] === 0x4b
  report(
    'export',
    'user-export-rfc5987-xlsx',
    exportRes.status === 200 && exportCd.includes("filename*=UTF-8''") && isZipMagic,
    `http=${exportRes.status} bytes=${exportBuf.length} cd=${exportCd}`
  )

  // AI 出站 SSRF 探针：真实存在的渠道保存端点必须经 UrlSafetyGate 拦截内网/云元数据地址
  const ssrfRes = await api('POST', '/system/ai/channel/submit', {
    token: adminToken,
    body: {
      alias: 'sec-ssrf-probe',
      channelCode: 'webhook',
      paramsSample: 'http://169.254.169.254/latest/meta-data/'
    }
  })
  const ssrfRejectedByGate =
    ssrfRes.http !== 404 &&
    ssrfRes.code !== 200 &&
    ssrfRes.http < 500 &&
    /内网|回环|不允许|私有|保留|地址|元数据|SSRF|blocked|private/i.test(ssrfRes.msg || '')
  report(
    'ssrf',
    'ai-channel-metadata-blocked',
    ssrfRejectedByGate,
    `code=${ssrfRes.code} http=${ssrfRes.http} msg=${ssrfRes.msg}`
  )

  // track 分析端点：无 token 401；伪造租户头不串数
  const trackRead = `/system/track/overview?appKey=${TRACK_APP_KEY}&days=1`
  const trackNoauth = await api('GET', trackRead)
  report('track', 'noauth-read', trackNoauth.code === 401, `code=${trackNoauth.code}`)
  const trackForged = await api('GET', trackRead, {
    token: adminToken,
    headers: { 'X-Tenant-Id': '999999' }
  })
  report(
    'track',
    'tenant-forge',
    trackForged.code === 403 || trackForged.code === 200,
    `code=${trackForged.code}`
  )

  const summary = {
    generated_at: new Date().toISOString(),
    base_url: BASE,
    total: checks.length,
    passed: checks.length - fails,
    failed: fails,
    checks
  }
  const outTarget = jsonOutPath || process.env.PROBE_JSON_OUT || ''
  if (outTarget) {
    fs.mkdirSync(path.dirname(path.resolve(outTarget)), { recursive: true })
    fs.writeFileSync(outTarget, JSON.stringify(summary, null, 2))
  }
  console.log(`# sec done, total=${summary.total} passed=${summary.passed} fails=${fails}`)
  if (fails > 0) {
    process.exitCode = 1
  }
}

// ---------- collect 灌注（埋点摄入链路压测） ----------

/** 构造一批上报体：$pageview × batchSize（event_id 逐条随机，props 标记 /feed/probe 供落库核对） */
function collectPayload(batchSize, batchNo) {
  const now = Date.now()
  const events = []
  for (let i = 0; i < batchSize; i++) {
    events.push({
      event_id: crypto.randomUUID(),
      event: '$pageview',
      ts: now,
      distinct_id: `feed-distinct-${batchNo % 20}`,
      user_id: null,
      session_id: `feed-session-${batchNo % 20}`,
      props: { url_path: '/feed/probe', page_title: '灌注探针' }
    })
  }
  return {
    app_key: TRACK_APP_KEY,
    schema_version: '1.0',
    sdk: { platform: 'web', version: 'api-probe' },
    sent_at: now,
    events
  }
}

/** track_event 落库计数（灌注窗口内 /feed/probe 行数；-1 表示 psql 不可用） */
function feedLandedCount(startMs) {
  try {
    const out = execSync(
      `docker exec ${PG_CONTAINER} psql -U mugsun -d ${PG_DB_TRACK} -t -c "SELECT count(*) FROM track_event WHERE url_path = '/feed/probe' AND received_at >= to_timestamp(${startMs} / 1000.0)"`,
      { encoding: 'utf-8' }
    ).trim()
    return Number(out) || 0
  } catch {
    return -1
  }
}

// ---------- GIS 性能基线 ----------

/**
 * 打一组同构请求并统计分位。返回 { p50, p95, max, err, qps }。
 * 预热 3 次吃掉 JIT 与连接池冷启动，否则 p95 会被首个请求单独拉高。
 */
async function measure(label, fire, { requests, concurrency }) {
  for (let i = 0; i < 3; i++) await fire()
  const rts = []
  let err = 0
  let cursor = 0
  const t0 = performance.now()
  async function worker() {
    while (cursor < requests) {
      cursor++
      const s = performance.now()
      const ok = await fire()
      rts.push(performance.now() - s)
      if (!ok) err++
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  const wall = (performance.now() - t0) / 1000
  rts.sort((a, b) => a - b)
  const stat = {
    p50: percentile(rts, 50),
    p95: percentile(rts, 95),
    max: Math.round(rts[rts.length - 1]),
    err,
    qps: Math.round(requests / wall)
  }
  console.log(
    `[GIS] ${label} n=${requests} c=${concurrency} p50=${stat.p50}ms p95=${stat.p95}ms max=${stat.max}ms qps=${stat.qps} err=${err}`
  )
  return stat
}

/** 经纬度 → 指定层级的瓦片行列号（Web 墨卡托标准切片方案） */
function lonLatToTile(lon, lat, z) {
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n)
  return { x, y }
}

/**
 * GIS 性能基线：底图瓦片代理 QPS、万级要素图层的四类空间查询与矢量瓦片 p95，
 * 且每类查询都跑 PostGIS 与 Java 回落两条路径做同口径对比（`engine=java` 强制回落）。
 *
 * 挑图层的规则是「要素最多的那个」——基线要打在最坏情况上，拿单要素图层测毫无意义。
 */
async function runGisPerf(token) {
  const requests = Number(process.env.PROBE_REQUESTS || 200)
  const concurrency = Number(process.env.PROBE_CONCURRENCY || 10)
  const center = { lon: 116.3975, lat: 39.9087 }

  const status = await api('GET', '/system/gis/spatial/status', { token })
  console.log(
    `# gis base=${BASE} requests=${requests} concurrency=${concurrency} postgis=${status.data?.postgis} mvt=${status.data?.mvt}`
  )

  const layers = await api('GET', '/system/gis/layer/list', { token })
  const vectors = (layers.data || []).filter((l) => l.kind === 'vector' || l.kind === 'heatmap')
  const target = vectors.sort((a, b) => (b.featureCount || 0) - (a.featureCount || 0))[0]
  if (!target) {
    console.error('没有矢量图层可压测；先入库一个万级要素图层')
    process.exit(1)
  }
  const id = target.id
  console.log(`# 目标图层 id=${id} name=${target.name} featureCount=${target.featureCount}`)

  // 1) 底图瓦片代理：走上游供应商，QPS 受外网 RTT 与供应商限速支配，与本机无关
  for (const [provider, layer] of [
    ['tianditu', 'vec'],
    ['amap', 'vec']
  ]) {
    const t = lonLatToTile(center.lon, center.lat, 10)
    const path = `/system/gis/tile/${provider}/${layer}/10/${t.x}/${t.y}`
    await measure(
      `底图瓦片代理 ${provider}`,
      async () => {
        const r = await fetch(BASE + path, { headers: { Authorization: token } })
        await r.arrayBuffer()
        return r.status === 200
      },
      { requests: Math.min(requests, 100), concurrency: Math.min(concurrency, 8) }
    )
  }

  // 2) 整层 GeoJSON：前端在不走瓦片时的回落路径，万级要素时响应体最大
  await measure(
    '整层 GeoJSON detail',
    async () => {
      const r = await api('GET', `/system/gis/layer/detail/${id}`, { token })
      return r.code === 200
    },
    { requests: Math.min(requests, 50), concurrency: Math.min(concurrency, 5) }
  )

  // 3) 矢量瓦片：库内 ST_AsMVT 裁图，z 越小落进瓦片的要素越多
  if (status.data?.mvt) {
    for (const z of [8, 10, 13]) {
      const t = lonLatToTile(center.lon, center.lat, z)
      const path = `/system/gis/spatial/mvt/${id}/${z}/${t.x}/${t.y}`
      await measure(
        `矢量瓦片 MVT z=${z}`,
        async () => {
          const r = await fetch(BASE + path, { headers: { Authorization: token } })
          const buf = await r.arrayBuffer()
          return r.status === 200 && buf.byteLength >= 0
        },
        { requests, concurrency }
      )
    }
  } else {
    console.log('[GIS] 矢量瓦片 MVT — 跳过（当前库无 PostGIS）')
  }

  // 4) 四类空间查询 × 两条引擎路径
  const queries = [
    [
      'bbox 视野查询',
      (engine) =>
        `/system/gis/spatial/bbox?layerId=${id}&minLon=116.2&minLat=39.8&maxLon=116.6&maxLat=40.0&limit=1000${engine}`
    ],
    [
      'radius 半径查询 5km',
      (engine) =>
        `/system/gis/spatial/radius?layerId=${id}&lon=${center.lon}&lat=${center.lat}&meters=5000&limit=1000${engine}`
    ],
    [
      'nearest 最近邻 top20',
      (engine) =>
        `/system/gis/spatial/nearest?layerId=${id}&lon=${center.lon}&lat=${center.lat}&limit=20${engine}`
    ]
  ]
  for (const [name, build] of queries) {
    for (const engine of status.data?.postgis ? ['', '&engine=java'] : ['&engine=java']) {
      const tag = engine ? 'java' : 'postgis'
      await measure(
        `${name} [${tag}]`,
        async () => {
          const r = await api('GET', build(engine), { token })
          return r.code === 200
        },
        { requests, concurrency }
      )
    }
  }

  // intersects 走 POST，几何取覆盖压测图层的一个方框
  const geometry = {
    type: 'Polygon',
    coordinates: [
      [
        [116.3, 39.85],
        [116.5, 39.85],
        [116.5, 39.95],
        [116.3, 39.95],
        [116.3, 39.85]
      ]
    ]
  }
  for (const engine of status.data?.postgis ? [undefined, 'java'] : ['java']) {
    await measure(
      `intersects 相交查询 [${engine || 'postgis'}]`,
      async () => {
        const r = await api('POST', '/system/gis/spatial/intersects', {
          token,
          body: { layerId: String(id), geometry, limit: 1000, engine }
        })
        return r.code === 200
      },
      { requests, concurrency }
    )
  }

  // 5) 空间分析算子：整层要素在 Java 侧算（JTS），要素数越多越吃 CPU，
  //    并发压这里主要看的是「会不会把工作线程拖垮」，样本量取小一档
  for (const [op, extra] of [
    ['buffer', { distance: 500 }],
    ['centroid', {}],
    ['bbox', {}],
    ['convexHull', {}],
    ['simplify', {}]
  ]) {
    await measure(
      `空间分析 ${op}（${target.featureCount} 要素）`,
      async () => {
        const r = await api('POST', '/system/gis/geo/analyze', {
          token,
          body: { op, layerId: String(id), ...extra }
        })
        return r.code === 200
      },
      { requests: Math.min(requests, 30), concurrency: Math.min(concurrency, 5) }
    )
  }
}

/**
 * 灌注：batches 批 × batchSize 事件 POST /track/collect（匿名端点，无需 token；
 * 注意服务端 IP+appKey 分钟窗限流 600，batches 勿超窗）。
 * 统计批级 RT p50/p95/max 与 200 率；灌后轮询落库计数并打印人工核对 SQL。
 */
async function runTrackFeed(batches, batchSize) {
  const concurrency = Number(process.env.PROBE_CONCURRENCY || 5)
  console.log(
    `# track-feed base=${BASE} appKey=${TRACK_APP_KEY} batches=${batches} batchSize=${batchSize} c=${concurrency}`
  )
  const startMs = Date.now()
  const rts = []
  let ok200 = 0
  let accepted = 0
  let cursor = 0
  async function worker() {
    while (cursor < batches) {
      const no = cursor++
      const t0 = performance.now()
      const r = await api('POST', '/track/collect', { body: collectPayload(batchSize, no) })
      rts.push(performance.now() - t0)
      if (r.http === 200 && r.code === 200) ok200++
      else console.log(`[FEED] batch#${no} 异常：http=${r.http} code=${r.code} msg=${r.msg}`)
      accepted += Number(r.data?.received ?? 0)
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  rts.sort((a, b) => a - b)
  const total = batches * batchSize
  console.log(
    `[FEED] collect n=${batches}批×${batchSize}=${total} 事件 p50=${percentile(rts, 50)}ms p95=${percentile(rts, 95)}ms max=${Math.round(rts[rts.length - 1])}ms 200率=${((ok200 / batches) * 100).toFixed(1)}% 服务端接收=${accepted}`
  )
  // 落库核对：消费侧异步批量写，轮询至计数收敛（psql 不可用则跳过并给出人工核对 SQL）
  const checkSql = `SELECT count(*) FROM track_event WHERE url_path = '/feed/probe' AND received_at >= to_timestamp(${startMs} / 1000.0)`
  const deadline = Date.now() + 20_000
  let landed = feedLandedCount(startMs)
  while (landed >= 0 && landed < accepted && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1_000))
    landed = feedLandedCount(startMs)
  }
  if (landed < 0) {
    console.log(
      `[FEED] psql 不可用，人工核对：docker exec ${PG_CONTAINER} psql -U mugsun -d ${PG_DB_TRACK} -c "${checkSql}"`
    )
  } else {
    console.log(
      `[FEED] 落库核对：landed=${landed} / accepted=${accepted}${landed === accepted ? '（一致）' : '（不一致，复核消费侧）'}；人工核对 SQL：${checkSql}`
    )
  }
}

// ---------- 入口 ----------

const [, , cmd, ...args] = process.argv
const deepPage = Number(process.env.PROBE_DEEP_PAGE || 0)

if (cmd === 'login') {
  const token = await login(args[0], args[1])
  console.log(token)
} else if (cmd === 'perf') {
  const token = await login('admin', '123456')
  if (!deepPage) {
    // 自动估算深翻页页码：oper-log 总数 / pageSize 的一半处
    const r = await api('GET', '/system/oper-log/page?pageNum=1&pageSize=20', { token })
    const total = r.data?.totalRow ?? r.data?.total ?? 0
    console.log(`# oper-log total=${total}`)
    await runPerf(token, Math.max(1, Math.floor(total / 40)))
  } else {
    await runPerf(token, deepPage)
  }
} else if (cmd === 'gis-perf') {
  const token = await login('admin', '123456')
  await runGisPerf(token)
} else if (cmd === 'sec') {
  const jsonIdx = args.indexOf('--json')
  const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : ''
  const admin = await login('admin', '123456')
  let front = ''
  let tempUserId = null
  try {
    try {
      front = await login('fronttest', '123456')
    } catch {
      // 干净库无 fronttest 时，按“自产自销”原则临时创建一个零角色低权账号（走真实一次性口令流），跑完自动清理
      const uname = `gate_sec_${Date.now().toString(36)}`
      const created = await api('POST', '/system/user/submit', {
        token: admin,
        body: { username: uname, nickname: 'Gate Sec Probe', status: 1 }
      })
      if (created.code !== 200 || !created.data?.initialPassword) {
        throw new Error(`创建临时低权探针账号失败: code=${created.code} msg=${created.msg}`)
      }
      const actualPwd = created.data.initialPassword
      const page = await api('GET', `/system/user/page?pageNum=1&pageSize=5&username=${uname}`, {
        token: admin
      })
      const rec = (page.data?.records || []).find((u) => u.username === uname)
      tempUserId = rec?.id ?? null
      front = await login(uname, actualPwd)
      // 若首次登录需改密，原地完成改密使普通接口不再被强制改密门控短路
      const info = await api('GET', '/auth/info', { token: front })
      if (info.data?.needChangePassword) {
        const nextPwd = `GateSec2@${Date.now().toString(36)}!`
        const key = await api('GET', '/auth/sm2-public-key')
        const enc = (p) =>
          key.data?.gmEnabled ? smCrypto.sm2.doEncrypt(p, key.data.publicKey, 1) : p
        const chg = await api('POST', '/auth/update-password', {
          token: front,
          body: { oldPassword: enc(actualPwd), newPassword: enc(nextPwd) }
        })
        if (chg.code !== 200) {
          throw new Error(`临时低权探针改密失败: code=${chg.code} msg=${chg.msg}`)
        }
        front = await login(uname, nextPwd)
      }
    }
    await runSec(admin, front, jsonOut)
  } finally {
    if (tempUserId != null) {
      await api('POST', '/system/user/remove', { token: admin, body: [tempUserId] }).catch(() => {})
    }
  }
} else if (cmd === 'track-feed') {
  // collect 灌注：node scripts/api-probe.mjs track-feed [批数=100] [每批事件数=100]
  await runTrackFeed(
    Number(args[0] || process.env.PROBE_TRACK_BATCHES || 100),
    Number(args[1] || process.env.PROBE_TRACK_BATCH_SIZE || 100)
  )
} else {
  console.error('用法: api-probe.mjs login|perf|gis-perf|sec|track-feed [batches] [batchSize]')
  process.exit(1)
}
