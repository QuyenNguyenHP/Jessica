import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { validWav } from '../server/voice.mjs'

const server = await preview({ preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(15000)
  const calls = []
  await page.addInitScript(() => {
    window.playbackFrames = 0
    const fetch = window.fetch.bind(window)
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(...args) {
      window.textBeforeSound = document.body.innerText.includes('Câu thứ nhất.')
      return start.apply(this, args)
    }
    window.fetch = async (url, init) => {
      if (url === '/api/jessica/chat' && window.streamTest) {
        const body = JSON.parse(init.body)
        window.chatRequests.push({...body, language:init.headers['X-Jessica-Language']})
        const stream = new ReadableStream({
          start(controller) {
            const emit = event => controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify(event)+'\n\n'))
            emit({type:'delta',text:'Câu thứ nhất. '})
            window.finishReply = () => {
              emit({type:'delta',text:'Câu thứ hai.'})
              emit({type:'done',thread:'shared-thread',message:'Câu thứ nhất. Câu thứ hai.'})
              controller.close()
            }
          }
        })
        return new Response(stream,{headers:{'content-type':'text/event-stream'}})
      }
      return fetch(url,init)
    }
    window.chatRequests = []
    const read = AnalyserNode.prototype.getFloatTimeDomainData
    AnalyserNode.prototype.getFloatTimeDomainData = function(samples) {
      read.call(this, samples)
      if (this.fftSize === 1024 && samples.some(v => Math.abs(v) > 0.01))
        window.playbackFrames++
    }
  })
  let wav
  let language = 'vi'

  const read = []
  const answer = 'Xin chào. '.repeat(36).trim()
  await page.route('**/api/jessica/*', async route => {
    const req = route.request()
    const path = req.url().split('/').pop()
    if (path === 'session') return route.fulfill({ json: { authenticated: true, expires: Date.now()+60000 } })
    assert.equal(req.headers()['x-jessica-language'],language)
    calls.push(path)
    if (path === 'stt') {
      wav = req.postDataBuffer()
      assert(validWav(wav))
      return route.fulfill({ json: { text: 'Thử mic' } })
    }
    if (path === 'chat') {
      assert.equal(req.postDataJSON().text, 'Thử mic')
      return route.fulfill({ json: { thread: 'test', message: answer } })
    }
    assert.equal(path, 'tts')


    read.push(req.postDataJSON().text)
    assert(req.postDataJSON().text.length <= 300)
    return route.fulfill({ contentType: 'audio/wav', body: wav })
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.loading').waitFor({ state: 'hidden' })
  const talking = page.locator('.badge').filter({ hasText: 'Đang nói' })
  const mic = page.locator('.voice-mic')
  await mic.click()
  await page.getByText(/Đang thu/).waitFor()
  await page.getByLabel('Hủy giọng nói').click()
  await mic.click()
  await page.getByText(/Đang thu/).waitFor()
  await page.waitForTimeout(1150)
  await mic.click()
  await talking.waitFor()
  await page.getByText(/^Nghe sau/).waitFor()
  await talking.waitFor({state:'hidden'})
  assert(await page.evaluate(() => window.playbackFrames > 0))
  assert.deepEqual(calls, ['stt','chat','tts','tts'])
  const en = page.getByRole('button', {name:'English', exact:true})
  const vi = page.getByRole('button', {name:'Tiếng Việt', exact:true})
  assert.equal(await vi.getAttribute('aria-pressed'),'true')
  await en.click()
  language = 'en'
  assert.equal(await page.evaluate(() => localStorage.getItem('jessica.language')), 'en')
  assert.equal(await page.locator('article').count(),3)
  await page.getByRole('button',{name:'Tài khoản'}).click()
  await page.getByText(/Lessac/).waitFor()
  assert.equal(await page.locator('select').count(),0)
  const preview = page.waitForRequest('**/api/jessica/tts')
  await page.getByRole('button',{name:'Nghe thử'}).click()
  assert.match((await preview).postDataJSON().text,/Hello/)
  await page.getByRole('button',{name:'Nghe thử'}).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('button',{name:'Tác vụ',exact:true}).count(),0)
  await page.getByTitle('Kỹ năng', {exact:true}).waitFor()
  await page.getByLabel('Tin nhắn').fill('Việc đang soạn')
  await page.evaluate(() => window.streamTest = true)
  let releaseAudio
  const hold = new Promise(resolve => { releaseAudio = resolve })
  const delayAudio = async route => {
    await hold
    await route.fallback()
  }
  await page.route('**/api/jessica/tts', delayAudio)
  await mic.click()
  await page.getByText(/Đang thu/).waitFor()
  await page.waitForTimeout(1100)
  await mic.click()
  await page.waitForFunction(() => !!window.finishReply)
  assert(await vi.isDisabled())
  await page.getByText('Đang suy nghĩ…',{exact:true}).last().waitFor()
  assert.equal(await page.getByText(/Câu thứ nhất/).count(),0)
  assert.equal(read.length,3) // two reply segments and one explicit voice sample
  const tts = page.waitForRequest('**/api/jessica/tts')
  await page.evaluate(() => window.finishReply())
  const request = await tts
  assert.equal(request.postDataJSON().text,'Câu thứ nhất. Câu thứ hai.')
  await page.waitForTimeout(250)
  assert.equal(await page.getByText(/Câu thứ nhất/).count(),0)
  assert.equal(await talking.count(),0)
  assert(await page.locator('.history').getByText('Đang suy nghĩ…').isVisible())
  releaseAudio()
  await talking.waitFor()
  assert.equal(await page.evaluate(() => window.textBeforeSound),false)
  assert(await page.getByText('Câu thứ nhất. Câu thứ hai.',{exact:true}).isVisible())
  await page.getByText(/^Nghe sau/).waitFor()
  await page.unroute('**/api/jessica/tts',delayAudio)
  assert.equal(await page.getByLabel('Tin nhắn').inputValue(),'Việc đang soạn')
  await vi.click()
  language = 'vi'
  await page.getByLabel('Gửi',{exact:true}).click()
  await page.waitForFunction(() => window.chatRequests.length === 2)
  assert.deepEqual(await page.evaluate(() => window.chatRequests.map(r=>r.language)),['en','vi'])
  await page.locator('.streamingReply').waitFor()
  assert.deepEqual(await page.evaluate(() => window.chatRequests.map(r=>r.thread)),['test','shared-thread'])
  await page.evaluate(() => window.finishReply())
  await page.locator('.streamingReply').waitFor({state:'hidden'})
  await page.evaluate(() => window.streamTest = false)
  await mic.click()
  await page.getByText(/Đang thu/).waitFor()
  await page.waitForTimeout(1150)
  await mic.click()
  await talking.waitFor()
  await page.getByLabel('Hủy giọng nói').click()
  await talking.waitFor({state:'hidden'})
  await page.route('**/api/jessica/tts', route => route.fulfill({
    status: 502, json: {error:'Không thể tạo giọng đọc Piper trên server 04.'},
  }))
  await mic.click()
  await page.getByText(/Đang thu/).waitFor()
  await page.waitForTimeout(600)
  await mic.click()
  await page.getByText(/^Không thể tạo giọng đọc Piper/).waitFor()
  const count = await page.locator('article:not(.me)').count()
  assert.equal(count,5)
  await page.getByText('Xem bằng chữ').click()
  assert.equal(await page.locator('article:not(.me)').count(),count+1)
  assert.equal(await talking.count(), 0)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Voice UI OK')
} finally {
  await browser.close()
  server.httpServer.close()
}
