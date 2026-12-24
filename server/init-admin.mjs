import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { configDir, credentials } from './auth.mjs'
import { join } from 'node:path'
mkdirSync(configDir, { mode: 0o700, recursive: true })
const label = process.argv[2] === 'server04' ? 'server04' : 'local'
const file = join(
  configDir,
  label === 'server04' ? 'server04.json' : 'auth.json',
)
if (existsSync(file)) throw Error('Tài khoản đã tồn tại.')
const password = randomBytes(18).toString('base64url')
writeFileSync(join(configDir, label + '-initial.txt'), password + '\n', {
  flag: 'wx',
  mode: 0o600,
})
writeFileSync(file, await credentials(password), { flag: 'wx', mode: 0o600 })
