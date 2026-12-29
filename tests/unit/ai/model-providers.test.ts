import { describe, expect, it } from 'vitest'
import {
  AI_MODEL_PROVIDERS,
  defaultProviderForLocale,
  isKeylessProvider,
  providerLabel,
  resolveProviderBaseUrl
} from '../../../modules/ai/views/model/modelProviders'

const BACKEND_PROVIDERS = [
  'openai',
  'deepseek',
  'anthropic',
  'siliconflow',
  'volcengine',
  'ollama',
  'vllm',
  'qianfan',
  'zhipu',
  'qwen',
  'moonshot',
  'hunyuan',
  'minimax',
  'spark',
  'custom'
]

describe('AI 模型服务商预设与切换逻辑（与后端 AiModelBizService 15 家对齐）', () => {
  it('15 家提供商编码与后端 PROVIDERS 完全一致', () => {
    expect(AI_MODEL_PROVIDERS.map((p) => p.value).sort()).toEqual([...BACKEND_PROVIDERS].sort())
  })

  it('全部官方 OpenAI 兼容默认地址与后端 DEFAULT_BASE_URLS 100% 一致', () => {
    expect(resolveProviderBaseUrl('deepseek')).toBe('https://api.deepseek.com/v1')
    expect(resolveProviderBaseUrl('qwen')).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1')
    expect(resolveProviderBaseUrl('zhipu')).toBe('https://open.bigmodel.cn/api/paas/v4')
    expect(resolveProviderBaseUrl('moonshot')).toBe('https://api.moonshot.cn/v1')
    expect(resolveProviderBaseUrl('volcengine')).toBe('https://ark.cn-beijing.volces.com/api/v3')
    expect(resolveProviderBaseUrl('siliconflow')).toBe('https://api.siliconflow.cn/v1')
    expect(resolveProviderBaseUrl('qianfan')).toBe('https://qianfan.baidubce.com/v2')
    expect(resolveProviderBaseUrl('hunyuan')).toBe('https://api.hunyuan.cloud.tencent.com/v1')
    expect(resolveProviderBaseUrl('minimax')).toBe('https://api.minimaxi.com/v1')
    expect(resolveProviderBaseUrl('spark')).toBe('https://spark-api-open.xf-yun.com/v1')
    expect(resolveProviderBaseUrl('ollama')).toBe('http://localhost:11434/v1')
    expect(resolveProviderBaseUrl('vllm')).toBe('http://localhost:8000/v1')
    expect(resolveProviderBaseUrl('openai')).toBe('https://api.openai.com/v1')
    expect(resolveProviderBaseUrl('anthropic')).toBe('https://api.anthropic.com/v1')
  })

  it('切换到 Custom（空 url）返回空字符串而非 undefined，避免残留上一个服务商地址', () => {
    expect(resolveProviderBaseUrl('custom')).toBe('')
    expect(resolveProviderBaseUrl('non-existent')).toBeUndefined()
  })

  it('本地免密钥服务商与后端 KEYLESS_PROVIDERS（ollama/vllm）一致', () => {
    expect(isKeylessProvider('ollama')).toBe(true)
    expect(isKeylessProvider('vllm')).toBe(true)
    expect(isKeylessProvider('deepseek')).toBe(false)
    expect(isKeylessProvider(undefined)).toBe(false)
  })

  it('中文环境默认首选 DeepSeek、英文首选 OpenAI，且英文标签不含中文字符', () => {
    expect(defaultProviderForLocale('zh').value).toBe('deepseek')
    expect(defaultProviderForLocale('zh-CN').value).toBe('deepseek')
    expect(defaultProviderForLocale('en').value).toBe('openai')
    const cjk = /[\u4e00-\u9fff]/
    for (const p of AI_MODEL_PROVIDERS) {
      expect(providerLabel(p, 'zh')).toBeTruthy()
      expect(providerLabel(p, 'en')).toBeTruthy()
      expect(cjk.test(providerLabel(p, 'en'))).toBe(false)
    }
  })
})
