<template>
  <section class="issue-diagnostics rr-block" data-track-mask>
    <div class="summary-header">
      <h3>{{ t('c6TrackRum.issue.title') }}</h3>
      <ElButton data-gate-action="query" size="small" @click="copyReport">
        <ArtSvgIcon icon="ri:file-copy-line" class="btn-icon" />
        {{ t('c6TrackRum.issue.copy') }}
      </ElButton>
    </div>
    <dl>
      <div v-for="field in summary" :key="field.label">
        <dt>{{ field.label }}</dt>
        <dd>{{ field.value || '—' }}</dd>
      </div>
      <div>
        <dt>{{ t('pages.track.errorIssue.assignee') }}</dt>
        <dd>{{ detail.assigneeName || detail.assigneeId || '—' }}</dd>
      </div>
      <div v-if="detail.recentReleases?.length">
        <dt>{{ t('pages.track.errorIssue.recentReleases') }}</dt>
        <dd>{{ detail.recentReleases.join(', ') }}</dd>
      </div>
    </dl>
    <details v-if="detail.latestStack">
      <summary>{{ t('pages.track.error.stack') }}</summary>
      <pre class="art-code-pre art-code-pre--error rr-block" data-track-mask>{{
        detail.latestStack
      }}</pre>
    </details>
    <slot />
    <h3>{{ t('c6TrackRum.issue.environment') }}</h3>
    <ElSkeleton v-if="loading" :rows="2" animated />
    <template v-else-if="events.length">
      <p class="sample">{{ t('c6TrackRum.issue.sample', { count: events.length }) }}</p>
      <div class="distribution">
        <section v-for="group in distribution" :key="group.dimension">
          <h4>{{ t('c6TrackRum.issue.' + group.dimension) }}</h4>
          <div v-for="row in group.rows" :key="row.name" class="bucket">
            <span>{{ row.name || t('c6TrackRum.issue.unknown') }}</span>
            <span>{{ row.count }} · {{ row.percent }}%</span>
            <div class="bar" aria-hidden="true"><i :style="{ width: row.percent + '%' }" /></div>
          </div>
        </section>
      </div>
    </template>
    <p v-else class="sample">{{ t('c6TrackRum.issue.noSample') }}</p>
  </section>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElButton, ElMessage, ElSkeleton } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { copyText } from '@/utils/clipboard'
  import type { TrackErrorDetailRow } from '@/api/track'
  import { errorIssueStatusKey, type ErrorIssueDetail } from '../../../error-issue'
  import { fmtTrackTime } from '../../shared/useTrackApp'
  import { issueFingerprint, environmentDistribution, buildIssueReport } from './issue-helpers'

  const props = defineProps<{
    detail: ErrorIssueDetail
    events: readonly TrackErrorDetailRow[]
    loading: boolean
  }>()
  const { t } = useI18n()
  const distribution = computed(() => environmentDistribution(props.events))
  const summary = computed(() => {
    const d = props.detail
    const info = issueFingerprint(d)
    return [
      { label: t('pages.track.error.fingerprint'), value: info.fingerprint || '' },
      { label: t('pages.track.errorIssue.summary'), value: info.summary },
      {
        label: t('pages.track.shared.status'),
        value: t(`pages.track.errorIssue.status.${errorIssueStatusKey(d.status)}`)
      },
      { label: t('c6TrackRum.issue.release'), value: info.release },
      { label: t('pages.track.shared.page'), value: info.page },
      {
        label: t('pages.track.shared.count'),
        value: t('pages.track.errorIssue.countLine', {
          events: d.eventCount ?? '-',
          sessions: d.sessionCount ?? '-',
          users: d.userCount ?? '-'
        })
      },
      { label: t('c6TrackRum.issue.first'), value: fmtTrackTime(d.firstSeenAt ?? undefined) },
      { label: t('pages.track.shared.lastSeen'), value: fmtTrackTime(d.lastSeenAt ?? undefined) }
    ]
  })

  async function copyReport() {
    const report = buildIssueReport(t('c6TrackRum.issue.report'), summary.value)
    if (await copyText(report)) ElMessage.success(t('c6TrackRum.copied'))
    else ElMessage.error(t('c6TrackRum.copyFailed'))
  }
</script>

<style scoped lang="scss">
  .issue-diagnostics {
    color: var(--el-text-color-primary);
    overflow-wrap: anywhere;
  }

  .summary-header,
  .bucket {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  h3,
  h4 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  dl {
    margin: 12px 0;
    font-size: 13px;

    div {
      display: grid;
      grid-template-columns: minmax(80px, 22%) 1fr;
      gap: 12px;
      padding: 8px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }
  }

  dt,
  .sample {
    color: var(--el-text-color-regular);
  }

  dd {
    margin: 0;
  }

  summary {
    cursor: pointer;
  }

  pre {
    max-height: 240px;
  }

  .sample {
    margin: 4px 0 12px;
    font-size: 13px;
  }

  .distribution {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
    gap: 12px;
    margin-bottom: 16px;

    section {
      max-height: 240px;
      padding: 12px;
      overflow: auto;
      background: var(--el-fill-color-lighter);
      border-radius: 8px;
    }
  }

  .bucket {
    gap: 4px 8px;
    margin-top: 12px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .bar {
    width: 100%;
    height: 6px;
    overflow: hidden;
    background: var(--el-border-color-light);
    border-radius: 4px;

    i {
      display: block;
      height: 100%;
      background: var(--el-color-primary);
    }
  }
</style>
