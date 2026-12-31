<template>
  <div
    class="track-event rr-block"
    data-track-mask
    :class="[`track-event-${item.cls}`, { 'track-event-expandable': isApi }]"
  >
    <div
      class="event-row"
      :role="isApi ? 'button' : undefined"
      :tabindex="isApi ? 0 : undefined"
      :aria-expanded="isApi ? expanded : undefined"
      @click="isApi && emit('toggle')"
      @keydown.enter.prevent="isApi && emit('toggle')"
      @keydown.space.prevent="isApi && emit('toggle')"
    >
      <ArtSvgIcon :icon="item.icon" class="track-event-icon" />
      <span class="track-event-time">{{ fmtTrackTime(e.ts) }}</span>
      <span class="track-event-label">
        <span class="track-event-title"
          ><HighlightText :text="item.title" :keyword="keyword"
        /></span>
        <code v-if="item.code" class="track-event-code"
          ><HighlightText :text="item.code" :keyword="keyword"
        /></code>
      </span>
      <span class="track-event-summary" :title="item.summary"
        ><HighlightText :text="item.summary" :keyword="keyword"
      /></span>
      <span v-if="isApi" class="track-event-api-meta">
        <ElTag :type="statusTagType(item.props.status)" size="small" effect="plain">
          {{ item.props.status === 0 ? $t('pages.track.user.failed') : item.props.status }}
        </ElTag>
        <span>{{ fmtTrackDuration(item.props.duration_ms) }}</span>
        <span>{{ fmtTrackSize(item.props.response_size) }}</span>
      </span>
      <span v-else-if="e.durationMs && e.eventName !== '$pageleave'" class="track-event-duration">
        {{ fmtTrackDuration(e.durationMs) }}
      </span>
      <span class="track-event-page" :title="item.page"
        ><HighlightText :text="item.page" :keyword="keyword"
      /></span>
    </div>
    <!-- api_request 展开详情：请求方法/完整 URL/状态/耗时/响应大小 + 响应体查看 -->
    <div v-if="isApi && expanded" class="track-api-detail rr-block" data-track-mask @click.stop>
      <div class="track-api-grid">
        <span>{{ $t('pages.track.user.methodLine', { value: item.props.method || '-' }) }}</span>
        <span>
          {{ $t('pages.track.shared.status') }}
          <ElTag :type="statusTagType(item.props.status)" size="small" effect="plain">
            {{ item.props.status === 0 ? $t('pages.track.user.networkFailed') : item.props.status }}
          </ElTag>
        </span>
        <span>{{
          $t('pages.track.user.elapsedLine', {
            value: fmtTrackDuration(item.props.duration_ms)
          })
        }}</span>
        <span>{{
          $t('pages.track.user.responseSizeLine', {
            value: fmtTrackSize(item.props.response_size)
          })
        }}</span>
      </div>
      <div class="track-api-url rr-block" data-track-mask>{{ item.props.url || '-' }}</div>
      <div v-if="item.props.error_message" class="track-api-error">
        {{ $t('pages.track.user.networkError', { msg: item.props.error_message }) }}
      </div>

      <ResponseViewer v-if="e.hasApiBody" :event-id="e.eventId" />
      <span v-else class="track-body-hint">
        {{
          t('pages.track.user.bodyNotCollected', { hint: bodySkippedHint(item.props.body_skipped) })
        }}
      </span>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { computed } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { ElTag } from 'element-plus'
  import ArtSvgIcon from '@/components/core/base/art-svg-icon/index.vue'
  import { fmtTrackDuration, fmtTrackSize, fmtTrackTime } from '../../shared/useTrackApp'
  import { statusTagType, type EventEntry } from './timeline-helpers'
  import HighlightText from './HighlightText.vue'
  import ResponseViewer from './ResponseViewer.vue'
  const props = defineProps<{ item: EventEntry; keyword: string; expanded: boolean }>()
  const emit = defineEmits<{ toggle: [] }>()
  const { t } = useI18n()
  const e = computed(() => props.item.event)
  const isApi = computed(() => e.value.eventName === 'api_request')
  function bodySkippedHint(skipped?: string): string {
    if (skipped === 'size') return t('pages.track.user.bodySkippedSize')
    if (skipped === 'credential') return t('pages.track.user.bodySkippedCredential')
    return ''
  }
</script>
<style scoped lang="scss">
  .event-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    width: 100%;
  }

  .track-body-hint {
    font-size: 12px;
    color: var(--el-text-color-regular);
  }

  .track-event {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    padding: 8px 14px;
    font-size: 13px;
    overflow-wrap: anywhere;
    border-top: 1px solid var(--el-border-color-extra-light);

    .track-event-icon {
      width: 18px;
      font-size: 15px;
      color: var(--el-text-color-secondary);
    }

    .track-event-time {
      width: 130px;
      font-family: monospace;
      color: var(--el-text-color-secondary);
    }

    .track-event-label {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      min-width: 172px;
      max-width: 100%;
    }

    .track-event-title {
      font-weight: 600;
    }

    .track-event-code {
      padding: 1px 6px;
      font-family: var(--art-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 11px;
      line-height: 1.5;
      color: var(--el-text-color-secondary);
      background: var(--el-fill-color-light);
      border-radius: 4px;
    }

    .track-event-summary {
      flex: 1;
      min-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .track-event-api-meta {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      color: var(--el-text-color-secondary);
    }

    .track-event-duration {
      color: var(--el-text-color-secondary);
    }

    .track-event-page {
      max-width: 220px;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: 12px;
      color: var(--el-text-color-regular);
      white-space: nowrap;
    }

    &.track-event-error .track-event-title,
    &.track-event-error .track-event-icon {
      color: var(--el-color-danger);
    }

    &.track-event-api .track-event-icon {
      color: var(--el-color-primary);
    }

    &.track-event-expandable {
      cursor: pointer;

      .event-row:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: -2px;
      }

      &:hover {
        background: var(--el-fill-color-light);
      }
    }

    .track-api-detail {
      flex-basis: 100%;
      min-width: 0;
      padding: 10px 12px;
      margin-top: 4px;
      cursor: default;
      background: var(--el-fill-color-lighter);
      border-radius: 6px;

      .track-api-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 20px;
        align-items: center;
        color: var(--el-text-color-regular);
      }

      .track-api-url {
        margin-top: 6px;
        font-family: monospace;
        font-size: 12px;
        color: var(--el-text-color-secondary);
        word-break: break-all;
      }

      .track-api-error {
        margin-top: 6px;
        color: var(--el-color-danger);
      }
    }
  }
</style>
