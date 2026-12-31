<template>
  <div class="track-stack-restore rr-block" data-track-mask>
    <ElButton
      v-if="state !== 'done' || missed"
      data-gate-action="query"
      size="small"
      :loading="state === 'loading'"
      @click.stop="restore"
    >
      <ArtSvgIcon
        v-if="state === 'none' || state === 'done'"
        icon="ri:refresh-line"
        class="btn-icon"
      />
      {{
        state === 'idle'
          ? t('pages.track.error.restoreStack')
          : state === 'loading'
            ? t('pages.track.error.restoring')
            : t('common.session.retry')
      }}
    </ElButton>
    <div class="track-restore-tip" role="status">
      <div v-if="state === 'done' || state === 'none'">
        {{ t('c6TrackRum.stack.stats', { matched, missed, ms: elapsed }) }}
      </div>
      <span v-if="hint">{{ hint }}</span>
    </div>
    <pre
      v-if="state === 'done'"
      class="art-code-pre art-code-pre--error track-error-pre track-restore-pre rr-block"
      data-track-mask
    ><div
      v-for="(l, i) in lines"
      :key="i"
    >{{ l.pre }}<span v-if="l.mapped" class="track-restore-hl">{{ l.loc }}</span><template v-else>{{ l.loc }}</template>{{ l.post }}</div></pre>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue'
  import { ElButton } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { fetchTrackSourcemapPage, fetchTrackSourcemapRaw, type TrackId } from '@/api/track'
  import { useI18n } from 'vue-i18n'

  interface Props {
    appKey: string
    release: string
    stack: string
  }

  const props = defineProps<Props>()

  const { t } = useI18n()

  type RestoreState = 'idle' | 'loading' | 'done' | 'none'
  function isSourcemapError(
    raw: Awaited<ReturnType<typeof fetchTrackSourcemapRaw>>
  ): raw is { success: false; msg: string } {
    return Boolean(
      raw &&
      typeof raw === 'object' &&
      raw.success === false &&
      typeof raw.msg === 'string' &&
      raw.msg
    )
  }

  interface RestoreLine {
    /** 帧前缀（at fn ( / fn@ 等原样保留）；非帧行整行放 pre */
    pre: string
    /** 位置段（压缩 url:line:col 或还原后 source:line:col） */
    loc: string
    /** 帧后缀（右括号等） */
    post: string
    /** 是否还原命中（命中高亮 loc） */
    mapped: boolean
  }

  const state = ref<RestoreState>('idle')
  const hint = ref('')
  const lines = ref<RestoreLine[]>([])

  /** 堆栈帧行：at fn (url:line:col) / at url:line:col / fn@url:line:col（Chrome/Firefox 风格） */
  const FRAME_RE = /^(.*?)(https?:\/\/\S+?|file:\/\/\S+?|webpack:\/\/\S+?):(\d+):(\d+)(\)?\s*)$/

  const basenameOf = (url: string): string => url.split(/[?#]/)[0].split('/').pop() ?? ''

  const matched = computed(() => lines.value.filter((line) => line.mapped).length)
  const frames = computed(() =>
    props.stack.split(/\r?\n/).map((text) => ({
      text,
      match: text.match(FRAME_RE)
    }))
  )
  const missed = computed(() => frames.value.filter((frame) => frame.match).length - matched.value)
  const elapsed = ref(0)
  let generation = 0
  function reset() {
    generation++
    state.value = 'idle'
    hint.value = ''
    lines.value = []
  }
  watch(() => [props.appKey, props.release, props.stack], reset)
  onBeforeUnmount(reset)

  async function restore() {
    if (state.value === 'loading') return
    const started = performance.now()
    const current = ++generation
    state.value = 'loading'
    lines.value = []
    hint.value = ''
    try {
      if (!missed.value) {
        hint.value = t('c6TrackRum.stack.noFrames')
        return
      }
      const resp = await fetchTrackSourcemapPage({
        appKey: props.appKey,
        appRelease: props.release,
        pageNum: 1,
        pageSize: 100
      })
      if (current !== generation) return
      const records = resp?.records ?? []
      if (!records.length) {
        hint.value = t('pages.track.error.noSourcemap')
        return
      }
      const { SourceMapConsumer } = await import('source-map-js')
      const consumers = new Map<TrackId, InstanceType<typeof SourceMapConsumer>>()
      const failed = new Set<TrackId>()
      const out: RestoreLine[] = []
      try {
        for (const { text, match } of frames.value) {
          if (current !== generation) return
          if (!match) {
            out.push({ pre: text, loc: '', post: '', mapped: false })
            continue
          }
          const [, pre, url, line, column, post] = match
          const original = { pre, loc: `${url}:${line}:${column}`, post, mapped: false }
          out.push(original)
          const base = basenameOf(url)
          const row = records.find((r) => r.filename === `${base}.map` || r.filename === base)
          if (!row || failed.has(row.id) || Number(line) < 1) continue
          try {
            let consumer = consumers.get(row.id)
            if (!consumer) {
              const raw = await fetchTrackSourcemapRaw({ id: row.id })
              if (current !== generation) return
              if (isSourcemapError(raw)) {
                hint.value = raw.msg
                failed.add(row.id)
                continue
              }
              consumer = new SourceMapConsumer(raw)
              consumers.set(row.id, consumer)
            }
            // Browsers count columns from one, SourceMap counts from zero.
            const pos = consumer.originalPositionFor({
              line: Number(line),
              column: Math.max(0, Number(column) - 1)
            })
            if (pos?.source != null && pos.line != null) {
              original.loc = `${pos.source}:${pos.line}:${pos.column ?? 0}`
              original.mapped = true
            }
          } catch {
            // A broken map must not discard mappings from other files.
            failed.add(row.id)
          }
        }
      } finally {
        consumers.forEach((c) => {
          if ('destroy' in c && typeof c.destroy === 'function') c.destroy()
        })
      }
      if (current !== generation) return
      lines.value = out
      if (failed.size) {
        hint.value = [hint.value, t('c6TrackRum.stack.failed')].filter(Boolean).join(' ')
      } else if (missed.value) {
        hint.value = [
          matched.value ? '' : t('pages.track.error.noFrameMatch'),
          t('c6TrackRum.stack.check')
        ].join(' ')
      }
    } catch {
      if (current === generation) hint.value = t('c6TrackRum.stack.failed')
    } finally {
      if (current === generation) {
        elapsed.value = Math.round(performance.now() - started)
        state.value = matched.value ? 'done' : 'none'
      }
    }
  }
</script>
<style lang="scss" scoped>
  .track-stack-restore {
    flex: 1;
    min-width: 0;

    .track-restore-tip {
      margin: 4px 0;
      font-size: 13px;
      color: var(--el-text-color-regular);
      overflow-wrap: anywhere;
    }

    .track-restore-pre {
      max-height: 240px;
      margin-top: 4px;

      .track-restore-hl {
        font-weight: 600;
        color: var(--art-primary-text, var(--el-color-primary));
      }
    }
  }
</style>
