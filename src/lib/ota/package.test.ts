import type { Publisher } from './package'
import { beforeAll, describe, expect, it } from 'vitest'
import { createBackup, openBackup } from './keys'
import { chooseImage, crc32, equal, hex, initialImages, parsePackage, signPackage, verifyImage } from './package'

const passphrase = 'local test passphrase'
let publisher: Publisher
let a: Uint8Array
let b: Uint8Array
let peer: Uint8Array
let release: Uint8Array

async function image(index: number, slot: number) {
  const data = new Uint8Array(slot === 2 ? 96 : 64)
  data.set(new TextEncoder().encode('RMKIMG01keyboard-model-A'))
  data.set([index, slot, Number(slot === 2)], 24)
  data.set(publisher.key, 28)
  if (slot === 2)
    data.set(new Uint8Array(await crypto.subtle.digest('SHA-256', data.subarray(0, 64))), 64)
  return data
}

beforeAll(async () => {
  publisher = await openBackup(await createBackup(passphrase), passphrase)
  a = await image(0, 0)
  b = await image(0, 1)
  peer = await image(1, 2)
  release = await signPackage('Split', [peer, b, a], publisher)
})

describe('issuer key', () => {
  it('restores only with the original passphrase and public key', async () => {
    const seed = new Uint8Array(32).fill(1)
    const saved = await createBackup(passphrase, seed)
    expect(seed.every(x => !x)).toBe(true)
    const opened = await openBackup(saved, passphrase)
    expect(opened.signer.extractable).toBe(false)
    expect(hex(opened.key)).toBe('8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c')
    await expect(openBackup(saved, 'bad')).rejects.toThrow()
    saved[8] = saved[8]! ^ 1
    await expect(openBackup(saved, passphrase)).rejects.toThrow()
    await expect(createBackup('short')).rejects.toThrow()
  })
})

describe('signed releases', () => {
  it('chooses the inactive slot or returns the running image on a no-op', async () => {
    const parsed = await parsePackage(release)
    const [[mainA, mainB], [remote]] = [parsed.roles[0]!, parsed.roles[1]!]
    expect(parsed.name).toBe('Split')
    expect(mainA.raw).toEqual(a)
    expect(mainB.raw).toEqual(b)
    expect(remote.raw).toEqual(peer)
    expect(chooseImage(parsed, 0, mainA.target, mainA.crc32)).toBe(mainA)
    expect(chooseImage(parsed, 0, mainA.target, 0)).toBe(mainB)
    expect(chooseImage(parsed, 0, mainB.target, 0)).toBe(mainA)
    expect(chooseImage(parsed, 1, remote.target, 0)).toBe(remote)
    expect(() => chooseImage(parsed, 1, mainB.target, 0)).toThrow()
    expect(() => chooseImage(parsed, 0, mainB.target, mainA.crc32)).toThrow()
  })

  it('prepares the confirmed first slot only with an independent trust anchor', async () => {
    const parsed = await parsePackage(release)
    expect(() => initialImages(parsed, new Uint8Array(32))).toThrow()
    const files = initialImages(parsed, publisher.key)
    expect(files.map(f => f.name)).toEqual(['0.bin', '0.state', '1.bin'])
    expect(files[0]!.data).toEqual(a)
    expect(files[2]!.data).toEqual(peer)
    const state = files[1]!.data
    expect(hex(state.subarray(0, 12))).toBe('104b4d520100000040000000')
    expect(new DataView(state.buffer, state.byteOffset).getUint32(12, true)).toBe(crc32(a))
    expect(state.slice(0, 16).map(b => ~b)).toEqual(state.subarray(16, 32))
    expect(state.slice(32).every(b => b === 0)).toBe(true)
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xCBF43926)
  })

  it('rejects invalid signatures, changed labels, truncated packages and damaged caches', async () => {
    for (const pos of [0, 8, 40, 41, 46, 50, 120, release.length - 1]) {
      const bad = release.slice()
      bad[pos] = bad[pos]! ^ 1
      await expect(parsePackage(bad)).rejects.toThrow()
    }
    await expect(parsePackage(release.slice(0, -1))).rejects.toThrow()
    const image = (await parsePackage(release)).roles[0]![1].signed
    const bad = image.slice()
    bad[8] = bad[8]! ^ 1
    await expect(verifyImage(bad, publisher.key)).rejects.toThrow()
    bad.set(image)
    bad[bad.length - 1] = bad[bad.length - 1]! ^ 1
    await expect(verifyImage(bad, publisher.key)).rejects.toThrow()
  })

  it('rejects duplicate labels, damaged appended digests and incomplete role sets', async () => {
    const duplicate = new Uint8Array(a.length * 2)
    duplicate.set(a)
    duplicate.set(a, a.length)
    await expect(signPackage('Split', [duplicate, b], publisher)).rejects.toThrow('one complete')
    const wrongDigest = peer.slice()
    wrongDigest[wrongDigest.length - 1] = wrongDigest[wrongDigest.length - 1]! ^ 1
    await expect(signPackage('Split', [a, b, wrongDigest], publisher)).rejects.toThrow('digest')
    await expect(signPackage('Split', [a, b, await image(2, 2)], publisher)).rejects.toThrow('role')
    await expect(signPackage('Split', [a, b, await image(1, 0)], publisher)).rejects.toThrow('missing')
    await expect(signPackage('Split', [a, b, peer, peer], publisher)).rejects.toThrow('role')
  })

  it('checks the inner signature even when the package signature is valid', async () => {
    const foreign = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
    const changed = release.slice()
    const start = 41 + changed[40]! + 4 + a.length
    const wrong = await crypto.subtle.sign('Ed25519', foreign.privateKey, changed.subarray(start, start + 64))
    changed.set(new Uint8Array(wrong), start + 64)
    const envelope = await crypto.subtle.sign('Ed25519', publisher.signer, changed.subarray(0, -64))
    changed.set(new Uint8Array(envelope), changed.length - 64)
    await expect(parsePackage(changed)).rejects.toThrow('signature')
  })

  it('requires complete releases and a matching embedded public key', async () => {
    const layout = a.slice()
    layout[10] = layout[10]! ^ 1
    const foreign = a.slice()
    foreign.set(new Uint8Array(32), 28)
    expect(equal(layout, a)).toBe(false)
    for (const images of [[], [peer], [a], [a, a], [b, layout], [foreign, b]])
      await expect(signPackage('Split', images, publisher)).rejects.toThrow()
  })
})
