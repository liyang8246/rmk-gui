import { plan } from './plan'

globalThis.onmessage = async ({ data }) => {
  const [base, signed, crc] = data
  const blocks = await plan(base, signed, crc).catch(() => undefined)
  globalThis.postMessage(blocks)
}
