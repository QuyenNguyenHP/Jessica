import { chromium } from 'playwright'
import { checkAuth, login } from './login.mjs'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 820 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(process.env.JESSICA_URL || 'http://localhost:5173/')
  await page.locator('#username').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: '/tmp/jess-login.png',
    clip: { x: 360, y: 55, width: 480, height: 710 },
  })
  await checkAuth(page)
  await login(page)
  await page.getByTitle('Kỹ năng').click()
  await page.locator('.skillList button').first().waitFor()
  console.log('Skills:', await page.locator('.skillList button').count())
} finally {
  await browser.close()
}
