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
        <ArtSvgIcon :icon="panelOpen ? 'ri:close-line' : 'ri:menu-line'" class="btn-icon" />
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
            <div class="gis-provider-title">
              <span class="gis-provider-badge" :class="{ 'is-ready': card.configured }">
                <ArtSvgIcon :icon="providerIcon(card.provider)" />
              </span>
              <strong>{{ $t(`pages.gis.provider${cap(card.provider)}`) }}</strong>
            </div>
            <ElTag :type="card.configured ? 'success' : 'info'" effect="light" size="small">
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
            <ElForm
              class="gis-provider-form"
              label-position="top"
              size="small"
              autocomplete="off"
              @click.stop
            >
              <template v-if="card.provider === 'xyz'">
                <ElFormItem :label="$t('pages.gis.xyzPreset')">
                  <ElSelect
                    v-model="xyzForm.preset"
                    class="gis-w-full"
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
                    :aria-invalid="xyzBlocked"
                    placeholder="https://{s}.example.com/{z}/{x}/{y}.png"
                  />
                </ElFormItem>
                <div
                  v-if="xyzReport.errors.length || xyzReport.warnings.length"
                  role="status"
                  class="xyz-notes"
                >
                  <p v-for="key in xyzReport.errors" :key="key" :class="{ 'is-error': xyzBlocked }">
                    {{ $t('c5GisDeep.provider.' + key, { missing: xyzReport.missing.join(', ') }) }}
                  </p>
                  <p v-for="key in xyzReport.warnings" :key="key">
                    {{ $t('c5GisDeep.provider.' + key, { subdomain: '{s}' }) }}
                  </p>
                </div>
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
                    class="gis-w-full"
                    style="width: 100%"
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
                :disabled="card.provider === 'xyz' && xyzBlocked"
                @click="save(card.provider)"
              >
                <ArtSvgIcon icon="ri:check-line" class="btn-icon" />{{ $t('pages.gis.save') }}
              </ElButton>
              <ElButton
                data-gate-action="edit"
                v-if="card.provider === 'xyz'"
                v-perm="'gis:provider:save'"
                size="small"
                :loading="testing"
                :disabled="xyzBlocked"
                @click="testXyz"
              >
                <ArtSvgIcon icon="ri:flashlight-line" class="btn-icon" />{{
                  $t('pages.gis.xyzTest')
                }}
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
  import { validateProviderUrl } from './providerUrlValidate'
  import GisTileErrorHint from '../../components/GisTileErrorHint.vue'
  import GisCoach from '../../components/GisCoach.vue'
  import {
    computed,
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
  import { useMapLifetime } from '@/gis/mapLifetime'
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
  const xyzReport = computed(() =>
    validateProviderUrl(xyzForm.url, xyzForm.subdomains, window.location.protocol)
  )
  const xyzBlocked = computed(
    () =>
      !xyzReport.value.valid &&
      !xyzPresets.value.some((item) => item.url === xyzForm.url && item.code === xyzForm.preset)
  )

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
    if (xyzBlocked.value) return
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
  const lifetime = useMapLifetime()
  let bag: LabMapBag | undefined

  const cap = (code: string): string => {
    if (code === 'tianditu') return 'Tianditu'
    if (code === 'amap') return 'Amap'
    if (code === 'baidu') return 'Baidu'
    if (code === 'xyz') return 'Xyz'
    return 'Google'
  }

  const providerIcon = (code: string): string => {
    if (code === 'tianditu') return 'ri:earth-line'
    if (code === 'amap') return 'ri:map-2-line'
    if (code === 'baidu') return 'ri:map-pin-line'
    if (code === 'xyz') return 'ri:stack-line'
    return 'ri:global-line'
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
    if (provider === 'xyz' && xyzBlocked.value) return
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

  const remove = async (card: GisProviderStatus): Promise<void> => {
    const id = card.id
    if (id == null) return
    try {
      await ElMessageBox.confirm(
        t('pages.gis.removeConfirm', { name: t('pages.gis.provider' + cap(card.provider)) }),
        t('pages.gis.removeTitle'),
        { type: 'warning', closeOnClickModal: false }
      )
      if (!lifetime.alive()) return
      await fetchRemoveGisProvider([id])
      if (lifetime.alive()) await load()
    } catch {
      // 用户取消或请求层已提示。
    }
  }

  onMounted(async () => {
    try {
      const status = await fetchGisStatus()
      if (!lifetime.alive()) return
      const provider = rememberedOrFirst(status.providers)
      selected.value = provider
      await nextTick()
      if (!lifetime.alive()) return
      if (mapHost.value) {
        const created = await lifetime.acquire(bootLabMap(mapHost.value, provider))
        if (!created || !lifetime.alive()) return
        bag = created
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
    bag = undefined
  })
</script>

<style src="../gis-shell.css"></style>
<style scoped>
  .gis-hud-panel-wide {
    width: 368px;
    overflow: auto;
  }

  .gis-map-shell--panel :deep(.ol-zoom),
  .gis-map-shell--panel :deep(.gis-hud-status) {
    left: 392px;
  }

  .xyz-notes p {
    margin: 4px 0 8px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
  }

  .xyz-notes .is-error {
    color: var(--el-color-danger);
  }

  .gis-xyz-hosts {
    margin: 0 0 8px;
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }

  .gis-panel-lead {
    padding-bottom: 8px;
    margin: 0 0 10px;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
    border-bottom: 1px solid var(--el-border-color-extra-light);
  }

  .gis-provider-card {
    padding: 10px 12px;
    margin-bottom: 8px;
    cursor: pointer;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    transition:
      border-color 0.15s ease,
      background-color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .gis-provider-card:hover {
    border-color: var(--el-color-primary-light-7);
  }

  .gis-provider-card.is-on {
    background: color-mix(in srgb, var(--el-color-primary-light-9) 65%, var(--el-bg-color));
    border-color: var(--el-color-primary-light-5);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--el-color-primary) 10%, transparent);
  }

  .gis-provider-head {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }

  .gis-provider-title {
    display: flex;
    gap: 8px;
    align-items: center;
    min-width: 0;
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  .gis-provider-badge {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    font-size: 14px;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-light);
    border-radius: 6px;
  }

  .gis-provider-badge.is-ready,
  .gis-provider-card.is-on .gis-provider-badge {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-8);
  }

  .gis-provider-form {
    padding-top: 10px;
    margin-top: 10px;
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  .gis-provider-card :deep(.el-form-item) {
    margin-bottom: 10px;
  }

  .gis-provider-card :deep(.el-form-item__label) {
    margin-bottom: 2px;
    line-height: 1.4;
  }

  .gis-provider-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    margin-top: 8px;
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  .gis-provider-actions .el-button + .el-button {
    margin-left: 0;
  }

  .gis-style-select {
    width: 108px;
  }

  .gis-help-mini {
    padding: 8px 0 0 16px;
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-secondary);
    border-top: 1px solid var(--el-border-color-extra-light);
  }

  @media (width <= 768px) {
    .gis-hud-panel-wide {
      width: auto;
    }

    .gis-map-shell--panel :deep(.ol-zoom),
    .gis-map-shell--panel :deep(.gis-hud-status) {
      left: 12px;
    }
  }
</style>
