import { login } from './login.mjs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  p.on('pageerror', (e) => console.error(e.message))
  await p.goto(process.env.JESSICA_URL ?? 'http://localhost:5173/')
  await login(p)
  await p.locator('.loading').waitFor({ state: 'hidden', timeout: 60000 })
  await p.locator('canvas').first().waitFor()
  await p.getByText('Hermes · 04').waitFor()
  await p.getByTitle('Kỹ năng', {exact:true}).click()
  await p.locator('.skillList button').first().waitFor()
  console.log('enabled', await p.locator('.skillList button').count())
  const input = p.getByLabel('Tin nhắn')
  await p.locator('.skillList button').first().click()
  assert.match(await input.inputValue(), /^Dùng kỹ năng /)
  const code = randomUUID().slice(0, 8)
  async function ask(text) {
    const n = await p.locator('article:not(.me) time').count()
    await input.fill(text)
    await input.press('Enter')
    await p.locator('article:not(.me) time').nth(n).waitFor({ timeout: 190000 })
    const msg = await p.locator('article:not(.me) p').last().textContent()
    console.log(msg.slice(0, 100))
    assert(msg.includes(code))
  }
  await ask('Thử WebUI. Không dùng công cụ. Chỉ trả lời mã sau ' + code)
  await ask('Không dùng công cụ. Chỉ lặp lại mã anh vừa gửi trong câu trước.')
  await p.getByTitle('Xóa trò chuyện').click()
  await p.getByText('Xóa tin nhắn', { exact: true }).click()
  assert.equal(await p.locator('article').count(), 1)
  console.log('Live chat OK')
} finally {
  await browser.close()
}
