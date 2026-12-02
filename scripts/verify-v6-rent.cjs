const assert = require('node:assert/strict')
const data = require('../public/data/rent-benchmarks.json')

const money = value => '¥' + value.toLocaleString('zh-CN')
const quote = (area, tier, factor = 1) => ({
  market: Math.round(area.rents[tier].market * factor),
  affordable: Math.round(area.rents[tier].affordable * factor),
})
const asAmount = text => Number(text.replace(/[^\d.-]/g, ''))

module.exports = async function verifyRent({ page, check, select, b }) {
  const card = page.locator('.rent-benchmark')
  const hub = card.getByRole('combobox', { name: '工作位置参考' })
  const all = card.locator('.rent-all')
  const current = card.locator('.rent-current')
  const nav = name => b(name, page.locator('.mini-tabbar'))
  const ranking = () => card.locator('[data-recommend]').evaluateAll(nodes => nodes.map(node => node.dataset.recommend))
  const readCurrent = () => current.evaluate(node => Object.fromEntries(Object.entries(node.dataset)
    .map(([key, value]) => [key, key === 'districtId' ? value : Number(value)])))
  const pickDistrict = async id => {
    if (await all.getAttribute('open') === null) await all.locator('summary').click()
    await all.locator('[data-district="' + id + '"]').click()
    assert.equal(await current.getAttribute('data-district-id'), id)
  }
  const prefs = async (hubId, meters, commercial) => {
    await hub.selectOption(hubId)
    await card.locator('[data-metro="' + meters + '"]').click()
    await card.locator('[data-commercial="' + commercial + '"]').click()
  }
  const checkQuote = async (area, tier, factor = 1) => {
    const expected = quote(area, tier, factor)
    const actual = await readCurrent()
    assert.equal(actual.districtId, area.id)
    assert.equal(actual.market, expected.market)
    assert.equal(actual.affordable, expected.affordable)
    const displayed = await current.locator('.rent-quotes dd').allTextContents()
    assert.deepEqual(displayed, [money(expected.market) + '/月', money(expected.affordable) + '/月'])
    assert.equal(actual.commute, actual.walk + actual.rail)
    assert.ok((await current.locator('.rent-commute').innerText()).includes('单程约 ' + actual.commute + ' 分钟'))
    for (const line of area.metroLines) assert.ok((await current.locator('.rent-lines').innerText()).includes(line))
    return actual
  }
  const changePreset = async id => { await nav('漫游').click(); await select(id); await nav('租金').click() }

  await check('行情实载、四组行政区与十个工作地', async () => {
    const feed = page.waitForResponse(response => new URL(response.url()).pathname === '/data/rent-benchmarks.json' && response.status() === 200)
    await page.reload()
    assert.deepEqual(await (await feed).json(), data)
    await select('area20')
    await page.locator('.mini-location').click()
    assert.equal(await card.locator('time').innerText(), data.updatedAt)
    assert.deepEqual(await hub.locator('option').allTextContents(), data.workHubs.map(item => item.name))
    assert.deepEqual(await all.locator('h5').allTextContents(), [...new Set(data.areas.map(a => a.tierGroup))])
    assert.equal(await all.locator('[data-district]').count(), 16)
    await card.locator('footer summary').click()
    assert.ok((await card.locator('footer details p').innerText()).includes(data.changelog[0].summary))
    await card.locator('footer summary').click()
    return '小程序定位入口打开选址面板，HTTP 200 的行情与源文件逐项相符。展示 4 组、16 区、10 个工作地及 ' + data.updatedAt + ' 更新记录。'
  })
  await check('16 区逐个切换、双报价与线路', async () => {
    await prefs('lujiazui', 800, 'basic')
    const observed = []
    for (const area of data.areas) {
      await pickDistrict(area.id)
      const q = await checkQuote(area, 'area20')
      observed.push(area.district + ' ' + money(q.market) + '/' + money(q.affordable) + ' · ' + q.commute + ' 分')
    }
    return '20㎡ 基准 · 市场/月、保租/月、单程通勤。' + observed.join('，') + '。'
  })
  await check('10 个工作地的通勤与推荐响应', async () => {
    const district = data.areas.find(area => area.id === 'xuhui')
    await pickDistrict(district.id)
    const times = [], rankings = []
    for (const site of data.workHubs) {
      await hub.selectOption(site.id)
      const result = await checkQuote(district, 'area20')
      times.push(result.commute)
      const top = await ranking()
      assert.equal(new Set(top).size, 3)
      rankings.push(top.join('、'))
    }
    assert.ok(new Set(times).size >= 5)
    assert.ok(new Set(rankings).size >= 5)
    return '徐汇出发，按数据顺序切换全部工作地，单程分别为 ' + times.join('、') + ' 分钟。推荐出现 ' + new Set(rankings).size + ' 种排序。'
  })
  await check('地铁四档 × 商圈三档的报价、接驳与排序', async () => {
    await hub.selectOption('hongqiao')
    const district = data.areas.find(area => area.id === 'xuhui')
    const rankings = [], commutes = []
    for (const [meters, metroFactor, accessMinutes] of [[300, 1.18, 4], [500, 1.10, 7], [800, 1, 10], [1200, .92, 15]]) {
      const metroButton = card.locator('[data-metro="' + meters + '"]')
      await metroButton.click()
      assert.equal(await metroButton.getAttribute('aria-pressed'), 'true')
      for (const [commercial, commercialFactor] of [['core', 1.08], ['basic', 1], ['quiet', .95]]) {
        const mode = card.locator('[data-commercial="' + commercial + '"]')
        await mode.click()
        assert.equal(await mode.getAttribute('aria-pressed'), 'true')
        const q = await checkQuote(district, 'area20', metroFactor * commercialFactor)
        assert.equal(q.walk, accessMinutes)
        if (commercial === 'basic') commutes.push(q.commute)
        if (meters === 800) rankings.push((await ranking()).join('、'))
        if (meters === 300 && commercial === 'core' || meters === 1200 && commercial === 'quiet') {
          await all.locator('summary').click()
          for (const area of data.areas) {
            const row = all.locator('[data-district="' + area.id + '"]')
            const text = await row.innerText()
            const adjusted = quote(area, 'area20', metroFactor * commercialFactor)
            assert.ok(text.includes(money(adjusted.market)) && text.includes(money(adjusted.affordable)), area.id)
            assert.match(text, /约 \d+ 分钟/)
            for (const line of area.metroLines) assert.ok(text.includes(line))
          }
          await all.locator('summary').click()
        }
      }
    }
    assert.equal(new Set(commutes).size, 4)
    assert.equal(new Set(rankings).size, 3)
    return '12 种组合逐一核对两种月租。徐汇到大虹桥单程依次为 ' + commutes.join('、') + ' 分钟。四个档位到站时间为 4、7、10、15 分钟，三种商圈偏好产生三种推荐排序。'
  })
  await check('TOP 3 逐个切换、套用与租约联动', async () => {
    const top = await ranking()
    const results = []
    for (const id of top) {
      const recommendation = card.locator('[data-recommend="' + id + '"]')
      await recommendation.click()
      assert.equal(await recommendation.getAttribute('aria-pressed'), 'true')
      const area = data.areas.find(area => area.id === id)
      const q = await checkQuote(area, 'area20', .92 * .95)
      let firstTotals
      for (const [label, amount] of [['套用市场均价', q.market], ['套用保租房价', q.affordable]]) {
        await b(label, card).click()
        assert.equal(Number(await page.getByLabel('月租金', { exact: true }).inputValue()), amount)
        assert.equal(Number(await page.getByLabel('同地段市场租金', { exact: true }).inputValue()), q.market)
        const lease = await page.evaluate(() => {
          const saved = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v6'))
          return saved.rooms[saved.active].lease
        })
        assert.equal(lease.monthlyRent, amount)
        assert.equal(lease.rent, amount)
        assert.equal(lease.marketRent, q.market)
        const totals = (await page.locator('.rf-lease-totals dd').allTextContents()).map(asAmount)
        if (firstTotals) {
          assert.equal(firstTotals[0] - totals[0], (q.market - amount) * (lease.depositMonths + lease.payMonths))
          assert.equal(firstTotals[1] - totals[1], q.market - amount)
        } else firstTotals = totals
      }
      results.push(area.district + ' ' + money(q.market) + '/' + money(q.affordable))
    }
    return '推荐区 ' + results.join('、') + '。六次套用均核对月租、市场租金、租约存储、首付与综合月成本。'
  })
  await check('四种房型报价、推荐排序与偏好恢复', async () => {
    await prefs('lujiazui', 800, 'quiet')
    await pickDistrict('baoshan')
    const area = data.areas.find(item => item.id === 'baoshan')
    const rankings = []
    for (const tier of ['area10', 'area20', 'area30', 'loft35']) {
      await changePreset(tier)
      await checkQuote(area, tier, .95)
      rankings.push((await ranking()).join('、'))
    }
    assert.ok(new Set(rankings).size > 1)
    await page.reload()
    await nav('租金').click()
    assert.equal(await hub.inputValue(), 'lujiazui')
    assert.equal(await card.locator('[data-commercial="quiet"]').getAttribute('aria-pressed'), 'true')
    await checkQuote(area, 'loft35', .95)
    return '从 10㎡ 单间切换至 35㎡ 复式，每档调整后报价与源数据一致。排序随房型变化，刷新保留工作地、片区和偏好。'
  })
  await check('宽屏选址、套用与回到小程序', async () => {
    await b('宽屏').click()
    await page.getByRole('tab', { name: '租金预算' }).click()
    await prefs('shibei', 300, 'core')
    await pickDistrict('jingan')
    const area = data.areas.find(item => item.id === 'jingan')
    const q = await checkQuote(area, 'loft35', 1.18 * 1.08)
    await b('套用保租房价', card).click()
    assert.equal(Number(await page.getByLabel('月租金', { exact: true }).inputValue()), q.affordable)
    await b('小程序视图').click()
    assert.ok((await page.locator('.mini-summary').innerText()).includes(money(q.market)))
    await nav('租金').click()
    assert.equal(await hub.inputValue(), 'shibei')
    await checkQuote(area, 'loft35', 1.18 * 1.08)
    await prefs('lujiazui', 800, 'quiet')
    await pickDistrict('baoshan')
    return '宽屏租金预算切到市北高新、300 米地铁、核心商圈及静安区，套用保租 ' + money(q.affordable) + '。返回小程序仍显示相同偏好与市场价 ' + money(q.market) + '。'
  })
  await check('热更新与完整离线回退', async () => {
    const area = data.areas.find(item => item.id === 'baoshan')
    const updated = structuredClone(data)
    updated.updatedAt = '测试时点'
    updated.areas.find(item => item.id === area.id).rents.loft35.market += 777
    let payload = JSON.stringify(updated)
    const url = '**/data/rent-benchmarks.json'
    const route = req => req.fulfill({ contentType: 'application/json', body: payload })
    await page.route(url, route)
    try {
      await page.reload()
      await nav('租金').click()
      await card.getByText('测试时点').waitFor()
      await checkQuote(updated.areas.find(item => item.id === area.id), 'loft35', .95)
      payload = '{'
      await page.reload()
      await nav('租金').click()
      await card.getByText(/离线参考/).waitFor()
      assert.equal(await hub.locator('option').count(), 10)
      assert.equal(await all.locator('[data-district]').count(), 16)
      await prefs('zhangjiang', 500, 'basic')
      for (const district of data.areas) {
        await pickDistrict(district.id)
        await checkQuote(district, 'loft35', 1.10)
      }
      await b('套用保租房价', card).click()
      assert.equal(Number(await page.getByLabel('月租金', { exact: true }).inputValue()), quote(data.areas.at(-1), 'loft35', 1.10).affordable)
    } finally {
      await page.unroute(url, route)
      await page.reload()
    }
    return '浏览器收到修改后的行情时读取新价格与时间。模拟无效响应后回退内置快照，逐区验证全部 16 区两档报价、10 个工作地及租金套用。'
  })
}
