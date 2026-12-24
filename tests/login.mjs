import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import assert from 'node:assert/strict'
export async function login(page) {
  const url = new URL(page.url())
  const server = ['http://100.86.5.3:5184', 'https://ai.dqtech.cloud'].includes(
    url.origin,
  )
  if (!server && !['localhost', '127.0.0.1'].includes(url.hostname))
    throw Error('Unexpected login origin')
  const secret = readFileSync(
    process.env.JESSICA_PASSWORD_FILE ||
      homedir() +
        '/.config/jessica-webui/' +
        (server ? 'server04' : 'local') +
        '-initial.txt',
    'utf8',
  ).trim()
  await page.getByLabel('Tên đăng nhập').waitFor()
  await page.locator('#password').fill(secret)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await page
    .getByRole('button', { name: 'Tài khoản' })
    .waitFor({ timeout: 15000 })
}
export async function checkAuth(p) {
  const response = (path) =>
    p.evaluate(
      async (name) =>
        (
          await fetch('/api/jessica/' + name, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Jessica': 'webui',
            },
            body: '{}',
          })
        ).status,
      path,
    )
  for (const path of ['skills', 'chat']) assert.equal(await response(path), 401)
  await p.locator('#password').fill('wrong-test-only')
  await p.getByRole('button', { name: 'Đăng nhập' }).click()
  await p.getByText('Tên đăng nhập hoặc mật khẩu không đúng.').waitFor()
  await login(p)
  await p.reload()
  await p.getByRole('button', { name: 'Tài khoản' }).click()
  await p.getByText('Đăng xuất', { exact: true }).click()
  await p.locator('#username').waitFor()
  assert.equal(await response('chat'), 401)
  console.log(
    'Protected chat, skills, wrong password, valid login, reload, logout OK',
  )
}
