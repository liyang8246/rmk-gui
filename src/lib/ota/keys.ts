import type { Publisher } from './package'
import { equal } from './package'

const encoder = new TextEncoder()
const MAGIC = encoder.encode('RMKKEY01')

// RFC 8410 PKCS#8 wrapper for the existing 32-byte release seed.
async function importSeed(seed: Uint8Array) {
  const pkcs8 = new Uint8Array(48)
  pkcs8.set([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32])
  pkcs8.set(seed, 16)
  try {
    const signer = await crypto.subtle.importKey('pkcs8', pkcs8, 'Ed25519', true, ['sign'])
    const { x } = await crypto.subtle.exportKey('jwk', signer)
    if (!x) throw new Error('Could not recover the release public key.')
    return { key: Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), signer }
  }
  finally {
    pkcs8.fill(0)
    seed.fill(0)
  }
}

async function wrappingKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

export async function createBackup(passphrase: string, seed?: Uint8Array) {
  if (passphrase.length < 12) throw new Error('Use a passphrase of at least 12 characters.')
  if (seed && seed.length !== 32) throw new Error('Expected a 32-byte release seed.')
  const { key, signer } = seed ? await importSeed(seed) : await generate()
  const header = crypto.getRandomValues(new Uint8Array(68))
  header.set(MAGIC)
  header.set(key, 8)
  const aes = await wrappingKey(passphrase, header.subarray(40, 56))
  const params = { name: 'AES-GCM', iv: header.subarray(56), additionalData: header }
  const wrapped = await crypto.subtle.wrapKey('pkcs8', signer, aes, params)
  const backup = new Uint8Array(header.length + wrapped.byteLength)
  backup.set(header)
  backup.set(new Uint8Array(wrapped), header.length)
  return backup
}

async function generate() {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  return { key: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)), signer: pair.privateKey }
}

export async function openBackup(backup: Uint8Array, passphrase: string): Promise<Publisher> {
  if (!equal(backup.subarray(0, 8), MAGIC) || backup.length <= 68 || backup.length > 1024)
    throw new Error('Choose an encrypted .rmkkey backup.')
  const header = backup.slice(0, 68)
  const aes = await wrappingKey(passphrase, header.subarray(40, 56))
  try {
    const params = { name: 'AES-GCM', iv: header.subarray(56), additionalData: header }
    const signer = await crypto.subtle.unwrapKey('pkcs8', backup.slice(68), aes, params, 'Ed25519', false, ['sign'])
    return { signer, key: header.slice(8, 40) }
  }
  catch {
    throw new Error('Check the passphrase and key backup.')
  }
}
