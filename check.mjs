import { login } from './tests/login.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({
  configLoader: 'native',
  mode: 'test',
  server: { port: 0, host: '127.0.0.1' },
})
await server.listen()
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await login(page)
  const click = (label) =>
    page.getByRole('button', { name: label, exact: true }).click()
  const loaded = () => page.locator('.loading').waitFor({ state: 'hidden' })
  await loaded()
  await page.waitForTimeout(1200)
  if (process.env.PREVIEW) await page.screenshot({ path: '/tmp/Jessica.png' })
  for (const label of ['Toàn thân', 'Cận mặt', 'Bán thân']) {
    await click(label)
    assert.equal(
      await page
        .getByRole('button', { name: label })
        .getAttribute('aria-pressed'),
      'true',
    )
  }
  await click('Chào Jessica!')
  await page.getByText(/Rất vui được gặp anh/).waitFor()
  if (process.env.PREVIEW) await page.screenshot({ path: '/tmp/hello.jpg' })
  await click('Xóa trò chuyện')
  await click('Xóa tin nhắn')
  await page.getByLabel('Tin nhắn').fill('Em làm được gì?')
  await click('Gửi')
  await page.getByText(/Em có thể vẫy tay/).waitFor()
  assert.equal(await page.locator('header small').textContent(), 'v1')
  assert.equal(
    await page.getByRole('button', { name: /Tải VRM|Cài đặt/ }).count(),
    0,
  )
  await click('Tài khoản')
  await page.getByRole('button', { name: 'Đổi mật khẩu' }).waitFor()
  await page.getByRole('button', { name: 'Đăng xuất' }).waitFor()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Mở rộng')
  await click('Thu nhỏ')
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  )
  assert.deepEqual(errors, [])
  console.log('Jessica smoke test OK')
} finally {
  await browser.close()
  await server.close()
}
