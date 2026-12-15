import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

async function measure(page, cdp) {
  const metrics = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
  }

  const demo = page.getByRole('button', { name: 'Try a demo keyboard' })
  await demo.waitFor()
  await page.waitForLoadState('networkidle')
  const connectKiB = await page.evaluate(() =>
    [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
      .reduce((total, entry) => total + entry.decodedBodySize, 0) / 1024)
  const openMs = await demo.evaluate(async (button) => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
    await frame()
    const start = performance.now()
    button.click()
    do {
      await frame()
      if (performance.now() - start > 5000) throw new Error('Demo keyboard failed to render')
    } while (!document.querySelector('.physical-key') || !document.querySelector('.candidate-key'))
    return performance.now() - start
  })
  const keyStyles = await page.locator('.key-surface').evaluateAll(keys =>
    keys.reduce((total, key) => total + key.style.cssText.length, 0))

  const before = await metrics()
  const result = await page.evaluate(async () => {
    const workspace = document.querySelector('.desktop-backplate')
    const key = document.querySelector('.physical-key')
    const initialWidth = key.getBoundingClientRect().width
    let keyWrites = 0
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.target.classList.contains('key-surface')) keyWrites++
      }
    })
    observer.observe(workspace, { subtree: true, attributeFilter: ['style'] })

    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
    let previous = await frame()
    const frames = []
    for (let i = 0; i < 60; i++) {
      workspace.style.width = `${1350 - i * 5}px`
      workspace.style.height = `${818 - i * 3}px`
      const now = await frame()
      frames.push(now - previous)
      previous = now
    }
    observer.disconnect()
    if (key.getBoundingClientRect().width >= initialWidth) throw new Error('Board did not shrink')
    frames.sort((a, b) => a - b)
    return { p95FrameMs: frames[Math.ceil(frames.length * 0.95) - 1], keyWrites }
  })
  const after = await metrics()
  const hittable = await page.locator('.physical-key').evaluateAll(keys => keys.length > 0 && keys.every((key) => {
    const { x, y, width, height } = key.getBoundingClientRect()
    return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.physical-key') === key
  }))
  assert.ok(hittable, 'Each key should be clickable at its center after resizing')
  await cdp.send('HeapProfiler.collectGarbage')
  const heap = await cdp.send('Runtime.getHeapUsage')
  return {
    connectKiB,
    openMs,
    resizeScriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000,
    resizeTaskMs: (after.TaskDuration - before.TaskDuration) * 1000,
    ...result,
    keyStyleChars: keyStyles,
    jsHeapMiB: heap.usedSize / 2 ** 20,
    embedderHeapMiB: heap.embedderHeapUsedSize / 2 ** 20,
  }
}

async function main() {
  const server = await preview({ build: { outDir: process.argv[2] ?? 'dist' }, preview: { host: '127.0.0.1', port: 0 } })
  let browser
  try {
    browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 2 })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const samples = []
    for (let i = 0; i < 5; i++) {
      await page.goto(server.resolvedUrls.local[0])
      samples.push(await measure(page, cdp))
    }
    const median = Object.fromEntries(Object.keys(samples[0]).map((key) => {
      const sorted = samples.map(sample => sample[key]).sort((a, b) => a - b)
      return [key, Number(sorted[Math.floor(sorted.length / 2)].toFixed(2))]
    }))
    console.log('Median of 5 runs with 60 resize steps on Chrome', browser.version())
    console.table(median)
    for (const sample of samples)
      assert.equal(sample.keyWrites, 0, 'Resizing should not rewrite individual key styles')
  }
  finally {
    await browser?.close()
    await server.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
