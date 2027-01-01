export interface DeltaBlock {
  baseCrc: number
  offset: number
  len: number
  part?: number
  data: Uint8Array
}

const MAX_OUT = 3584
const FRAME = 216
const MAX_INSTRUCTION = 128
const PREFIX = 8

// Hashes only narrow the search. Match every byte before emitting a reference.
function prefix(data: Uint8Array, i: number): number {
  const a = data[i] | data[i + 1] << 8 | data[i + 2] << 16 | data[i + 3] << 24
  const b = data[i + 4] | data[i + 5] << 8 | data[i + 6] << 16 | data[i + 7] << 24
  return (Math.imul(a, 0x9E3779B1) ^ Math.imul(b, 0x85EBCA77)) >>> 12
}

// Pick the cheapest sequence of literals and copies ending on a flash line.
export async function plan(base: Uint8Array, signed: Uint8Array, baseCrc: number): Promise<DeltaBlock[] | undefined> {
  const head = new Int32Array(base.length ? 1 << 20 : 0).fill(-1)
  const previous = new Int32Array(base.length)
  for (let i = 0; i + PREFIX <= base.length; i++) {
    const h = prefix(base, i)
    previous[i] = head[h]
    head[h] = i
  }

  const blocks: DeltaBlock[] = []
  const cost = new Uint16Array(MAX_OUT + 1)
  const start = new Uint16Array(MAX_OUT + 1)
  const source = new Int32Array(MAX_OUT + 1)
  let offset = 0
  while (offset < signed.length) {
    const part = signed.subarray(offset, offset + MAX_OUT)
    cost.fill(0xFFFF, 1, part.length + 1)
    let literal = 0
    for (let i = 0; i < part.length; i++) {
      // A literal from j through i costs cost[j] - j + i + 2. Expire starts outside the 128-byte window.
      if (i - literal >= MAX_INSTRUCTION) {
        literal = i
        for (let j = i - MAX_INSTRUCTION + 1; j < i; j++) {
          if (cost[j] - j < cost[literal] - literal) literal = j
        }
      }
      if (cost[i] - i < cost[literal] - literal) literal = i
      const add = cost[literal] + i + 2 - literal
      if (add < cost[i + 1]) {
        cost[i + 1] = add
        start[i + 1] = literal
        source[i + 1] = -1
      }
      const limit = Math.min(MAX_INSTRUCTION, part.length - i)
      const copyCost = cost[i] + 5
      let longest = PREFIX - 1
      if (base.length && limit >= PREFIX) {
        let at = head[prefix(part, i)]
        for (let k = 0; at >= 0 && k < 64; k++, at = previous[at]) {
          let n = 0
          while (n < limit && base[at + n] === part[i + n]) n++
          if (n <= longest) continue
          for (let l = longest + 1; l <= n; l++) {
            if (cost[i + l] <= copyCost) continue
            cost[i + l] = copyCost
            source[i + l] = at
            start[i + l] = i
          }
          longest = n
          if (n === limit) break
        }
      }
    }

    const encode = (stop: number) => {
      const data = new Uint8Array(cost[stop])
      const view = new DataView(data.buffer)
      for (let i = stop; i; i = start[i]) {
        const pos = cost[start[i]]
        data[pos] = i - start[i] - 1
        if (source[i] < 0) {
          data.set(part.subarray(start[i], i), pos + 1)
        }
        else {
          data[pos] |= 128
          view.setUint32(pos + 1, source[i], true)
        }
      }
      return data
    }

    // The first write must stand alone so the target can require physical authorization.
    let end = part.length
    if (offset && cost[end] > FRAME) {
      let bytes = await deflate(encode(end))
      const budget = Math.floor((bytes.length - 1) / FRAME) * FRAME
      // Trade a partially filled packet for a few more bytes in the next group.
      if (budget && offset + end < signed.length) {
        let cut = end
        let size = bytes.length
        for (let j = 0; j < 3; j++) {
          const limit = Math.floor(cost[cut] * (budget - 2) / size)
          do {
            cut -= 16
          } while (cut && cost[cut] > limit)
          if (cost[cut] <= budget) break
          const trial = await deflate(encode(cut))
          if (trial.length <= budget) {
            end = cut
            bytes = trial
            break
          }
          size = trial.length
        }
      }
      if (Math.ceil(bytes.length / FRAME) < Math.ceil(cost[end] / FRAME)) {
        for (let p = 0; p < bytes.length; p += FRAME) {
          const len = p + FRAME >= bytes.length ? end : 0
          blocks.push({ baseCrc, offset, part: p, len, data: bytes.subarray(p, p + FRAME) })
        }
        offset += end
        continue
      }
    }
    while (cost[end] > FRAME || (end % 16 && offset + end !== signed.length)) end--
    blocks.push({ baseCrc, offset, len: end, data: encode(end) })
    offset += end
  }
  if (blocks.reduce((n, b) => n + 22 + b.data.length, 0) < signed.length) return blocks
}

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
