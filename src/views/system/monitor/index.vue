<!-- 服务监控：关键指标卡片（数据源 /actuator/metrics，经 /api 代理，端点受 sys:monitor:list 鉴权）+ 在线数据库文档 -->
<template>
  <div class="monitor-page art-full-height">
    <ElCard class="art-table-card">
      <div class="art-page-toolbar monitor-toolbar">
        <div class="art-page-toolbar__left monitor-title-wrap">
          <span class="monitor-title-badge">
            <ArtSvgIcon icon="ri:dashboard-line" />
          </span>
          <span class="monitor-title">{{ $t('pages.system.monitor.title') }}</span>
        </div>
        <div class="art-page-toolbar__right">
          <ElButton
            data-gate-action="edit"
            v-perm="'sys:monitor:db-doc'"
            :loading="docLoading"
            @click="openDbDoc"
            v-ripple
            ><ArtSvgIcon icon="ri:book-2-line" class="btn-icon" />{{
              $t('pages.system.monitor.dbDoc')
            }}</ElButton
          >
          <ElButton data-gate-action="query" :loading="loading" @click="loadAll" v-ripple
            ><ArtSvgIcon icon="ri:refresh-line" class="btn-icon" />{{
              $t('pages.system.monitor.refresh')
            }}</ElButton
          >
        </div>
      </div>

      <ElAlert
        v-if="allFailed"
        type="error"
        :closable="false"
        :title="t('pages.system.monitor.loadFailed')"
      />
      <div class="monitor-grid" v-loading="loading" aria-live="polite">
        <div
          v-for="card in cards"
          :key="card.title"
          class="monitor-card"
          :style="{ '--card-accent': card.accent }"
        >
          <div class="monitor-card-head">
            <span class="monitor-card-title">{{ card.title }}</span>
            <span class="monitor-card-badge">
              <ArtSvgIcon :icon="card.icon" class="monitor-card-icon" />
            </span>
          </div>
          <div class="monitor-card-value" :data-state="card.state">{{ card.value }}</div>
          <ElProgress
            v-if="card.percent !== undefined"
            class="monitor-card-progress"
            :percentage="card.percent"
            :stroke-width="6"
            :color="card.percent > 90 ? undefined : card.accent"
            :format="card.format"
            :status="card.percent > 90 ? 'exception' : undefined"
          />
          <div class="monitor-card-sub">
            <span
              v-for="(part, idx) in splitSub(card.sub)"
              :key="idx"
              class="monitor-card-sub-part"
              >{{ part }}</span
            >
          </div>
        </div>
      </div>

      <ElDialog
        v-model="docVisible"
        :title="$t('pages.system.monitor.dbDoc')"
        width="min(820px, 94vw)"
        align-center
        destroy-on-close
        @closed="dbDoc = ''"
        :close-on-click-modal="false"
      >
        <div class="monitor-docbar">
          <ElButton data-gate-action="query" :disabled="!dbDoc" @click="copyDoc" v-ripple
            ><ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />{{
              $t('common.copy')
            }}</ElButton
          >
          <ElButton
            data-gate-action="export"
            type="primary"
            :disabled="!dbDoc"
            @click="downloadDoc"
            v-ripple
            ><ArtSvgIcon icon="ri:download-line" class="btn-icon" />{{
              $t('pages.system.monitor.downloadMd')
            }}</ElButton
          >
        </div>
        <pre class="art-code-pre monitor-doc">{{ dbDoc }}</pre>
      </ElDialog>
    </ElCard>
  </div>
</template>

<script setup lang="ts">
  import { computed, onDeactivated, onMounted, ref, shallowRef } from 'vue'
  import { useClipboard } from '@vueuse/core'
  import { ElMessage } from 'element-plus'
  import { fetchActuatorMetric, fetchDbDoc } from '@/api/system-manage'
  import { useI18n } from 'vue-i18n'

  defineOptions({ name: 'ServerMonitor' })

  const { t } = useI18n()
  const { copy } = useClipboard({ legacy: true })

  type MetricState = 'ok' | 'failed' | 'forbidden' | 'missing' | 'unavailable'
  interface MetricCard {
    state: MetricState
    title: string
    value: string
    sub: string
    icon: string
    accent: string
    percent?: number
    format?: (percentage: number) => string
  }

  /** 进度条标签与大字同口径：一位小数（默认取整标签与 0.1% 大字不一致） */
  const percentLabel = (p: number): string => `${p.toFixed(1)}%`

  /** 按 " / " 拆分子指标文案，避免窄卡下出现孤立单位（如 "0.00s"）单独换行 */
  const splitSub = (sub: string): string[] =>
    sub
      .split(/\s+\/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)

  const loading = ref(false)
  type Reading = number | Exclude<MetricState, 'ok'>
  type Result = PromiseSettledResult<unknown>
  const results = shallowRef<Result[]>([])
  const allFailed = computed(
    () => results.value.length > 0 && results.value.every((result) => result.status === 'rejected')
  )

  const docVisible = ref(false)
  const docLoading = ref(false)
  const dbDoc = ref('')

  const measure = (result: Result, statistic?: string): Reading => {
    if (result.status === 'rejected') {
      const code = result.reason?.code
      if (code === 401 || code === 403) return 'forbidden'
      if (code === 404 || code === 503) return 'unavailable'
      return 'failed'
    }
    const list = (result.value as { measurements?: unknown } | null)?.measurements
    if (!Array.isArray(list)) return 'missing'
    const hit = statistic ? list.find((item) => item?.statistic === statistic) : list[0]
    const value: unknown = hit?.value
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'missing'
    // Actuator 可能用负值表示不支持该指标或没有上限。
    return value < 0 ? 'unavailable' : value
  }

  const display = (reading: Reading, format: (value: number) => string = String) =>
    typeof reading === 'number' ? format(reading) : t(`pages.system.monitor.${reading}`)
  const state = (reading: Reading): MetricState => (typeof reading === 'number' ? 'ok' : reading)
  const mb = (n: number) => (n / 1048576).toFixed(0)

  const cards = computed<MetricCard[]>(() => {
    if (!results.value.length) return []
    const [cores, usage, memory, limit, live, runtime, http] = results.value
    const used = measure(memory)
    const max = measure(limit)
    const cpu = measure(usage)
    const threads = measure(live)
    const uptime = measure(runtime)
    const count = measure(http, 'COUNT')
    const total = measure(http, 'TOTAL_TIME')
    const peak = measure(http, 'MAX')
    return [
      {
        title: t('pages.system.monitor.jvmMemory'),
        state: state(used),
        value: display(used, (n) => `${mb(n)} MB`),
        sub:
          typeof max === 'number'
            ? t('pages.system.monitor.jvmMemoryMax', { max: mb(max) })
            : t('pages.system.monitor.limitStatus', { status: display(max) }),
        icon: 'ri:server-line',
        accent: 'var(--el-color-primary)',
        percent:
          typeof used === 'number' && typeof max === 'number' && max > 0
            ? Math.min(100, Math.round((used / max) * 100))
            : undefined
      },
      {
        title: t('pages.system.monitor.processCpu'),
        state: state(cpu),
        value: display(cpu, (n) => percentLabel(n * 100)),
        sub: t('pages.system.monitor.cpuCores', { count: display(measure(cores)) }),
        icon: 'ri:cpu-line',
        accent: 'var(--el-color-warning)',
        percent:
          typeof cpu === 'number' ? Math.min(100, Number((cpu * 100).toFixed(1))) : undefined,
        format: percentLabel
      },
      {
        title: t('pages.system.monitor.jvmThreads'),
        state: state(threads),
        value: display(threads),
        sub: t('pages.system.monitor.activeThreads'),
        icon: 'ri:dashboard-line',
        accent: 'var(--el-color-primary)'
      },
      {
        title: t('pages.system.monitor.uptime'),
        state: state(uptime),
        value: display(uptime, (n) => `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`),
        sub: t('pages.system.monitor.uptimeSub'),
        icon: 'ri:timer-line',
        accent: 'var(--el-color-success)'
      },
      {
        title: t('pages.system.monitor.httpRequests'),
        state: state(count),
        value: display(count),
        sub: t('pages.system.monitor.timing', {
          total: display(total, (n) => `${n.toFixed(1)}s`),
          max: display(peak, (n) => `${n.toFixed(2)}s`)
        }),
        icon: 'ri:speed-line',
        accent: 'var(--el-color-primary)'
      }
    ]
  })

  const loadAll = async (): Promise<void> => {
    if (loading.value) return
    loading.value = true
    try {
      results.value = await Promise.allSettled(
        [
          'system.cpu.count',
          'process.cpu.usage',
          'jvm.memory.used',
          'jvm.memory.max',
          'jvm.threads.live',
          'process.uptime',
          'http.server.requests'
        ].map((name) => fetchActuatorMetric(name))
      )
    } finally {
      loading.value = false
    }
  }

  const closeDocDialog = (): void => {
    docVisible.value = false
    dbDoc.value = ''
  }

  const openDbDoc = async (): Promise<void> => {
    docLoading.value = true
    try {
      dbDoc.value = (await fetchDbDoc()) ?? ''
      docVisible.value = true
    } catch {
      /* http 拦截器已弹错 */
    } finally {
      docLoading.value = false
    }
  }

  const copyDoc = async (): Promise<void> => {
    if (!dbDoc.value) return
    try {
      await copy(dbDoc.value)
      ElMessage.success(t('common.copied'))
    } catch {
      ElMessage.warning(t('common.copyFailed'))
    }
  }

  const downloadDoc = (): void => {
    const blob = new Blob([dbDoc.value], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${t('pages.system.monitor.dbDocFileName')}-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  onMounted(loadAll)
  onDeactivated(closeDocDialog)
</script>

<style scoped>
  /* 指标网格为自由增长内容：.art-table-card 定高 + .el-card__body 裁剪，
     网格须自备内部滚动，否则窄视口多行时底部卡片被切断不可达（范式同 track/user 时间线） */
  .art-table-card :deep(.el-card__body) {
    display: flex;
    flex-direction: column;
  }

  .monitor-toolbar {
    margin-bottom: 16px;
  }

  .monitor-title-wrap {
    gap: 10px;
  }

  .monitor-title-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    font-size: 16px;
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--el-color-primary) 20%, transparent);
    border-radius: 8px;
  }

  .monitor-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--art-gray-900);
  }

  .monitor-grid {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
    align-content: start;
    min-height: 0;
    padding: 2px 2px 8px;
    overflow-y: auto;

    @media (width <= 1280px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    @media (width <= 768px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (width <= 480px) {
      grid-template-columns: 1fr;
    }
  }

  .monitor-card-value:not([data-state='ok']) {
    font-size: 16px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .monitor-card {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    min-height: 156px;
    padding: 16px 18px;
    background: var(--default-box-color);
    border: 1px solid var(--art-card-border, var(--default-border));
    border-radius: 10px;
    box-shadow: var(--art-card-shadow);
    transition:
      transform 0.2s cubic-bezier(0.16, 1, 0.3, 1),
      border-color 0.2s ease,
      box-shadow 0.2s ease;
  }

  .monitor-card:hover {
    border-color: color-mix(in srgb, var(--card-accent) 34%, var(--art-card-border));
    box-shadow: var(--art-card-shadow-hover);
    transform: translateY(-2px);
  }

  .monitor-card-head {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }

  .monitor-card-title {
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-secondary);
  }

  .monitor-card-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    color: var(--card-accent);
    background: color-mix(in srgb, var(--card-accent) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--card-accent) 22%, transparent);
    border-radius: 9px;
    transition: transform 0.2s ease;
  }

  .monitor-card:hover .monitor-card-badge {
    transform: scale(1.06);
  }

  .monitor-card-icon {
    font-size: 18px;
  }

  .monitor-card-value {
    margin: 14px 0 10px;
    font-size: 28px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
    color: var(--art-gray-900);
    letter-spacing: -0.02em;
  }

  .monitor-card-progress {
    margin-bottom: 10px;
  }

  .monitor-card-sub {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    align-content: flex-start;
    min-height: calc(1.45em * 2 + 10px);
    padding-top: 10px;
    margin-top: auto;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .monitor-card-sub-part {
    overflow-wrap: anywhere;
  }

  .monitor-docbar {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    margin-bottom: 12px;
  }

  .monitor-docbar :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .monitor-doc {
    max-height: 60vh;
  }
</style>
