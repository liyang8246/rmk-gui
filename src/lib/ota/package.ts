export interface Image {
  target: Uint8Array
  signed: Uint8Array
  raw: Uint8Array
  crc32: number
}

export interface Release {
  name: string
  key: Uint8Array
  roles: [Image, Image][]
}

export interface Publisher {
  key: Uint8Array
  signer: CryptoKey
}

const utf8 = new TextEncoder()
const MAGIC = utf8.encode('RMKPACK1')
const IMAGE = utf8.encode('RMKIMG01')
const TRAILER = utf8.encode('RMKOTA01')

export function equal(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

export function hex(data: Uint8Array) {
  return Array.from(data, x => x.toString(16).padStart(2, '0')).join('')
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ ((i & 1) ? 0xEDB88320 : 0)
  return i
})

export function crc32(data: Uint8Array) {
  let crc = 0xFFFFFFFF
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!
  return ~crc >>> 0
}

function join(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, p) => size + p.length, 0))
  let pos = 0
  for (const part of parts) {
    result.set(part, pos)
    pos += part.length
  }
  return result
}

function le32(value: number) {
  const data = new Uint8Array(4)
  new DataView(data.buffer).setUint32(0, value, true)
  return data
}

function find(data: Uint8Array, token: Uint8Array, from = 0) {
  for (let i = data.indexOf(token[0]!, from); i !== -1; i = data.indexOf(token[0]!, i + 1)) {
    if (token.every((value, j) => data[i + j] === value)) return i
  }
  return -1
}

// Both signing and verification derive the target from the linked application.
async function describe(raw: Uint8Array, key: Uint8Array) {
  const at = find(raw, IMAGE)
  const target = raw.subarray(at + 8, at + 28)
  if (at < 0 || raw.length % 4 || find(raw, IMAGE, at + 1) !== -1
    || target[19] !== 0 || target[18]! > 1 || target[17]! > 2) {
    throw new Error('Expected one complete RMK application with a valid image label.')
  }
  if (find(raw, key) < 0) throw new Error('The application was built for a different signing key.')
  const body = target[18] ? raw.subarray(0, -32) : raw
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(body)))
  if (target[18] && !equal(raw.subarray(-32), digest)) throw new Error('The application digest is invalid.')
  return { target, header: join(TRAILER, target, le32(raw.length), digest) }
}

async function checkSignature(data: Uint8Array, key: Uint8Array) {
  const publicKey = await crypto.subtle.importKey('raw', new Uint8Array(key), 'Ed25519', false, ['verify'])
  if (!await crypto.subtle.verify('Ed25519', publicKey, data.slice(-64), data.slice(0, -64)))
    throw new Error('The firmware signature is invalid.')
}

export async function verifyImage(signed: Uint8Array, key: Uint8Array): Promise<Image> {
  const raw = signed.subarray(0, -128)
  const { target, header } = await describe(raw, key)
  if (!equal(signed.subarray(-128, -64), header)) throw new Error('The signed image does not match its contents.')
  await checkSignature(signed.subarray(-128), key)
  return { target, signed, raw, crc32: crc32(raw) }
}

function otherSlot(target: Uint8Array) {
  const next = target.slice()
  if (next[17]! < 2) next[17] = next[17]! ^ 1
  return next
}

// The keyboard or a separate factory key must still authenticate the package key.
export async function parsePackage(data: Uint8Array): Promise<Release> {
  const end = data.length - 64
  if (end < 41 || !equal(data.subarray(0, 8), MAGIC)) throw new Error('Choose a signed .rmkpack release.')
  const key = data.slice(8, 40)
  await checkSignature(data, key)
  let offset = 41 + data[40]!
  const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data.subarray(41, offset))
  if (!name.trim() || /\p{Cc}/u.test(name) || offset >= end) throw new Error('Invalid firmware package.')
  const roles: Release['roles'] = []
  const next = async () => {
    if (end - offset < 4) throw new Error('A firmware image is missing.')
    const length = new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0, true)
    offset += 4 + length
    if (offset > end) throw new Error('Truncated firmware image.')
    const image = await verifyImage(data.subarray(offset - length, offset), key)
    if (image.target[16] !== roles.length) throw new Error('Missing or duplicate keyboard role.')
    return image
  }
  for (;;) {
    const a = await next()
    const b = a.target[17] === 2 ? a : await next()
    if (a.target[17] === 1 || !equal(otherSlot(a.target), b.target))
      throw new Error('Include matching A and B images for each fixed-slot role.')
    roles.push([a, b])
    if (offset === end) break
  }
  return { name, key, roles }
}

export function chooseImage(release: Release, index: number, target: Uint8Array, crc32: number): Image {
  const pair = release.roles[index]
  const active = pair?.find(img => equal(img.target, target))
  if (!pair || !active) throw new Error('The board, role or storage layout does not match this package.')
  if (active.crc32 === crc32) return active
  const next = active === pair[0] ? pair[1] : pair[0]
  if (next.crc32 === crc32) throw new Error('Ambiguous slot checksum.')
  return next
}

export async function signPackage(name: string, inputs: Uint8Array[], { key, signer }: Publisher) {
  const product = utf8.encode(name)
  if (product.length > 255 || !name.trim() || /\p{Cc}/u.test(name)) throw new Error('Enter the keyboard’s product name.')
  const sign = async (data: Uint8Array<ArrayBuffer>) =>
    new Uint8Array(await crypto.subtle.sign('Ed25519', signer, data))
  const members = []
  for (const raw of inputs) {
    const { target, header } = await describe(raw, key)
    members.push({ target, file: join(le32(raw.length + 128), raw, header, await sign(header)) })
  }
  members.sort((a, b) => a.target[16]! - b.target[16]! || a.target[17]! - b.target[17]!)
  const data = join(MAGIC, key, Uint8Array.of(product.length), product, ...members.map(m => m.file))
  const result = join(data, await sign(data))
  await parsePackage(result)
  return result
}

export function initialImages(release: Release, trusted: Uint8Array) {
  if (!equal(release.key, trusted)) throw new Error('The package is not signed by the selected factory key.')
  return release.roles.flatMap(([image], index) => {
    const files = [{ name: `${index}.bin`, data: image.raw }]
    if (image.target[17] === 0) {
      const state = new Uint8Array(64)
      state.set(join(le32(0x524D4B10), le32(1), le32(image.raw.length), le32(image.crc32)))
      state.set(state.slice(0, 16).map(b => ~b), 16)
      files.push({ name: `${index}.state`, data: state })
    }
    return files
  })
}
