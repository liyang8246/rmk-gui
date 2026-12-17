import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

async function checkWorkspace(page) {
  const button = name => page.getByRole('button', { name, exact: true }).first()
  const nav = id => page.locator(`.desktop-nav-row[data-page="${id}"]`).click()
  const key = label => page.locator(`.physical-key[data-legend="${label}"]`).first()
  const choice = label => page.locator(`.candidate-key[data-legend="${label}"]`).first()
  const category = name => page.getByRole('radio', { name, exact: true }).click()
  const checkCandidate = async (label) => {
    assert.equal(await choice(label).getAttribute('data-state'), 'rest', label)
    assert.equal(await choice(label).getAttribute('aria-current'), null, label)
    assert.equal(await page.locator('.desktop-docked-picker .candidate-key[aria-current]').count(), 0)
  }
  const layer = i => page.getByRole('radio', { name: new RegExp(`^Layer ${i}(, default)?$`) })
  const dialog = page.getByRole('dialog')
  const settle = () => page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(resolve))
    await Promise.allSettled(document.getAnimations().map(a => a.finished))
  })
  const checkTabFocus = async (name) => {
    const tab = dialog.getByRole('radio', { name, exact: true })
    await page.waitForFunction(label => document.activeElement?.textContent.trim() === label, name)
    await settle()
    assert.ok(await tab.evaluate((node) => {
      const strip = node.closest('.picker-tabs').getBoundingClientRect()
      const rect = node.getBoundingClientRect()
      const style = getComputedStyle(node)
      const ring = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset)
      return node.matches(':focus-visible') && ring > 0
        && rect.left - ring >= strip.left && rect.right + ring <= strip.right
    }), `The ${name} focus ring must fit inside the scrollport`)
  }
  await button('Try a demo keyboard').click()
  await key('MO 1').click()
  await category('Layer')
  await checkCandidate('MO 1')
  await category('Basic')
  await key('Q').click()
  assert.equal(await key('Q').getAttribute('aria-pressed'), 'true')
  await checkCandidate('Q')
  const basic = await choice('Q').elementHandle()
  await category('Media')
  assert.equal(await basic.evaluate(node => node.isConnected), false)
  await category('Basic')
  await choice('Q').waitFor()
  assert.ok(await basic.evaluate(node => node.isConnected), 'Switching categories should reuse the keyboard')
  await checkCandidate('Q')
  await page.getByRole('searchbox').fill('volume')
  await page.locator('.picker-results .candidate-key').first().waitFor()
  assert.equal(await basic.evaluate(node => node.isConnected), false)
  await page.getByRole('searchbox').clear()
  await choice('Q').waitFor()
  assert.ok(await basic.evaluate(node => node.isConnected), 'Clearing search should reuse the keyboard')
  await checkCandidate('Q')
  await choice('F1').click()
  await key('F1').waitFor()
  await checkCandidate('F1')
  await layer(1).click()
  await choice('T').click()
  await page.locator('[data-needs-target]').waitFor()
  assert.equal(await page.locator('.physical-key[aria-pressed=true]').count(), 0)
  await button('Undo').click()
  await key('Q').waitFor()
  assert.equal(await layer(0).getAttribute('aria-checked'), 'true')
  await checkCandidate('Q')

  const pane = page.locator('main')
  const x = () => pane.evaluate(node => node.getBoundingClientRect().left)
  const start = await x()
  await button('Collapse sidebar').click()
  await settle()
  assert.ok(await x() < start)
  await button('Expand sidebar').click()
  await settle()
  assert.equal(await x(), start)
  assert.equal(await key('Q').getAttribute('aria-pressed'), 'true')
  const shell = page.locator('.desktop-shell')
  assert.equal(await shell.getAttribute('data-sidebar-moving'), null)
  if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: no-preference)').matches)) {
    await button('Collapse sidebar').click()
    await page.waitForSelector('[data-sidebar-moving]')
    await button('Expand sidebar').evaluate(button => button.click())
    await settle()
    await page.waitForSelector('[data-sidebar-moving]', { state: 'detached' })
    assert.equal(await x(), start, 'Reversing the sidebar should restore the workspace')
  }

  const device = page.locator('.desktop-device-row')
  for (const close of [() => page.keyboard.press('Escape'), () => button('Back to workspace').click()]) {
    await device.click()
    await dialog.waitFor()
    await page.waitForFunction(() => !!document.activeElement?.closest('.device-switcher'))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'Keep keyboard focus inside the device list')
    await page.keyboard.press('Control+Shift+z')
    assert.equal(await key('Q').count(), 1, 'The device list must block workspace redo')
    await close()
    await dialog.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('.desktop-device-row'))
    assert.equal(await key('Q').getAttribute('aria-pressed'), 'true')
  }

  for (const id of ['combos', 'macros', 'morse', 'forks']) {
    await nav(id)
    const trigger = pane.locator('.rule-key:enabled').first()
    const original = await trigger.getAttribute('data-legend')
    await trigger.click()
    await dialog.waitFor()
    if (id === 'combos') {
      assert.equal(await choice(original).getAttribute('aria-current'), 'true')
      await page.waitForFunction(() => document.activeElement?.closest('.picker-tabs'))
      await page.keyboard.press('Tab')
      await page.keyboard.press('Shift+Tab')
      await checkTabFocus('Basic')
      await page.keyboard.press('End')
      await checkTabFocus('Device')
      await page.keyboard.press('Home')
      await checkTabFocus('Basic')
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.waitForFunction(() => document.activeElement?.matches('main .rule-key'))
    assert.ok(await trigger.evaluate(node => node === document.activeElement), id)
    assert.equal(await trigger.getAttribute('data-legend'), original)
    const count = await pane.locator('.page-count').textContent()
    await pane.getByRole('button', { name: /^New / }).click()
    await pane.locator('[data-draft]').waitFor()
    assert.equal(await pane.locator('.page-count').textContent(), count, id)
  }

  await nav('macros')
  const field = pane.locator('.macro-text').first()
  await field.fill('谢谢！')
  await field.blur()
  await pane.getByRole('alert').first().waitFor()
  await field.fill('Hi there!')
  await field.blur()
  await pane.getByRole('alert').first().waitFor({ state: 'hidden' })

  await nav('combos')
  const output = button('Change the output key')
  await output.click()
  await choice('F3').click()
  assert.equal(await output.getAttribute('data-legend'), 'F3')
  await dialog.waitFor({ state: 'hidden' })
  await nav('macros')
  assert.equal(await field.inputValue(), 'Hi there!')

  await nav('tester')
  await page.keyboard.down('w')
  await page.keyboard.down('w')
  await page.locator('.physical-key[data-legend="W"][data-live]').waitFor()
  await page.keyboard.down('a')
  assert.equal(await page.locator('.physical-key[data-live]').count(), 2)
  await page.keyboard.up('w')
  await page.keyboard.up('a')
  await key('W').locator('.tested-dot').waitFor()
  assert.equal(await page.locator('.tested-dot').count(), 2)
  await button('Reset').click()
  assert.equal(await page.locator('.tested-dot').count(), 0)

  await nav('settings')
  await page.locator('[aria-label="Color scheme"]').click()
  await page.getByRole('option', { name: 'Dark', exact: true }).click()
  await nav('combos')
  await settle()
  assert.ok(await page.locator('html').evaluate(el => el.classList.contains('dark')))
  assert.equal(await output.getAttribute('data-legend'), 'F3')
  const positions = await page.evaluate(async () => {
    const sample = () => {
      const { left, width } = document.querySelector('.basic-layout').getBoundingClientRect()
      return [left, width]
    }
    document.querySelector('.desktop-nav-row[data-page=keymap]').click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    const first = sample()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return [first, sample()]
  })
  assert.deepEqual(positions[0], positions[1], 'The Basic keyboard should fit on its first frame')
  await checkCandidate('Q')
  assert.equal(await page.getByRole('searchbox').inputValue(), '')
  await category('Tap & Hold')
  await key('Q').click()
  const candidate = await choice('Q').elementHandle()
  await key('W').click()
  assert.ok(await candidate.evaluate(node => node.isConnected), 'Selecting a target should reuse the candidate keys')
  await checkCandidate('W')
  await choice('Q').click()
  assert.match(await page.locator('.slot-choice').first().textContent(), /Q/)
  await key('Q').click()
  assert.match(await page.locator('.slot-choice').first().textContent(), /—/)
  await layer(1).click()
  await category('Tap & Hold')
  await key('Space').click()
  assert.match(await page.locator('.slot-choice').first().textContent(), /Space/)
  await checkCandidate('Space')
  await category('Modifiers')
  const ctrl = page.locator('.modifier-toolbar').getByRole('button', { name: 'Left Ctrl' })
  await ctrl.click()
  await choice('Q').click()
  await key('F2').click()
  await key('Q').click()
  assert.equal(await ctrl.getAttribute('aria-pressed'), 'true')
  await checkCandidate('Q')
  await page.getByRole('searchbox').fill('q')
  await choice('Q').locator('mark').waitFor()
  await checkCandidate('Q')
}

const server = await preview({
  build: { outDir: process.argv[2] ?? 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
let browser
try {
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' })
  for (const [width, height, reducedMotion] of [[1360, 820, 'no-preference'], [1080, 820, 'no-preference'], [800, 600, 'reduce']]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(5000)
    await page.goto(server.resolvedUrls.local[0])
    await checkWorkspace(page)
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`Workspace passed at ${width} × ${height} (${reducedMotion})`)
  }
}
finally {
  await browser?.close()
  await server.close()
}
