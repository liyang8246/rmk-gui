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
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'no-preference' })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const samples = []
    for (let i = 0; i < 5; i++) {
      await page.goto(server.resolvedUrls.local[0])
      samples.push(await measure(page, cdp))
    }
    const viewport = page.locator('.desktop-docked-picker .picker-scroll')
    const bounds = await viewport.boundingBox()
    await page.mouse.move(bounds.x + 3, bounds.y + bounds.height / 2)
    await page.mouse.wheel(0, 120)
    await page.waitForFunction(() => document.querySelector('.picker-scroll').scrollTop > 0)
    const candidates = viewport.locator('.candidate-key')
    for (const button of [candidates.last(), candidates.first()]) {
      await button.focus()
      const visible = await button.evaluate((key) => {
        const rect = key.getBoundingClientRect()
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.closest('button') === key
      })
      assert.ok(visible, 'A focused picker key should be reachable after scrolling')
    }
    const picker = await page.evaluate(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const basic = document.querySelector('.basic-keyboard')
      const scroll = document.querySelector('.picker-scroll')
      const input = document.querySelector('input[type=search]')
      const search = async (value) => {
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await frame()
      }
      scroll.scrollTop = scroll.scrollHeight
      const initial = scroll.scrollTop
      await search('a')
      const top = scroll.scrollTop
      const resultsOnly = !basic.isConnected && !!document.querySelector('.picker-results .candidate-key')
      await search('arrow')
      await search('')
      return { initial, top, resultsOnly, restored: basic === document.querySelector('.basic-keyboard') }
    })
    assert.ok(picker.initial > 0)
    assert.equal(picker.top, 0, 'Search should reset a scroll made in the same frame')
    assert.ok(picker.resultsOnly, 'Only matching keys should be in the document while searching')
    assert.ok(picker.restored, 'Clearing search should reuse the basic keyboard')
    async function checkReflection(selector, property) {
      const control = page.locator(selector).first()
      await control.scrollIntoViewIfNeeded()
      const { x, y, width, height } = await control.boundingBox()
      await page.mouse.move(0, 0)
      async function sample(u, v) {
        await page.mouse.move(x + width * u, y + height * v)
        return control.evaluate(async (node, name) => {
          await new Promise(resolve => requestAnimationFrame(resolve))
          const style = getComputedStyle(node, name === '--shine-x' ? '::after' : null)
          return {
            x: Number.parseFloat(node.style.getPropertyValue(name)),
            y: Number.parseFloat(node.style.getPropertyValue(name.replace('-x', '-y'))),
            paint: style.backgroundImage,
            hover: node.matches(':hover'),
          }
        }, property)
      }
      const left = await sample(0.25, 0.35)
      const right = await sample(0.75, 0.65)
      const back = await sample(0.25, 0.35)
      assert.ok(left.hover && right.hover && back.hover, `${selector} should stay hovered`)
      assert.ok(left.x < 50 && right.x > 50 && left.y < right.y, `${selector} should follow the pointer across the same control`)
      assert.notEqual(left.paint, right.paint, `${selector} should move the highlight`)
      assert.deepEqual([back.x, back.y], [left.x, left.y], `${selector} should follow the pointer back`)
    }
    const board = page.locator('.board-space')
    await page.mouse.move(0, 0)
    const { x, y } = await board.boundingBox()
    await page.mouse.move(x + 2, y + 2)
    assert.deepEqual(
      await board.evaluate(node => [node.matches(':hover'), !!node.querySelector('.physical-key:hover'), getComputedStyle(node).transform]),
      [true, false, 'none'],
      'Moving over an empty board margin should not allocate a keyboard layer',
    )
    await checkReflection('.physical-key[data-legend="A"]', '--aim-x')
    await page.mouse.move(x + 2, y + 2)
    assert.ok(await board.evaluate(node => getComputedStyle(node).transform !== 'none'), 'Keep the board layer between keys')
    await page.mouse.move(0, 0)
    await board.locator('.physical-key[data-legend="A"]').first().hover()
    await page.mouse.move(0, 0)
    assert.deepEqual(
      await board.evaluate(node => [node.matches(':hover'), getComputedStyle(node).transform !== 'none']),
      [false, true],
      'Rapid exits should clear hover but reuse the board layer',
    )
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.board-space')).transform === 'none', null, { timeout: 2000 })

    await checkReflection('.candidate-key[aria-label="A"]', '--aim-x')
    const edited = await board.evaluate(async (node) => {
      const key = node.querySelector('.physical-key[data-legend="Q"]')
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const legends = []
      key.click()
      await frame()
      for (const selector of ['.candidate-key[aria-label="A"]', '[aria-label="Undo"]', '[aria-label="Redo"]']) {
        document.querySelector(selector).click()
        await frame()
        legends.push(key.dataset.legend)
      }
      const layers = document.querySelectorAll('.layer-strip button')
      for (const layer of [layers[1], layers[0]]) {
        layer.click()
        await frame()
      }
      return { stable: node.contains(key), legends, restored: key.dataset.legend }
    })
    assert.deepEqual(edited, { stable: true, legends: ['A', 'Q', 'A'], restored: 'A' })

    const candidate = page.locator('.candidate-key[aria-label="B"]')
    const destination = board.locator('.physical-key[data-legend="W"]').first()
    await candidate.dragTo(board, { targetPosition: { x: 2, y: 2 } })
    await destination.dispatchEvent('drop')
    assert.equal(await board.locator('.physical-key[data-legend="W"]').count(), 1, 'A cancelled drag must not leave a pending assignment')
    await candidate.dragTo(destination)
    await board.locator('.physical-key[data-legend="B"][aria-pressed="true"]').waitFor()
    await page.locator('.history-tools [aria-label="Undo"]').click()
    await destination.waitFor()

    await page.locator('.desktop-tab').filter({ hasText: 'Modifiers' }).click()
    await checkReflection('.key-parameter', '--aim-x')
    await checkReflection('.desktop-nav-row[aria-current=page]', '--shine-x')
    await page.locator('[data-page=combos]').click()
    await checkReflection('.rule-key:enabled', '--aim-x')
    await checkReflection('.desktop-primary:enabled', '--shine-x')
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
