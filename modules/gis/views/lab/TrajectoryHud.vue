<template>
  <section class="gis-hud gis-playbar trajectory-hud" :aria-label="$t('c5GisDeep.player.title')">
    <div class="transport">
      <ElButton
        data-gate-action="toggle"
        size="small"
        type="primary"
        :disabled="!telemetry"
        @click="playing ? player.pause() : player.play()"
      >
        {{ playing ? $t('pages.gis.labPause') : $t('pages.gis.labPlay') }}
      </ElButton>
      <ElButton data-gate-action="toggle" size="small" :disabled="!telemetry" @click="player.reset">
        {{ $t('common.reset') }}
      </ElButton>
      <ElSelect v-model="speed" class="rate" size="small" :aria-label="$t('c5GisDeep.player.rate')">
        <ElOption v-for="rate in playbackRates" :key="rate" :value="rate" :label="rate + 'x'" />
      </ElSelect>
      <ElSwitch v-model="followCamera" size="small" :active-text="$t('c5GisDeep.player.follow')" />
    </div>
    <ElSlider
      v-model="progress"
      :step="0.1"
      :disabled="!telemetry"
      :aria-label="$t('c5GisDeep.player.timeline')"
      :format-tooltip="formatSeek"
      tooltip-class="gis-slider-tooltip"
    />
    <dl v-if="telemetry" class="readings">
      <div>
        <dt>{{ $t('c5GisDeep.player.speed') }}</dt>
        <dd>{{ (telemetry.speedMps * 3.6).toFixed(1) }} km/h</dd>
      </div>
      <div>
        <dt>{{ $t('c5GisDeep.player.distance') }}</dt>
        <dd
          >{{ (telemetry.meters / 1000).toFixed(3) }} / {{ (totalMeters / 1000).toFixed(3) }} km</dd
        >
      </div>
      <div>
        <dt>{{ $t('c5GisDeep.player.time') }}</dt>
        <dd
          >{{ formatDuration(telemetry.elapsed) }} /
          {{ formatDuration(Math.ceil(telemetry.remaining)) }}</dd
        >
      </div>
      <div>
        <dt>{{ $t('c5GisDeep.player.heading') }}</dt>
        <dd>{{ telemetry.heading.toFixed(1) }}°</dd>
      </div>
      <div>
        <dt>{{ $t('c5GisDeep.player.position') }}</dt>
        <dd>{{ formatCoordinates(telemetry.coordinates) }}</dd>
      </div>
    </dl>
    <span v-else role="status">{{ $t('c5GisDeep.player.noTrack') }}</span>
  </section>
</template>

<script setup lang="ts">
  import { playbackRates, type useTrajectoryPlayer } from './composables/useTrajectoryPlayer'
  import { formatCoordinates, formatDuration } from './trajectoryMath'

  const { player } = defineProps<{ player: ReturnType<typeof useTrajectoryPlayer> }>()
  const { playing, speed, followCamera, progress, totalMeters, telemetry } = player
  const formatSeek = (percent: number) => {
    const data = telemetry.value
    return data ? formatDuration(((data.elapsed + data.remaining) * percent) / 100) : '—'
  }
</script>

<style scoped>
  .trajectory-hud {
    flex-direction: column;
    gap: 2px;
    align-items: stretch;
    max-height: 52%;
    padding: 12px 16px;
    overflow: auto;
  }

  .transport,
  .readings {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
    margin: 0;
  }

  .transport .el-button {
    margin: 0;
  }

  .rate {
    width: 80px;
  }

  .readings {
    justify-content: space-between;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
  }

  @media (width <= 768px) {
    .trajectory-hud {
      padding: 8px 12px;
    }

    .transport {
      gap: 4px 8px;
    }

    .readings {
      gap: 4px 8px;
    }
  }
</style>
