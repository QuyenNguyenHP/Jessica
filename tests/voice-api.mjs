import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
const home = await mkdtemp(join(tmpdir(), 'jessica-test-'))
process.env.USERPROFILE = process.env.HOME = home
const { configDir, credentials } = await import('../server/auth.mjs')
assert.equal(configDir, join(home, '.config', 'jessica-webui'))
const { createHandler } = await import('../server/hermes.mjs')
const app = createServer(createHandler({allow: () => true}))
await new Promise(resolve => app.listen(0,'127.0.0.1',resolve))
const origin = 'http://127.0.0.1:' + app.address().port
const request = globalThis.fetch
let cookie = ''
function call(name, data, language = 'vi') {
  return request(origin+'/api/jessica/'+name, {
    method:'POST', headers:{origin, cookie, 'X-Jessica-Language':language, 'X-Jessica':'webui',
      'Content-Type': name === 'stt' ? 'audio/wav' : 'application/json'},
    body: name === 'stt' ? data : JSON.stringify(data)
  })
}
try {
  await mkdir(configDir,{recursive:true})
  const password = randomUUID()
  await writeFile(join(configDir,'auth.json'),await credentials(password))
  assert.equal((await call('tts',{text:'test'})).status,401)
  const login = await call('login',{username:'admin',password})
  cookie = login.headers.get('set-cookie').split(';')[0]
  assert.equal((await call('chat',{text:'test',mode:'unknown'})).status,400)
  const http = (await import('node:http')).default
  const { syncBuiltinESMExports } = await import('node:module')
  const { Readable, Writable } = await import('node:stream')
  http.request = (opts, cb) => new Writable({
    write(chunk, encoding, done) {
      const [,kind, language] = opts.path.split('/')
      assert(['vi','en'].includes(language))
      assert.equal(opts.socketPath, join(configDir, kind === 'tts' ? 'piper.sock' : 'voice.sock'))
      if (kind === 'stt') assert.equal(chunk.toString('ascii',0,4), 'RIFF')
      const result = kind === 'stt' ? {text:language} : {audioContent:Buffer.from(language).toString('base64')}
      cb(Readable.from([Buffer.from(JSON.stringify(result))]))
      done()
    }
  })
  syncBuiltinESMExports()
  assert.equal((await call('stt',Buffer.alloc(1920045))).status,413)
  assert.equal((await call('stt',Buffer.alloc(10))).status,400)
  const wav = Buffer.from('524946462600000057415645666d74201000000001000100803e0000007d00000200100064617461020000000000','hex')
  for (const lang of ['en','vi']) {
    assert.deepEqual(await (await call('stt',wav,lang)).json(),{text:lang})
    const audio = await call('tts',{text:'Test'},lang)
    assert.equal(audio.headers.get('content-type'),'audio/wav')
    assert.equal(await audio.text(),lang)
  }
  assert.equal((await call('tts',{text:'a'.repeat(301)})).status,400)
  assert.equal((await call('tts',{text:'Test',voice:'vivos-0'})).status,400)
  assert.equal((await call('tts',{text:'Test',engine:'vbee'})).status,400)
  for (const route of ['stt','tts','chat']) {
    assert.equal((await call(route,route === 'stt' ? wav : {text:'test'},'unsupported')).status,400)
  }
  console.log('Voice API OK')
} finally {
  globalThis.fetch = request
  app.close()
  await rm(home,{recursive:true,force:true})
}
