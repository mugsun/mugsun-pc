/**
 * 认证页布局与文案解析：统一读取 AppConfig.authStage 并支持 i18n key 自动识别与直出文案
 *
 * @module hooks/core/useAuthStage
 */
import { useI18n } from 'vue-i18n'
import AppConfig from '@/config'
import type { AuthLayoutMode, AuthStageConfig } from '@/types/config'

const FALLBACK_STAGE: AuthStageConfig = {
  layout: 'split',
  pattern: 'grid',
  heroStyle: 'artwork'
}

export function useAuthStage() {
  const { t, te } = useI18n()
  const stageConfig: AuthStageConfig = AppConfig.authStage ?? FALLBACK_STAGE

  const resolveStageText = (val?: string | false): string => {
    if (!val) return ''
    return te(val) ? t(val) : val
  }

  const authLayout: AuthLayoutMode = stageConfig.layout ?? 'split'
  const authCopyright = computed(() => resolveStageText(stageConfig.copyright))

  return {
    authLayout,
    authCopyright,
    stageConfig,
    resolveStageText
  }
}
