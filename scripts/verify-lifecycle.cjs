const assert = require('node:assert/strict')

module.exports = async function verifyLifecycle({ page, b, t, check, room, selectPreset, selectValue, num, pressed, see,
  defaults, importRoom, closeNotice, accordions }) {
  const tab = name => page.getByRole('tab', { name, exact: true })
  const body = t('.rf-lifecycle-body')
  const currency = n => '¥' + n.toLocaleString('zh-CN')
  const checkLife = (name, fn) => check('租房全链路', name, fn)
  const reset = async () => { await b('重置当前房型').click(); await closeNotice() }
  async function switchTab(name, expected) {
    await tab(name).click()
    assert.equal(await tab(name).getAttribute('aria-selected'), 'true')
    assert.equal(await page.getByRole('tabpanel').count(), 1)
    await see(body.getByRole('heading', {name: expected, exact: true}))
  }
  await selectPreset('area20')
  await reset()
  await b('2D 平面布局').click()
  await checkLife('空间避坑 · 三层面积与占用', async () => {
    await switchTab('空间避坑', '避坑体检报告')
    const areas = await t('.rf-area-breakdown dd').allTextContents()
    assert.deepEqual(areas, ['约 27 ㎡', '19.72 ㎡', '16.57 ㎡'])
    const occupancy = Number(await page.getByLabel('空间占用率').getAttribute('value'))
    assert.ok(occupancy > 0 && occupancy < 100)
    return areas.join(' / ') + '，家具占用 ' + occupancy + '%。'
  })
  for (const [mode, label] of [['couple','情侣合住'], ['wfh','居家办公 WFH'], ['single','单人独居']]) {
    await checkLife(label, async () => {
      await b(label).click()
      await pressed(b(label))
      assert.equal((await room()).mode, mode)
      if (mode === 'couple') {
        assert.ok(await t('[data-check=storage]').evaluate(el => el.classList.contains('is-warn')))
      }
      return '居住模式写入房型。' + (mode === 'couple' ? '150 cm 衣柜触发双人 160 cm 收纳阈值。' : '')
    })
  }
  await accordions()
  await checkLife('键盘切换三个页签', async () => {
    await tab('空间避坑').focus()
    for (const [key, label] of [['ArrowRight','租金与添置'],['End','现场看房'],['Home','空间避坑'],['ArrowLeft','现场看房']]) {
      await page.keyboard.press(key)
      assert.equal(await tab(label).getAttribute('aria-selected'), 'true')
      assert.equal(await tab(label).evaluate(el => document.activeElement === el), true)
    }
    return '方向键、Home、End 同步切换焦点和唯一活动面板。'
  })
  const totals = async () => {
    const r = await room()
    const {rent, marketRent, payMonths, depositMonths, utilities, propertyFee, broadband} = r.lease
    const personal = r.items.filter(i => i.ownership === 'tenant').reduce((sum, i) => sum + i.price, 0)
    const kwh = { single: 220, couple: 320, wfh: 280 }[r.mode]
    const water = r.mode === 'couple' ? 8 : 5
    const cost = Math.round(utilities === 'commercial' ? kwh * 1.16 + water * 7 : kwh * .62 + water * 4)
    const monthly = rent + propertyFee + broadband + cost
    const upfront = rent * (payMonths + depositMonths) + personal
    assert.deepEqual(await t('.rf-lease-totals dd').allTextContents(), [currency(upfront), currency(monthly)])
    assert.equal(await t('.rf-budget-totals strong').innerText(), currency(personal))
    return '首期 ' + currency(upfront) + '，月均 ' + currency(monthly) + '，折扣 ' + Number((10*rent/marketRent).toFixed(4)) + ' 折。'
  }
  await checkLife('租金与添置 · 默认首期、月均与标配', async () => {
    await switchTab('租金与添置', '租金与入住成本')
    assert.match(await t('.rf-standard-cost').innerText(), /3 件 · ¥0/)
    return await totals()
  })
  for (const [label, key, val] of [
    ['同地段市场租金','marketRent',4000], ['月租金','rent',3600], ['月租金','rent',3601],
    ['押金月数','depositMonths',2], ['押金月数','depositMonths',1], ['物业费','propertyFee',97], ['宽带费','broadband',65],
  ]) await checkLife(label + ' = ' + val, async () => {
    await num(label, val)
    assert.equal((await room()).lease[key], val)
    if (key === 'rent') assert.equal(await t('.rf-policy.issue').count(), Number(val > 3600))
    if (key === 'depositMonths') assert.equal(await t('.rf-policy.issue').filter({ hasText: '押金' }).count(), Number(val > 1))
    return await totals()
  })
  for (const [label,n] of [['季付',3],['半年付',6],['月付',1]]) await checkLife(label, async () => {
    await b(label).click()
    await pressed(b(label))
    assert.equal((await room()).lease.payMonths, n)
    assert.equal(await t('.rf-policy.issue').filter({hasText:'预收'}).count(), Number(n > 3))
    return await totals()
  })
  for (const [mode,label,kwh,delta] of [['couple','情侣合住',320,197],['wfh','居家办公 WFH',280,166],['single','单人独居',220,134]]) {
    await tab('空间避坑').click()
    await b(label).click()
    await tab('租金与添置').click()
    for (const [utility, caption] of [['commercial','商水商电'],['residential','民水民电']]) await checkLife(label + ' · ' + caption, async () => {
      await b(caption).click()
      await pressed(b(caption))
      const r = await room()
      assert.deepEqual([r.mode, r.lease.utilities], [mode, utility])
      const hint = await t('.rf-hint').filter({hasText:'商用计价'}).innerText()
      assert.ok(hint.includes(kwh + ' 度电') && hint.includes(currency(delta)), hint)
      return await totals()
    })
  }
  await checkLife('个人预算超支与分类明细开合', async () => {
    await num('预算上限', 2200)
    assert.equal((await room()).budget, 2200)
    assert.match(await t('.rf-budget-balance').innerText(), /超支.*¥769/)
    const detail = t('details.rf-budget-details')
    await detail.locator('summary').click()
    await see(t('.rf-budget-items'))
    assert.equal(await t('.rf-budget-items > div').count(), 6)
    assert.equal(await t('.rf-budget-items strong').filter({hasText:'标配 · ¥0'}).count(), 3)
    await detail.locator('summary').click()
    assert.ok(await t('.rf-budget-items').isHidden())
    return '三件个人添置合计 ¥2,969，超支 ¥769，三件标配均计零元。'
  })
  await checkLife('示例水电单价与上海政策来源', async () => {
    const summary = page.getByText('估算口径与上海政策依据', {exact:true})
    await summary.click()
    await see(t('.rf-source'))
    assert.match(await t('.rf-source').innerText(), /0\.62.*1\.16/s)
    const links = await t('.rf-source a').evaluateAll(links => links.map(a => a.href))
    assert.equal(links.length, 2)
    assert.ok(links.every(url => url.startsWith('https://www.shanghai.gov.cn/')))
    await summary.click()
    assert.ok(await t('.rf-source').isHidden())
    return '查看并收起居民/商业假设费率和两条上海政府政策来源。'
  })
  await checkLife('现场看房 · 初始进度', async () => {
    await switchTab('现场看房', '现场看房清单')
    assert.equal(await t('.rf-view-item').count(), 8)
    assert.equal(await page.getByLabel('看房核验进度').getAttribute('value'), '0')
    return '八项均待核验。'
  })
  const titles = await t('.rf-view-item label').allTextContents()
  let done = 0
  for (const title of titles) {
    await checkLife('核验、结果与备注 · ' + title, async () => {
      const checkbox = page.getByRole('checkbox', {name:'核验'+title,exact:true})
      const status = page.getByLabel('结果'+title, {exact:true})
      const note = page.getByLabel('备注'+title, {exact:true})
      await checkbox.check()
      assert.equal(await status.inputValue(), 'pass')
      await selectValue(status, 'issue')
      assert.equal((await room()).viewing[done].status, 'issue')
      await checkbox.uncheck()
      assert.equal(await status.inputValue(), '')
      assert.equal(await page.getByLabel('看房核验进度').getAttribute('value'), String(done))
      await selectValue(status, 'pass')
      assert.equal(await checkbox.isChecked(), true)
      if (done % 2 === 1) await selectValue(status, 'issue')
      const text = '现场记录 ' + (done + 1) + '：' + title
      await note.fill(text)
      const entry = (await room()).viewing[done]
      assert.deepEqual([entry.checked, entry.status, entry.note], [true, done % 2 ? 'issue' : 'pass', text])
      done++
      assert.equal(await page.getByLabel('看房核验进度').getAttribute('value'), String(done))
      return '复选与撤销、通过与有问题、现场备注均写入本房型；进度 ' + done + '/8。'
    })
  }
  await checkLife('刷新保留、房型隔离与回切恢复', async () => {
    const completed = await room()
    await page.reload()
    await tab('现场看房').click()
    assert.deepEqual((await room()).viewing, completed.viewing)
    assert.deepEqual((await room()).lease, completed.lease)
    assert.equal(await page.getByLabel('看房核验进度').getAttribute('value'), '8')
    await selectPreset('area30')
    assert.equal((await room()).viewing.filter(i => i.checked).length, 0)
    assert.ok((await room()).viewing.every(i => !i.note))
    await selectPreset('area20')
    assert.deepEqual((await room()).viewing, completed.viewing)
    return '重载仍有八项记录和租约，30㎡ 无记录，切回 20㎡ 后状态与备注逐项一致。'
  })
  await checkLife('现场报告 · 系统剪贴板读取完整 Markdown', async () => {
    await b('导出完整看房与布局报告').click()
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('现场记录 8：合同红线核对'))
    const markdown = await page.evaluate(() => navigator.clipboard.readText())
    for (const term of ['340 × 580 cm','16.57','推门进屋','床边视角','书桌办公','月均综合居住成本','个人添置','公寓标配','¥2,969','已核验 8 / 8','发现问题', ...titles]) {
      assert.ok(markdown.includes(term), term)
    }
    assert.equal((markdown.match(/正前方净距 \d+ cm/g) || []).length, 3)
    assert.equal((markdown.match(/^- \[x\]/gm) || []).length, 8)
    return '剪贴板中含三组机位净距、租金/预算、八项结果及备注。'
  })
  await closeNotice()
  await tab('空间避坑').click()
  // Exercise thresholds and collision classifications against the production import path.
  const openChecks = async fixture => {
    await closeNotice()
    await importRoom({version:3,room:fixture})
    await closeNotice()
    const more = t('.rf-check-more')
    if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
  }
  const level = async (id, expected) => {
    const row = t('[data-check="' + id + '"]')
    await see(row)
    assert.ok(await row.evaluate((el, cls) => el.classList.contains(cls), 'is-' + expected), id + ' ' + await row.innerText())
  }
  const fixture = structuredClone(defaults.area20)
  fixture.mode = 'wfh'
  fixture.balcony.enabled = true
  Object.assign(fixture.items[0], {x:120,y:350})
  Object.assign(fixture.items[1], {x:134,y:452,rotation:0,width:100})
  Object.assign(fixture.items[2], {x:5,y:5})
  Object.assign(fixture.items[3], {x:0,y:110,depth:52})
  Object.assign(fixture.items[4], {x:20,y:115})
  Object.assign(fixture.items[5], {x:275,y:468})
  await checkLife('导入冲突现场 · 多项体检', async () => {
    await openChecks(fixture)
    for (const id of ['collision','door','ensuite-door','ensuite-intrusion','structure']) await level(id, 'fail')
    for (const id of ['activity','ergo','storage','cooking']) await level(id, 'warn')
    return '家具相撞、两扇门、独卫/阳台/厨台占地与活动、视距、收纳、油烟均触发对应预警。'
  })
  const kitchenBorder = structuredClone(defaults.area20)
  kitchenBorder.items = [kitchenBorder.items[0]]
  Object.assign(kitchenBorder, {length:410, width:340})
  kitchenBorder.ensuite.enabled = false
  Object.assign(kitchenBorder.kitchenette,{wall:'bottom', offset:0, length:130, depth:60})
  for (const [length,expected] of [[410,'pass'], [409,'warn']]) await checkLife('厨床实际净距 ' + (length-260) + ' cm', async () => {
    kitchenBorder.length = length
    await openChecks(kitchenBorder)
    await level('cooking', expected)
    return '边缘到边缘实测 ' + (length-260) + ' cm，结果 ' + (expected === 'warn' ? '提示油烟风险。' : '通过。')
  })
  const wet = structuredClone(defaults.area20)
  wet.items = [wet.items[0]]
  Object.assign(wet.items[0], {x:0,y:190})
  await checkLife('湿墙、暗卫与无阳台晾晒', async () => {
    await openChecks(wet)
    await level('ensuite-living','warn')
    assert.match(await t('[data-check=ensuite-living]').innerText(), /湿墙/)
    await level('drying','warn')
    return '床边与暗卫隔墙贴合、无阳台时分别显示防潮和晾晒提醒。'
  })
  await reset()
  await tab('租金与添置').click()
  await tab('空间避坑').click()
}
