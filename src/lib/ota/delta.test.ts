import { Buffer } from 'node:buffer'
import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { plan } from './plan'

function fixture(length: number) {
  let seed = 827
  return Uint8Array.from({ length }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed >>> 24
  })
}

describe('signed delta planner', () => {
  it('does not send instructions if a full download costs less', async () => {
    expect(await plan(new Uint8Array(256), fixture(4000), 5)).toBeUndefined()
    expect(await plan(fixture(400), fixture(7), 3)).toBeUndefined()
  })

  it.each([true, false])('rebuilds an aligned image and short tail with cache available = %s', async (available) => {
    const base = fixture(19_200)
    const image = base.slice(581, 19_189)
    for (let i = 311; i < 11000; i += 19) image[i] ^= 11
    if (!available) {
      for (let i = 200; i < image.length; i += 24) image.fill(0, i, i + 12)
    }
    const blocks = await plan(available ? base : new Uint8Array(), image, 89)
    expect(blocks?.[0].part).toBeUndefined()
    expect(blocks?.some(b => b.part && b.part > 0)).toBe(true)
    const output: number[] = []
    let packet: number[] = []
    for (const b of blocks!) {
      expect(b.baseCrc).toBe(89)
      expect(b.offset).toBe(output.length)
      expect(b.offset % 16).toBe(0)
      expect(b.part ?? 0).toBe(packet.length)
      expect(b.data.length).toBeLessThanOrEqual(216)
      packet.push(...b.data)
      if (!b.len) continue
      expect(packet.length).toBeLessThanOrEqual(4096)
      const data = b.part === undefined ? Buffer.from(packet) : inflateRawSync(Uint8Array.from(packet))
      for (let i = 0; i < data.length;) {
        const tag = data[i++]
        const len = (tag & 127) + 1
        if (tag < 128) {
          output.push(...data.subarray(i, i + len))
          i += len
        }
        else {
          expect(available).toBe(true)
          const offset = data.readUInt32LE(i)
          output.push(...base.subarray(offset, offset + len))
          i += 4
        }
      }
      expect(output.length).toBe(b.offset + b.len)
      packet = []
    }
    expect(Uint8Array.from(output)).toEqual(image)
  })
})
