const assert = require('node:assert/strict')
const path = require('node:path')
const money = n => '¥'+n.toLocaleString('zh-CN')
const compact = str => str.replace(/\s+/g,'')
const card = page => page.locator('.rent-benchmark')

async function verifyQuote(page, district, tier) {
  const expected = district.rents[tier], root=card(page)
  const text=compact(await root.innerText())
  for(const value of [money(expected.market)+'/月',money(expected.affordable)+'/月',expected.range]) {
    assert.ok(text.includes(value),district.id+'/'+tier+' expected '+value+' in '+text)
  }
  const change=expected.delta===0?'持平':(expected.delta>0?'+':'-')+money(Math.abs(expected.delta))
  assert.ok(text.includes(change),change)
  assert.equal(await root.getByRole('button',{name:compact(district.name),exact:true}).getAttribute('aria-pressed'),'true')
}

exports.live = async function({page,b,nav,select,room,check,response,runDir,dataset}) {
  const current = card(page)
  await check('租金','真实 HTTP 200、五区、时间、更新说明与首页摘要',async () => {
    assert.equal(response.status(),200)
    assert.deepEqual(await response.json(),dataset)
    const summary=compact(await page.locator('.mini-summary').innerText())
    assert.ok(summary.includes(compact(dataset.areas[0].name)) && summary.includes(money(dataset.areas[0].rents.loft35.market)))
    await b(/上海 · 张江/).click()
    assert.equal(await current.locator('time').innerText(),dataset.updatedAt)
    assert.ok((await current.innerText()).includes(dataset.changelog[0].summary))
    assert.equal(await current.getByRole('group',{name:'选择上海片区'}).getByRole('button').count(),5)
    await verifyQuote(page,dataset.areas[0],'loft35')
    return '实际请求 '+new URL(response.url()).pathname+'，HTTP '+response.status()+'；所选张江、市场价、更新时间 '+dataset.updatedAt+' 和首条更新记录与服务器 JSON 一致。'
  })
  for(const tier of ['area10','area20','area30','loft35']) {
    await check('租金',tier+' × 五个片区报价',async () => {
      await nav('漫游').click(); await select(tier); await nav('租金').click()
      const prices=[]
      for(const district of dataset.areas) {
        await b(compact(district.name),current).click()
        await verifyQuote(page,district,tier)
        prices.push(compact(district.name)+' '+money(district.rents[tier].market)+'/'+money(district.rents[tier].affordable))
      }
      return '市场 / 保租 '+prices.join('，')+'。同时核对区间与涨跌。'
    })
  }
  await check('租金','一键应用市场、保租价格及刷新恢复',async () => {
    const district=dataset.areas[1], p=district.rents.loft35
    await b(compact(district.name),current).click()
    for(const [label,expected] of [['套用市场均价',p.market],['套用保租房价',p.affordable]]) {
      await b(label,current).click()
      const {lease}=await room()
      assert.equal(lease.monthlyRent,expected); assert.equal(lease.rent,expected); assert.equal(lease.marketRent,p.market)
      assert.equal(Number(await page.getByLabel('月租金',{exact:true}).inputValue()),expected)
      assert.equal(Number(await page.getByLabel('同地段市场租金',{exact:true}).inputValue()),p.market)
      assert.ok((await page.locator('.notice').innerText()).includes(money(expected)))
    }
    await current.screenshot({path:path.join(runDir,'上海租金参考.png')})
    await page.reload()
    const summary=compact(await page.locator('.mini-summary').innerText())
    assert.ok(summary.includes(compact(district.name)) && summary.includes(money(p.market)))
    assert.equal(await page.evaluate(()=>localStorage.getItem('roomfit-lab.rent-district')),district.id)
    assert.equal((await room()).lease.monthlyRent,p.affordable)
    await nav('租金').click(); await verifyQuote(page,district,'loft35')
    return '徐汇复式先套用市场价 '+money(p.market)+'、再套用保租价 '+money(p.affordable)+'。核对两处输入框、提示、monthlyRent / rent / marketRent、本地片区及刷新后的首页。'
  })
  await check('租金','自定义面积动态匹配及宽屏预算',async () => {
    await nav('漫游').click(); await select('custom'); await nav('空间').click()
    for(const [label,v] of [['房间宽度',450],['房间长度',660]]) {
      const field=page.getByLabel(label,{exact:true}); await field.fill(String(v)); await field.press('Tab')
    }
    const r=await room()
    assert.equal(r.width*r.length/10000,29.7)
    await nav('租金').click(); await verifyQuote(page,dataset.areas[1],'area30')
    await b('宽屏').click(); await page.getByRole('tab',{name:'租金预算'}).click()
    await verifyQuote(page,dataset.areas[1],'area30')
    await b('套用保租房价',current).click()
    assert.equal((await room()).lease.monthlyRent,dataset.areas[1].rents.area30.affordable)
    return '宽 450 cm、长 660 cm 的 29.70㎡ 自定义房自动匹配 30㎡ 档，宽屏预算同样可套用该档价格。'
  })
}

exports.injected = async function(usePage,viewport,dataset) {
  const updated=structuredClone(dataset)
  updated.updatedAt='2026-12-02 08:35'
  updated.changelog.unshift({date:'2026-12-02',summary:'测试行情已更新。'})
  Object.assign(updated.areas[0].rents.loft35,{market:7352,affordable:6201,delta:152})
  Object.assign(updated.areas[1].rents.loft35,{market:7777,affordable:6555,delta:-23})
  const route = response => page => page.route('**/data/rent-benchmarks.json',r=>r.fulfill({status:200,contentType:'application/json',body:response}))
  await usePage('updated-feed',viewport,async({page,b,nav,check})=>{
    await check('租金','独立鲜度验证与正负变动',async () => {
      await nav('租金').click()
      const root=card(page)
      assert.equal(await root.locator('time').innerText(),updated.updatedAt)
      assert.ok((await root.innerText()).includes(updated.changelog[0].summary))
      for(const a of updated.areas.slice(0,2)) { await b(compact(a.name),root).click(); await verifyQuote(page,a,'loft35') }
      return '仅在独立浏览器替换 HTTP 响应。页面显示新时间、新记录、张江 +¥152、徐汇 -¥23 和两组测试价格，确认视图实际读取网络响应。'
    })
  },route(JSON.stringify(updated)))
  await usePage('invalid-feed',viewport,async({page,b,nav,check,room})=>{
    await check('租金','不可解析响应时五区离线快照',async () => {
      await nav('租金').click()
      const root=card(page)
      await root.getByText(/离线参考/).waitFor()
      assert.equal(await root.locator('time').innerText(),dataset.updatedAt)
      for(const a of dataset.areas) { await b(compact(a.name),root).click(); await verifyQuote(page,a,'loft35') }
      await b('套用保租房价',root).click()
      assert.equal((await room()).lease.monthlyRent,dataset.areas.at(-1).rents.loft35.affordable)
      return '独立浏览器收到损坏的 JSON，显示离线状态，五区快照、原始时间及一键套用可用。'
    })
  },route('{'))
}
