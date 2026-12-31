export interface PkcePair {
  verifier: string
  challenge: string
  method: 'S256'
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function isValidPkceVerifier(verifier: unknown): verifier is string {
  return typeof verifier === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(verifier)
}

export function generatePkceCodeVerifier(byteLength = 32): string {
  if (!Number.isInteger(byteLength) || byteLength < 32 || byteLength > 96) {
    throw new RangeError('PKCE requires 32 to 96 random bytes')
  }
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)))
}

export async function derivePkceCodeChallengeS256(verifier: string): Promise<string> {
  if (!isValidPkceVerifier(verifier)) throw new TypeError('Invalid PKCE verifier')
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return toBase64Url(new Uint8Array(hash))
}

export async function generatePkcePair(byteLength?: number): Promise<PkcePair> {
  const verifier = generatePkceCodeVerifier(byteLength)
  const challenge = await derivePkceCodeChallengeS256(verifier)
  return { verifier, challenge, method: 'S256' }
}
