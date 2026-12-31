export type InputEncoding = 'utf8' | 'hex' | 'base64'
export type KeyEncoding = InputEncoding | 'pem'
export type CryptoAlgorithm = 'SM2' | 'SM4' | 'AES' | 'RSA'
export type CipherMode = 'ECB' | 'CBC' | 'CTR' | 'CFB' | 'OFB' | 'GCM'

export interface CryptoInputs {
  algorithm: CryptoAlgorithm
  mode?: CipherMode
  key: string
  iv?: string
  payload: string
  inputFormat?: InputEncoding
  keyFormat?: KeyEncoding
  ivFormat?: InputEncoding
}

// 标准 Base64，要求成组、末尾填充位置正确且未使用的低位为零。
function base64Size(value: string): number | undefined {
  if (value.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
  if (padding === 2 && !/[AQgw]==$/.test(value)) return
  if (padding === 1 && !/[AEIMQUYcgkosw048]=$/.test(value)) return
  return (value.length / 4) * 3 - padding
}

function pemSize(value: string): number | undefined {
  const match =
    /^-----BEGIN ((?:RSA )?(?:PUBLIC|PRIVATE) KEY)-----([A-Za-z0-9+/=\s]+)-----END \1-----$/.exec(
      value.trim()
    )
  return match ? base64Size(match[2].replace(/\s/g, '')) : undefined
}

/** 自动判断只用于提示。ASCII 文本可能同时满足多种编码，显式选择始终优先。 */
export function detectInputEncoding(value: string): KeyEncoding {
  if (/^-----BEGIN [A-Z0-9 ]+-----/.test(value.trimStart())) return 'pem'
  if (value && value.length % 2 === 0 && /^[\da-f]+$/i.test(value)) return 'hex'
  if (value && base64Size(value) != null) return 'base64'
  return 'utf8'
}

export function measurePayloadBytes(value: string, encoding: KeyEncoding) {
  let bytes: number | undefined
  if (encoding === 'utf8') bytes = new TextEncoder().encode(value).byteLength
  else if (encoding === 'hex') {
    if (value.length % 2 === 0 && /^[\da-f]*$/i.test(value)) bytes = value.length / 2
  } else if (encoding === 'base64') bytes = base64Size(value)
  else bytes = pemSize(value)
  return { encoding, chars: Array.from(value).length, valid: bytes != null, bytes: bytes ?? 0 }
}

export type CryptoIssue =
  | 'payloadRequired'
  | 'payloadFormat'
  | 'keyRequired'
  | 'keyEncoding'
  | 'sm4Length'
  | 'aesLength'
  | 'sm2Length'
  | 'sm2Unusual'
  | 'rsaLength'
  | 'ivFormat'
  | 'ivLength'
  | 'gcmLength'
  | 'ivIgnored'

export function validateCryptoInputs(input: CryptoInputs) {
  const { algorithm, mode = 'ECB', key, iv = '', payload } = input
  const symmetric = algorithm === 'SM4' || algorithm === 'AES'
  const keyFormat = input.keyFormat ?? detectInputEncoding(key)
  const keyInfo = measurePayloadBytes(key, keyFormat)
  const ivInfo = measurePayloadBytes(
    iv,
    input.ivFormat ?? (keyFormat === 'pem' ? 'base64' : keyFormat)
  )
  const payloadInfo = measurePayloadBytes(payload, input.inputFormat ?? 'utf8')
  const errors: CryptoIssue[] = []
  const warnings: CryptoIssue[] = []

  if (!payload) errors.push('payloadRequired')
  else if (!payloadInfo.valid) errors.push('payloadFormat')

  const supported = symmetric
    ? keyFormat !== 'pem'
    : algorithm === 'SM2'
      ? keyFormat === 'hex' || keyFormat === 'base64'
      : keyFormat === 'pem' || keyFormat === 'base64'
  if (!key) errors.push('keyRequired')
  else if (!supported || !keyInfo.valid) errors.push('keyEncoding')
  else {
    const size = keyInfo.bytes
    if (algorithm === 'SM4' && size !== 16) errors.push('sm4Length')
    if (algorithm === 'AES' && ![16, 24, 32].includes(size)) errors.push('aesLength')
    if (algorithm === 'SM2') {
      if (size < 32 || size > 65) errors.push('sm2Length')
      else if (![32, 33, 64, 65].includes(size)) warnings.push('sm2Unusual')
    }
    if (algorithm === 'RSA' && (size < 128 || size > 16384)) errors.push('rsaLength')
  }

  if (symmetric && mode !== 'ECB') {
    if (!ivInfo.valid) errors.push('ivFormat')
    else if (mode === 'GCM' && ivInfo.bytes !== 12) errors.push('gcmLength')
    else if (mode !== 'GCM' && ivInfo.bytes !== 16) errors.push('ivLength')
  } else if (iv) warnings.push('ivIgnored')

  return { valid: !errors.length, errors, warnings, payload: payloadInfo, key: keyInfo, iv: ivInfo }
}
