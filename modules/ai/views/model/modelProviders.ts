export interface AiModelProviderPreset {
  label: { zh: string; en: string }
  value: string
  url: string
  /** 本地免密钥推理服务（与后端 AiModelBizService.KEYLESS_PROVIDERS 对齐） */
  keyless?: boolean
}

/**
 * 常用大模型服务商预设（与后端 AiModelBizService.PROVIDERS / DEFAULT_BASE_URLS 15 家完全对齐）。
 * custom / 无固定域名的服务商 url 为空串，切换时应清空旧 baseUrl 避免残留。
 */
export const AI_MODEL_PROVIDERS: readonly AiModelProviderPreset[] = [
  {
    label: { zh: 'DeepSeek', en: 'DeepSeek' },
    value: 'deepseek',
    url: 'https://api.deepseek.com/v1'
  },
  {
    label: { zh: '通义千问 (Qwen)', en: 'Qwen (DashScope)' },
    value: 'qwen',
    url: 'https://dashscope.aliyuncs.com/compatible-mode/v1'
  },
  {
    label: { zh: '智谱 (GLM)', en: 'Zhipu (GLM)' },
    value: 'zhipu',
    url: 'https://open.bigmodel.cn/api/paas/v4'
  },
  {
    label: { zh: '月之暗面 (Kimi)', en: 'Moonshot (Kimi)' },
    value: 'moonshot',
    url: 'https://api.moonshot.cn/v1'
  },
  {
    label: { zh: '火山方舟 (豆包)', en: 'Volcengine (Ark)' },
    value: 'volcengine',
    url: 'https://ark.cn-beijing.volces.com/api/v3'
  },
  {
    label: { zh: '硅基流动 (SiliconFlow)', en: 'SiliconFlow' },
    value: 'siliconflow',
    url: 'https://api.siliconflow.cn/v1'
  },
  {
    label: { zh: '百度千帆 (Qianfan)', en: 'Baidu Qianfan' },
    value: 'qianfan',
    url: 'https://qianfan.baidubce.com/v2'
  },
  {
    label: { zh: '腾讯混元 (Hunyuan)', en: 'Tencent Hunyuan' },
    value: 'hunyuan',
    url: 'https://api.hunyuan.cloud.tencent.com/v1'
  },
  {
    label: { zh: 'MiniMax', en: 'MiniMax' },
    value: 'minimax',
    url: 'https://api.minimaxi.com/v1'
  },
  {
    label: { zh: '讯飞星火 (Spark)', en: 'iFlytek Spark' },
    value: 'spark',
    url: 'https://spark-api-open.xf-yun.com/v1'
  },
  {
    label: { zh: 'Ollama（本地免密钥）', en: 'Ollama (Local, Keyless)' },
    value: 'ollama',
    url: 'http://localhost:11434/v1',
    keyless: true
  },
  {
    label: { zh: 'vLLM（本地免密钥）', en: 'vLLM (Local, Keyless)' },
    value: 'vllm',
    url: 'http://localhost:8000/v1',
    keyless: true
  },
  {
    label: { zh: 'OpenAI', en: 'OpenAI' },
    value: 'openai',
    url: 'https://api.openai.com/v1'
  },
  {
    label: { zh: 'Anthropic', en: 'Anthropic' },
    value: 'anthropic',
    url: 'https://api.anthropic.com/v1'
  },
  {
    label: { zh: '自定义 (Custom)', en: 'Custom' },
    value: 'custom',
    url: ''
  }
]

/** 返回与当前界面语言对应的服务商显示名 */
export function providerLabel(preset: AiModelProviderPreset, locale: string): string {
  return locale.toLowerCase().startsWith('zh') ? preset.label.zh : preset.label.en
}

/** 是否本地免密钥服务商（ollama / vllm） */
export function isKeylessProvider(providerValue?: string): boolean {
  if (!providerValue) return false
  return Boolean(AI_MODEL_PROVIDERS.find((x) => x.value === providerValue)?.keyless)
}

/** 中文界面新建模型默认首选国产直连服务商，英文界面保持 OpenAI */
export function defaultProviderForLocale(locale: string): AiModelProviderPreset {
  const target = locale.toLowerCase().startsWith('zh') ? 'deepseek' : 'openai'
  return AI_MODEL_PROVIDERS.find((p) => p.value === target) ?? AI_MODEL_PROVIDERS[0]
}

/** 根据所选服务商返回应写入表单的 Base URL（空 url 显式返回 ''，避免残留上一个服务商地址） */
export function resolveProviderBaseUrl(providerValue: string): string | undefined {
  const hit = AI_MODEL_PROVIDERS.find((x) => x.value === providerValue)
  return hit ? hit.url : undefined
}
