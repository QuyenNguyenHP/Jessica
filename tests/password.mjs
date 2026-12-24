import { createAuth, credentials } from '../server/auth.mjs'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(tmpdir() + '/jessica-auth-')
const file = dir + '/auth.json'
const password = randomBytes(16).toString('hex'),
  next = randomBytes(16).toString('hex')
try {
  writeFileSync(file, await credentials(password), { mode: 0o600 })
  const auth = createAuth(file)
  async function call(route, pw = '', cookie = '') {
    const result = {}
    await auth(
      {
        url: '/api/jessica/' + route,
        headers: { cookie },
        socket: { localPort: 5184, remoteAddress: '127.0.0.1' },
      },
      {
        setHeader: (_, v) => {
          result.cookie = v.split(';')[0]
        },
      },
      { username: 'admin', password: pw, newPassword: next },
      (status, data) => Object.assign(result, { status, data }),
    )
    return result
  }
  const a = await call('login', password),
    b = await call('login', password)
  assert.equal((await call('password', password, a.cookie)).status, 200)
  assert.equal((await call('session', '', b.cookie)).data.authenticated, false)
  assert.equal((await call('login', password)).status, 401)
  assert.equal((await call('login', next)).status, 200)
  for (let i = 0; i < 5; i++)
    assert.equal((await call('login', 'bad')).status, 401)
  assert.equal((await call('login', 'bad')).status, 429)
  console.log('Password rotation, session invalidation and throttling OK')
} finally {
  unlinkSync(file)
  rmdirSync(dir)
}
