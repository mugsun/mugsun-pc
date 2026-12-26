<!-- 底图配置：全幅地图预览 + 左侧供应商 HUD。 -->
<template>
  <div class="gis-shell art-full-height">
    <div class="gis-map-shell gis-map-shell--panel">
      <GisTileErrorHint :host="mapHost" />
      <div ref="mapHost" class="gis-map"></div>
      <ElButton
        data-gate-ignore="shell"
        size="small"
        class="gis-mobile-toggle"
        @click="panelOpen = !panelOpen"
      >
        {{ panelOpen ? $t('pages.gis.panelToggleClose') : $t('pages.gis.panelToggleOpen') }}
      </ElButton>
      <aside
        class="gis-hud gis-hud-panel gis-hud-panel-wide"
        :class="{ 'is-mobile-collapsed': !panelOpen }"
      >
        <p class="gis-panel-lead">{{ $t('pages.gis.secretHint') }}</p>
        <div
          v-for="card in cards"
          :key="card.provider"
          class="gis-provider-card"
          :class="{ 'is-on': selected === card.provider }"
          @click="pick(card.provider)"
        >
          <div class="gis-provider-head">
            <strong>{{ $t(`pages.gis.provider${cap(card.provider)}`) }}</strong>
            <ElTag :type="card.configured ? 'success' : 'info'" size="small">
              {{
                card.provider === 'xyz' && !card.id && card.configured
                  ? $t('pages.gis.defaultReady')
                  : card.configured
                    ? $t('pages.gis.configured')
                    : $t('pages.gis.notConfigured')
              }}
            </ElTag>
          </div>
          <template v-if="selected === card.provider">
            <ElForm label-position="top" size="small" autocomplete="off" @click.stop>
              <template v-if="card.provider === 'xyz'">
                <ElFormItem :label="$t('pages.gis.xyzPreset')">
                  <ElSelect
                    v-model="xyzForm.preset"
                    :placeholder="$t('pages.gis.xyzPresetCustom')"
                    clearable
                    @change="applyXyzPreset"
                  >
                    <ElOption
                      v-for="p in xyzPresets"
                      :key="p.code"
                      :value="p.code!"
                      :label="$t(`pages.gis.xyzPreset_${p.code!.replace('-', '_')}`)"
                    />
                  </ElSelect>
                </ElFormItem>
                <ElFormItem :label="$t('pages.gis.xyzUrl')">
                  <ElInput
                    v-model="xyzForm.url"
                    placeholder="https://{s}.example.com/{z}/{x}/{y}.png"
                  />
                </ElFormItem>
                <ElFormItem :label="$t('pages.gis.xyzSubdomains')">
                  <ElInput v-model="xyzForm.subdomains" placeholder="a,b,c" />
                </ElFormItem>
                <ElFormItem :label="$t('pages.gis.xyzAttribution')">
                  <ElInput v-model="xyzForm.attribution" maxlength="200" />
                </ElFormItem>
                <ElFormItem :label="$t('pages.gis.xyzMaxZoom')">
                  <ElInputNumber
                    v-model="xyzForm.maxZoom"
                    :min="1"
                    :max="22"
                    controls-position="right"
                  />
                </ElFormItem>
                <p class="gis-xyz-hosts">
                  {{ $t('pages.gis.xyzAllowedHosts', { hosts: xyzHosts.join(', ') || '-' }) }}
                </p>
              </template>
              <ElFormItem
                :label="
                  card.provider === 'xyz'
                    ? $t('pages.gis.xyzKeyOptional')
                    : $t('pages.gis.keyLabel')
                "
              >
                <ElInput
                  v-model="draft[card.provider].apiKey"
                  show-password
                  autocomplete="new-password"
                  :placeholder="
                    card.configured && card.id
                      ? $t('pages.gis.keyKeepHint')
                      : $t('pages.gis.keyPlaceholder')
                  "
                />
              </ElFormItem>
              <ElFormItem :label="$t('pages.gis.enabled')">
                <ElSwitch
                  v-model="draft[card.provider].enabled"
                  :active-value="1"
                  :inactive-value="0"
                />
              </ElFormItem>
            </ElForm>
            <div class="gis-provider-actions" @click.stop>
              <ElButton
                data-gate-action="edit"
                v-perm="'gis:provider:save'"
                type="primary"
                size="small"
                :loading="saving === card.provider"
                @click="save(card.provider)"
              >
                {{ $t('pages.gis.save') }}
              </ElButton>
              <ElButton
                data-gate-action="edit"
                v-if="card.provider === 'xyz'"
                v-perm="'gis:provider:save'"
                size="small"
                :loading="testing"
                @click="testXyz"
              >
                {{ $t('pages.gis.xyzTest') }}
              </ElButton>
              <ElButton
                data-gate-action="delete"
                v-if="card.id"
                v-perm="'gis:provider:remove'"
                size="small"
                type="danger"
                plain
                @click="remove(card)"
                ><ArtSvgIcon icon="ri:delete-bin-line" class="btn-icon" />{{
                  $t('pages.gis.remove')
                }}</ElButton
              >
            </div>
          </template>
        </div>
        <ul class="gis-help-mini">
          <li>{{ $t('pages.gis.helpTianditu') }}</li>
          <li>{{ $t('pages.gis.helpAmap') }}</li>
          <li>{{ $t('pages.gis.helpBaidu') }}</li>
          <li>{{ $t('pages.gis.helpGoogle') }}</li>
          <li>{{ $t('pages.gis.helpXyz') }}</li>
        </ul>
      </aside>
      <div v-if="selected !== 'xyz'" class="gis-hud gis-hud-tr">
        <ElSelect v-model="baseStyle" class="gis-style-select" @change="applyPreview">
          <ElOption value="vec" :label="$t('pages.gis.styleVec')" />
          <ElOption value="img" :label="$t('pages.gis.styleImg')" />
          <ElOption value="img_label" :label="$t('pages.gis.styleImgLabel')" />
          <ElOption value="vec_label" :label="$t('pages.gis.styleVecLabel')" />
        </ElSelect>
      </div>
      <GisCoach>{{ $t('pages.gis.providerCoach') }}</GisCoach>
    </div>
  </div>
</template>

<script setup lang="ts">
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import {
    nextTick,
    onActivated,
    onBeforeUnmount,
    onDeactivated,
    onMounted,
    reactive,
    ref
  } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { onBeforeRouteLeave } from 'vue-router'
  import { ElMessage, ElMessageBox } from 'element-plus'
  import {
    fetchGisStatus,
    fetchSaveGisProvider,
    fetchRemoveGisProvider,
    fetchGisXyzConfig,
    fetchTestGisProvider,
    type GisProviderStatus,
    type GisStatus,
    type GisXyzTemplate
  } from '@/api/gis'
  import { bootLabMap, type LabMapBag } from '@/gis/labBoot'
  import { rememberedOrFirst } from '@/gis/preferProvider'
  import { applyOlBasemap } from '@/gis/olMap'
  import type { GisProviderCode, GisStyleCode } from '@/gis/types'

  defineOptions({ name: 'GisProvider' })

  const { t } = useI18n()
  const mapHost = ref<HTMLElement>()
  const panelOpen = ref(false)
  const cards = ref<GisProviderStatus[]>([])
  const selected = ref('tianditu')
  const saving = ref('')
  const baseStyle = ref<GisStyleCode>('img_label')
  const draft = reactive<Record<string, { apiKey: string; enabled: number }>>({
    tianditu: { apiKey: '', enabled: 1 },
    amap: { apiKey: '', enabled: 1 },
    baidu: { apiKey: '', enabled: 1 },
    google: { apiKey: '', enabled: 1 },
    xyz: { apiKey: '', enabled: 1 }
  })
  const xyzForm = reactive({ preset: '', url: '', subdomains: '', attribution: '', maxZoom: 19 })
  const xyzPresets = ref<GisXyzTemplate[]>([])
  const xyzHosts = ref<string[]>([])
  const testing = ref(false)

  const fillXyz = (t: GisXyzTemplate | null | undefined, preset = ''): void => {
    xyzForm.preset = preset
    xyzForm.url = t?.url ?? ''
    xyzForm.subdomains = (t?.subdomains ?? []).join(',')
    xyzForm.attribution = t?.attribution ?? ''
    // 回填并写回 maxZoom，避免保存时把已配置的自定义上限重置为默认 19
    xyzForm.maxZoom = t?.maxZoom ?? 19
  }

  const applyXyzPreset = (code: string): void => {
    const hit = xyzPresets.value.find((p) => p.code === code)
    if (hit) fillXyz(hit, code)
  }

  const xyzExtraJson = (): string =>
    JSON.stringify({
      url: xyzForm.url.trim(),
      subdomains: xyzForm.subdomains
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      attribution: xyzForm.attribution.trim(),
      maxZoom: xyzForm.maxZoom
    })

  const loadXyz = async (): Promise<void> => {
    try {
      const cfg = await fetchGisXyzConfig()
      xyzPresets.value = cfg.presets ?? []
      xyzHosts.value = cfg.allowedHosts ?? []
      const same = xyzPresets.value.find((p) => p.url === cfg.current?.url)
      fillXyz(cfg.current, same?.code ?? '')
    } catch {
      /* 无权限或模块关闭时保持空表单 */
    }
  }

  const testXyz = async (): Promise<void> => {
    testing.value = true
    try {
      const body: Record<string, unknown> = { provider: 'xyz' }
      if (xyzForm.url.trim()) body.extraJson = xyzExtraJson()
      if (draft.xyz.apiKey.trim()) body.apiKey = draft.xyz.apiKey.trim()
      const res = await fetchTestGisProvider(body)
      if (res.ok) {
        ElMessage.success(t('pages.gis.xyzTestOk', { ms: res.millis ?? 0 }))
      } else {
        ElMessage.error(res.message || t('pages.gis.xyzTestFail'))
      }
    } catch {
      /* HTTP 拦截器已提示错误 */
    } finally {
      testing.value = false
    }
  }
  let bag: LabMapBag | undefined

  const cap = (code: string): string => {
    if (code === 'tianditu') return 'Tianditu'
    if (code === 'amap') return 'Amap'
    if (code === 'baidu') return 'Baidu'
    if (code === 'xyz') return 'Xyz'
    return 'Google'
  }

  const applyPreview = (): void => {
    if (!bag) {
      return
    }
    const card = cards.value.find((row) => row.provider === selected.value)
    // 未配置密钥的供应商不切底图预览，避免立刻刷出几十条 404 瓦片报错
    if (card && !card.configured) {
      return
    }
    try {
      applyOlBasemap(bag.map, selected.value as GisProviderCode, baseStyle.value)
    } catch {
      // 未配密钥时底图可空白
    }
    bag.map.updateSize()
  }

  const pick = (provider: string): void => {
    selected.value = provider
    applyPreview()
  }

  const applyStatus = (status: GisStatus): void => {
    cards.value = status.providers ?? []
    void loadXyz()
    for (const row of cards.value) {
      draft[row.provider] = {
        apiKey: '',
        enabled: row.enabled ? 1 : 0
      }
    }
    const ready = cards.value.find((row) => row.enabled && row.configured)
    if (ready && !cards.value.find((row) => row.provider === selected.value)?.configured) {
      selected.value = ready.provider
    }
    applyPreview()
  }

  const load = async (): Promise<void> => {
    try {
      const status = await fetchGisStatus()
      applyStatus(status)
    } catch {
      /* HTTP 拦截器已提示 */
    }
  }

  const save = async (provider: string): Promise<void> => {
    saving.value = provider
    try {
      const card = cards.value.find((row) => row.provider === provider)
      const body: Record<string, unknown> = {
        provider,
        // 首次配置密钥若未手动切开关，默认启用
        enabled: !card?.configured && draft[provider].apiKey.trim() ? 1 : draft[provider].enabled
      }
      if (draft[provider].apiKey.trim()) {
        body.apiKey = draft[provider].apiKey.trim()
      }
      if (provider === 'xyz') {
        body.extraJson = xyzExtraJson()
      }
      await fetchSaveGisProvider(body)
      draft[provider].apiKey = ''
      await load()
    } catch {
      /* HTTP 拦截器已提示 */
    } finally {
      saving.value = ''
    }
  }

  const remove = (card: GisProviderStatus): void => {
    if (!card.id) return
    ElMessageBox.confirm(
      t('pages.gis.removeConfirm', { name: t(`pages.gis.provider${cap(card.provider)}`) }),
      t('pages.gis.removeTitle'),
      { type: 'warning' }
    )
      .then(async () => {
        await fetchRemoveGisProvider([card.id!])
        await load()
      })
      .catch(() => {
        /* cancel */
      })
  }

  onMounted(async () => {
    try {
      const status = await fetchGisStatus()
      const provider = rememberedOrFirst(status.providers)
      selected.value = provider
      await nextTick()
      if (mapHost.value) {
        bag = await bootLabMap(mapHost.value, provider)
      }
      applyStatus(status)
    } catch {
      /* HTTP 拦截器已提示 */
    }
  })

  onActivated(() => {
    bag?.map.updateSize()
  })

  onDeactivated(() => {
    ElMessageBox.close()
  })

  onBeforeRouteLeave(() => {
    ElMessageBox.close()
  })

  onBeforeUnmount(() => {
    ElMessageBox.close()
    bag?.destroy()
    bag = undefined
  })
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-hud-panel-wide {
    width: 368px;
    overflow: auto;
  }

  .gis-xyz-hosts {
    margin: 0 0 8px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }

  .gis-panel-lead {
    margin: 0 0 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-text-color-secondary);
  }

  .gis-provider-card {
    padding: 6px;
    margin-bottom: 4px;
    cursor: pointer;
    border: 1px solid var(--el-border-color-extra-light);
    border-radius: 8px;
  }

  .gis-provider-card.is-on {
    background: var(--el-color-primary-light-9);
    border-color: var(--el-color-primary-light-7);
  }

  .gis-provider-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .gis-provider-card :deep(.el-form-item) {
    margin-bottom: 8px;
  }

  .gis-provider-actions {
    display: flex;
    gap: 8px;
  }

  .gis-style-select {
    width: 108px;
  }

  .gis-help-mini {
    padding-left: 16px;
    margin: 2px 0 0;
    font-size: 12px;
    line-height: 1.35;
    color: var(--el-text-color-secondary);
  }
</style>
