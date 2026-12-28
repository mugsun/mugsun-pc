import App from './App.vue'
import { createApp } from 'vue'
import { initStore } from './store'
import { initRouter } from './router'
import language, { getDefaultLanguage, initLocale } from './locales'
import { bindElementLocale, loadElementLocale } from './locales/element'
import '@styles/core/tailwind.css'
import '@styles/index.scss'
import '@utils/sys/console.ts'
import '@utils/ui/iconify-loader'
import { setupGlobDirectives } from './directives'
import { setupErrorHandle } from './utils/sys/error-handle'
import {
  installTrackApi,
  setupTrack,
  trackSetupOptionsFromEnv,
  type TrackSetupOptions
} from './plugins/track'
import { enableAi, enableTrack } from '@/modules/flags'

const trackPluginMods = import.meta.glob<{
  setupTrack: (app: ReturnType<typeof createApp>, options?: TrackSetupOptions) => void
  trackIdentify: (...args: unknown[]) => void
  trackReset: () => void
}>('../modules/track/plugin.ts')

const aiPluginMods = import.meta.glob<{ setupAi: (app: ReturnType<typeof createApp>) => void }>(
  '../modules/ai/plugin.ts'
)

async function bootstrap() {
  const app = createApp(App)
  initStore(app)
  initRouter(app)
  setupGlobDirectives(app)
  setupErrorHandle(app)

  const isDemoMode = import.meta.env.VITE_DEMO_MODE === 'true'
  if (enableTrack && !isDemoMode) {
    const loaders = Object.values(trackPluginMods)
    if (loaders[0]) {
      const track = await loaders[0]()
      installTrackApi({
        setupTrack: track.setupTrack,
        trackIdentify: track.trackIdentify,
        trackReset: track.trackReset
      })
      setupTrack(app, trackSetupOptionsFromEnv(import.meta.env))
    }
  }

  // 首屏挂载前并行加载目标语言包与 Element Plus locale，避免闪烁或未翻译 key
  const initialLang = getDefaultLanguage()
  await Promise.all([initLocale(initialLang), loadElementLocale(initialLang)])

  // Element Plus 自带文案（MessageBox 等组件树外的也算）跟随界面语言
  bindElementLocale(app)

  if (enableAi) {
    const loaders = Object.values(aiPluginMods)
    if (loaders[0]) {
      const { setupAi } = await loaders[0]()
      setupAi(app)
    }
  }

  app.use(language)
  app.mount('#app')
}

void bootstrap()
