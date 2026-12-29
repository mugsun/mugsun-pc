/**
 * 接口传输国密加解密：SM4-GCM（NIST SP 800-38D），与后端 mugsun-core ApiCryptoService 跨端互通。
 * 密文格式 = 标准 Base64（带填充）(IV_12字节 || 密文 || GCM_Tag_16字节)，无 AAD。
 */
import { sm4 } from 'sm-crypto'

const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 16
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/
const DECRYPT_ERROR = '接口密文无效'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })

function sm4EncryptBlock(block: Uint8Array, keyBytes: number[]): Uint8Array {
  const out = sm4.encrypt(Array.from(block), keyBytes, {
    padding: 'none',
    output: 'array'
  }) as unknown as number[]
  return Uint8Array.from(out)
}

function gfMul128(x: Uint8Array, y: Uint8Array): Uint8Array {
  const z = new Uint8Array(16)
  const v = new Uint8Array(y)
  for (let i = 0; i < 128; i++) {
    if ((x[i >> 3] & (0x80 >> (i & 7))) !== 0) {
      for (let j = 0; j < 16; j++) z[j] ^= v[j]
    }
    const lsb = v[15] & 1
    for (let j = 15; j > 0; j--) {
      v[j] = (v[j] >>> 1) | ((v[j - 1] & 1) << 7)
    }
    v[0] = v[0] >>> 1
    if (lsb === 1) {
      v[0] ^= 0xe1
    }
  }
  return z
}

function ghash(h: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  let y: Uint8Array = new Uint8Array(16)
  const block = new Uint8Array(16)
  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    block.fill(0)
    const slice = ciphertext.subarray(offset, Math.min(offset + 16, ciphertext.length))
    block.set(slice, 0)
    for (let j = 0; j < 16; j++) y[j] ^= block[j]
    y = gfMul128(y, h)
  }
  // 长度块：64-bit AAD bit-length (0) || 64-bit ciphertext bit-length (big-endian)
  const lenBlock = new Uint8Array(16)
  const cBits = BigInt(ciphertext.length) * 8n
  const view = new DataView(lenBlock.buffer)
  view.setBigUint64(8, cBits, false)
  for (let j = 0; j < 16; j++) y[j] ^= lenBlock[j]
  return gfMul128(y, h)
}

function inc32(counter: Uint8Array): void {
  let carry = 1
  for (let i = 15; i >= 12 && carry > 0; i--) {
    const sum = counter[i] + carry
    counter[i] = sum & 0xff
    carry = sum >>> 8
  }
}

function gctr(keyBytes: number[], icb: Uint8Array, input: Uint8Array): Uint8Array {
  const out = new Uint8Array(input.length)
  if (input.length === 0) return out
  const cb = new Uint8Array(icb)
  for (let offset = 0; offset < input.length; offset += 16) {
    const ks = sm4EncryptBlock(cb, keyBytes)
    const end = Math.min(offset + 16, input.length)
    for (let i = offset; i < end; i++) {
      out[i] = input[i] ^ ks[i - offset]
    }
    inc32(cb)
  }
  return out
}

function encodeBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i])
  }
  return btoa(bin)
}

function decodeCanonicalBase64(raw: string): Uint8Array | null {
  if (!raw || raw.length % 4 !== 0 || !B64_RE.test(raw)) return null
  try {
    const bin = atob(raw)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i)
    }
    return encodeBase64(bytes) === raw ? bytes : null
  } catch {
    return null
  }
}

function assertKey(keyBytes: number[]): void {
  if (!Array.isArray(keyBytes) || keyBytes.length !== KEY_BYTES) {
    throw new Error('SM4-GCM key must be 16 bytes')
  }
}

/** 固定 IV 加密（仅供跨端测试向量验证，业务代码请调用 encryptSm4Gcm） */
export function encryptSm4GcmWithIv(plain: string, keyBytes: number[], iv: Uint8Array): string {
  assertKey(keyBytes)
  if (iv.length !== IV_BYTES) {
    throw new Error('SM4-GCM IV must be 12 bytes')
  }
  const h = sm4EncryptBlock(new Uint8Array(16), keyBytes)
  const j0 = new Uint8Array(16)
  j0.set(iv, 0)
  j0[15] = 1
  const ctr = new Uint8Array(j0)
  inc32(ctr)

  const plainBytes = encoder.encode(plain)
  const cipherBytes = gctr(keyBytes, ctr, plainBytes)
  const s = ghash(h, cipherBytes)
  const ej0 = sm4EncryptBlock(j0, keyBytes)
  const tag = new Uint8Array(TAG_BYTES)
  for (let i = 0; i < TAG_BYTES; i++) {
    tag[i] = s[i] ^ ej0[i]
  }

  const combined = new Uint8Array(IV_BYTES + cipherBytes.length + TAG_BYTES)
  combined.set(iv, 0)
  combined.set(cipherBytes, IV_BYTES)
  combined.set(tag, IV_BYTES + cipherBytes.length)
  return encodeBase64(combined)
}

/** 随机 12 字节 IV 加密，输出 base64(IV || 密文 || Tag) */
export function encryptSm4Gcm(plain: string, keyBytes: number[]): string {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  return encryptSm4GcmWithIv(plain, keyBytes, iv)
}

/** 解密 base64(IV || 密文 || Tag) 并做恒定时间 Tag 完整性校验 */
export function decryptSm4Gcm(ciphertextB64: string, keyBytes: number[]): string {
  assertKey(keyBytes)
  const raw = decodeCanonicalBase64(ciphertextB64)
  if (!raw || raw.length < IV_BYTES + TAG_BYTES) {
    throw new Error(DECRYPT_ERROR)
  }
  const iv = raw.subarray(0, IV_BYTES)
  const cipherBytes = raw.subarray(IV_BYTES, raw.length - TAG_BYTES)
  const tag = raw.subarray(raw.length - TAG_BYTES)

  const h = sm4EncryptBlock(new Uint8Array(16), keyBytes)
  const j0 = new Uint8Array(16)
  j0.set(iv, 0)
  j0[15] = 1

  const s = ghash(h, cipherBytes)
  const ej0 = sm4EncryptBlock(j0, keyBytes)
  let diff = 0
  for (let i = 0; i < TAG_BYTES; i++) {
    diff |= tag[i] ^ (s[i] ^ ej0[i])
  }
  if (diff !== 0) {
    throw new Error(DECRYPT_ERROR)
  }

  const ctr = new Uint8Array(j0)
  inc32(ctr)
  const plainBytes = gctr(keyBytes, ctr, cipherBytes)
  try {
    return decoder.decode(plainBytes)
  } catch {
    throw new Error(DECRYPT_ERROR)
  }
}
