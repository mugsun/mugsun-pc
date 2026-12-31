import type { AiId } from '../../api'

export interface ChannelForm extends Record<string, unknown> {
  id?: AiId
  name?: string
  channelType?: string
  status?: number
  webhookUrl?: string
  savedWebhook?: string
  appId?: string
}

export interface ChannelRow extends ChannelForm {
  id: AiId
  name: string
  channelType: string
}

export function normalizeChannel(
  row: ChannelForm & {
    id: AiId
    alias?: string
    channelCode?: string
    paramsSample?: string
    templateCode?: string
  }
): ChannelRow {
  return {
    ...row,
    name: row.alias || row.name || '',
    channelType: row.channelCode || row.channelType || '',
    webhookUrl: row.paramsSample || row.webhookUrl || '',
    appId: row.templateCode || row.appId || ''
  }
}

/**
 * 列表行 → 编辑表单。列表给的 Webhook 地址是打码后的（地址里带着群机器人的 key），
 * 放进输入框再存回去会把地址存坏：输入框留空表示不修改，打码后的地址只留着给提示用。
 */
export function toChannelForm(row?: ChannelForm): ChannelForm {
  if (!row) return { channelType: 'webhook', status: 1 }
  return { ...row, webhookUrl: '', savedWebhook: row.webhookUrl || '' }
}
