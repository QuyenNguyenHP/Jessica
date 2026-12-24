import { chromium } from 'playwright'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const server = await preview({ preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL, args:['--enable-unsafe-swiftshader']})
try {
  const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:375,height:812}})
  let signedIn = false
  await page.route('**/api/jessica/session', route => route.fulfill({json:{authenticated:signedIn,expires:Date.now()+120000}}))
  await page.route('**/api/jessica/chat', route => route.fulfill({json:{thread:'test',message:'OK'}}))
  const long = 'Thử nhập tin nhắn tiếng Việt trên điện thoại. '.repeat(4)+'a'.repeat(140)
  const measure = field => field.evaluate(el => {
    const box=el.getBoundingClientRect()
    return {width:Math.round(box.width),height:box.height,bottom:box.bottom,font:getComputedStyle(el).fontSize,
      page:document.documentElement.scrollWidth,overflow:el.scrollWidth-el.clientWidth}
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('#username').fill(long)
  const login=await measure(page.locator('#username'))
  assert(login.page<=375 && parseFloat(login.font)>=16)
  signedIn = true
  await page.reload()
  const field=page.getByLabel('Tin nhắn',{exact:true})
  await field.waitFor()
  await page.locator('.loading').waitFor({state:'hidden'})
  for (const [width,height] of [[320,568],[360,640],[375,812],[390,844],[430,932],[390,374],[844,390],[844,198]]) {
    await page.setViewportSize({width,height})
    await field.fill(long)
    await page.waitForTimeout(100)
    const size=await measure(field)
    console.log(width,height,size)
    assert(size.width>width-55 || width>780)
    assert(size.page <= width && size.overflow <= 1 && parseFloat(size.font)>=16)
    assert(size.bottom<=height && size.height>45)
    assert(await page.getByLabel('Gửi',{exact:true}).evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))
    assert(await page.locator('.chat form').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await page.screenshot({path:'node_modules/phone-'+width+'-'+height+'.png'})
  }
  await page.setViewportSize({width:375,height:812})
  await field.fill('Một')
  await field.press('Shift+Enter')
  await field.pressSequentially('Hai')
  assert.equal(await field.inputValue(),'Một\nHai')
  await field.press('Enter')
  await page.getByText('OK',{exact:true}).waitFor()
  assert.equal(await field.inputValue(),'')
  console.log('Mobile typing OK')
} finally {
  await browser.close()
  server.httpServer.close()
}
