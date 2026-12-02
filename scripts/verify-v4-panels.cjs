const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')

module.exports = async function verifyPanels({ page, check, room, selectPreset, b, tab, num, importRoom, runDir }) {
  const label = name => page.getByLabel(name, { exact: true })
  const state = async key => key.split('.').reduce((v, k) => v[k], await room())
  const closeNotice = async () => {
    const close = b('关闭提示')
    if (await close.isVisible()) await close.click()
  }
  const reset = async () => { await b('重置当前房型').click(); await closeNotice() }
  const assertTab = async name => assert.equal(await tab(name).getAttribute('aria-selected'), 'true')
  async function changeTab(name) {
    await tab(name).click()
    await assertTab(name)
  }
  async function details(name, open) {
    const summary = page.locator('summary').filter({ hasText: name })
    assert.equal(await summary.count(), 1)
    if (await summary.evaluate(s => s.parentElement.open) !== open) await summary.click()
    assert.equal(await summary.evaluate(s => s.parentElement.open), open)
  }
  async function numeric(group, name, key, value) {
    await check(group, name + ' · ' + value, async () => {
      await num(name, value)
      assert.equal(await state(key), value)
      assert.equal(Number(await label(name).inputValue()), value)
      return '输入并离开数值框，保存值为 ' + value + '。'
    })
  }
  async function radio(group, name, key, expected) {
    await check(group, name, async () => {
      const button = b(name)
      await button.click()
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      assert.equal(await state(key), expected)
      return '选中并写入 ' + expected + '。'
    })
  }
  async function choose(input, value) {
    const options = await input.locator('option:enabled').evaluateAll(els => els.map(el => el.value))
    const index = options.indexOf(value)
    assert.ok(index >= 0)
    await input.press('Space')
    await page.keyboard.press('Home')
    for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await input.inputValue(), value)
  }
  async function select(group, name, key, expected) {
    await check(group, name + ' · ' + expected, async () => {
      await choose(label(name),expected)
      assert.equal(await state(key), expected)
      assert.equal(await label(name).inputValue(), expected)
      return '选项及工作区状态均为 ' + expected + '。'
    })
  }
  async function slider(group, name, key) {
    await check(group, name + ' · 起点、终点、单步', async () => {
      const input = label(name)
      await input.press('Home')
      const min = Number(await input.inputValue())
      assert.equal(await state(key), min)
      await input.press('End')
      const max = Number(await input.inputValue())
      assert.ok(max > min)
      assert.equal(await state(key), max)
      await input.press('ArrowLeft')
      assert.equal(await state(key), max - 1)
      return min + ' 至 ' + max + ' cm，向左一格后保存 ' + (max - 1) + ' cm。'
    })
  }
  async function toggle(group, key, name, value) {
    await check(group, name + (value ? ' · 开启' : ' · 关闭'), async () => {
      const control = b(name + '开关')
      assert.notEqual(await state(key + '.enabled'), value)
      await control.click()
      assert.equal(await state(key + '.enabled'), value)
      assert.equal(await control.getAttribute('aria-pressed'), String(value))
      return '开关及结构模型同步为 ' + value + '。'
    })
  }

  await selectPreset('custom')
  await reset()
  await changeTab('空间配置')
  await check('设置面板', '鼠标与键盘切换两个页签', async () => {
    await changeTab('家具与标配')
    await tab('家具与标配').press('Home')
    await assertTab('空间配置')
    await tab('空间配置').press('ArrowLeft')
    await assertTab('家具与标配')
    await changeTab('空间配置')
    return '点击、Home、方向键循环切换，选中状态同步。'
  })
  for (const size of [10, 20, 30, 40]) {
    await check('自定义面积', size + '㎡', async () => {
      await b(size + '㎡').click()
      const r = await room(), area = r.width * r.length / 10000
      assert.ok(Math.abs(area - size) < .08)
      assert.equal(await b(size + '㎡').getAttribute('aria-pressed'), 'true')
      return r.width + ' × ' + r.length + ' cm，面积 ' + area.toFixed(2) + '㎡。'
    })
  }
  for (const [caption, template, features] of [
    ['长条独卫一室户','studio',[true,true,false]], ['带厨卫+阳台套间','suite',[true,true,true]],
    ['L型大单间','lshape',[false,false,false]], ['方正单间','square',[false,false,false]],
  ]) {
    await check('自定义模板', caption, async () => {
      await b(caption).click()
      const r = await room()
      assert.equal(r.template, template)
      assert.deepEqual([r.ensuite.enabled, r.kitchenette.enabled, r.balcony.enabled], features)
      return '模板 ' + template + '，卫浴、厨台、阳台开关 ' + features.join(' / ') + '。'
    })
  }
  await numeric('空间尺寸','房间宽度','width',410)
  await numeric('空间尺寸','房间长度','length',625)
  for (const val of ['东','西','北','南']) await select('采光','窗户朝向','window.orientation',val)
  await details('门窗位置设置', true)
  for (const [key, name, width] of [['door','房门',76],['window','窗户',112]]) {
    if (key === 'window') await choose(label('房门所在墙'),'right')
    for (const side of ['left','top','right','bottom']) await select('门窗定位',name + '所在墙',key + '.wall',side)
    await numeric('门窗定位',name + '宽度',key + '.width',width)
    await slider('门窗定位',name + '位置',key + '.offset')
  }
  await details('门窗位置设置', false)
  await toggle('卫浴','ensuite','独立卫浴',true)
  await details('独立卫浴', true)
  for (const [caption,val] of [['左上','top-left'],['右上','top-right'],['右下','bottom-right'],['左下','bottom-left']]) {
    await radio('独卫位置',caption,'ensuite.corner',val)
  }
  await numeric('卫浴','独卫宽度','ensuite.width',134)
  await numeric('卫浴','独卫深度','ensuite.depth',178)
  await numeric('卫浴','独卫门宽','ensuite.doorWidth',74)
  for (const [caption,key,val] of [['横墙开门','doorSide','horizontal'],['竖墙开门','doorSide','vertical'],
    ['明卫（有窗）','hasWindow',true],['暗卫（无窗）','hasWindow',false]]) await radio('卫浴',caption,'ensuite.'+key,val)
  await details('独立卫浴', false)
  await toggle('卫浴','ensuite','独立卫浴',false)
  await toggle('厨台','kitchenette','开放厨台',true)
  await details('开放厨台', true)
  for (const side of ['top','bottom','left','right']) await select('厨台','厨台所在墙','kitchenette.wall',side)
  await numeric('厨台','厨台长度','kitchenette.length',171)
  await numeric('厨台','厨台进深','kitchenette.depth',64)
  await slider('厨台','厨台偏移','kitchenette.offset')
  await check('厨台','独立油烟机开关',async () => {
    const input = label('独立油烟机')
    await input.uncheck(); assert.equal(await state('kitchenette.hasExhaust'), false)
    await input.check(); assert.equal(await state('kitchenette.hasExhaust'), true)
    return '勾选和取消均更新排烟配置。'
  })
  await details('开放厨台', false)
  await toggle('厨台','kitchenette','开放厨台',false)
  await toggle('阳台','balcony','生活阳台',true)
  await details('生活阳台', true)
  for (const side of ['left','right','bottom','top']) await select('阳台','阳台所在墙','balcony.wall',side)
  await numeric('阳台','阳台进深','balcony.depth',117)
  await radio('阳台','开放阳台','balcony.enclosed',false)
  await radio('阳台','封闭阳台','balcony.enclosed',true)
  await details('生活阳台', false)
  await toggle('阳台','balcony','生活阳台',false)

  await changeTab('家具与标配')
  for (const [group, expected] of [['卧室',6],['办公',7],['客厅',2],['其他',2],['全部',17]]) {
    await check('家具目录',group + '分类',async () => {
      await b(group).click()
      assert.equal(await b(group).getAttribute('aria-pressed'),'true')
      assert.equal(await page.locator('.rf-catalog-row').count(), expected)
      return '显示 ' + expected + ' 款。'
    })
  }
  const products = await page.locator('.rf-catalog-row').evaluateAll(els => els.map(el=>el.getAttribute('aria-label')))
  assert.equal(products.length,17)
  const inspector = page.locator('.rf-inspector')
  for (const product of products) {
    await check('家具目录',product,async () => {
      const before = await state('items.length')
      await b(product).click()
      const r = await room(), added=r.items.at(-1)
      assert.equal(r.items.length, before + 1)
      assert.equal('添加' + added.name, product)
      assert.equal(added.name,await label('家具名称').inputValue())
      assert.equal(added.floor,1)
      await b('删除',inspector).click()
      assert.equal(await state('items.length'),before)
      return added.width + ' × ' + added.depth + ' cm，¥' + added.price + '，成功添加、选中和删除。'
    })
  }
  await b('添加橡木圆餐桌').click()
  await check('属性编辑','家具属性、归属、锁定、旋转、复制、删除',async () => {
    await label('家具名称').fill('试摆圆桌')
    await num('家具宽度',90); await num('家具深度',68); await num('家具价格',713.5)
    let item = (await room()).items[0]
    assert.deepEqual([item.name,item.width,item.depth,item.price],['试摆圆桌',90,68,713.5])
    await b('公寓标配',inspector).click()
    item = (await room()).items[0]
    assert.equal(item.ownership,'landlord')
    assert.ok(item.locked && await b('删除',inspector).isDisabled())
    await b('解锁家具',inspector).click()
    assert.equal((await room()).items[0].locked,false)
    await b('锁定家具',inspector).click()
    assert.equal((await room()).items[0].locked,true)
    await b('个人添置',inspector).click()
    item=(await room()).items[0]
    assert.equal(item.ownership,'tenant'); assert.equal(item.locked,false)
    await b('旋转',inspector).click()
    assert.equal((await room()).items[0].rotation,(item.rotation+90)%360)
    await b('复制',inspector).click()
    const copied=(await room()).items
    assert.equal(copied.length,2); assert.notEqual(copied[0].id,copied[1].id)
    await b('删除',inspector).click()
    assert.equal(await state('items.length'),1)
    return '尺寸、名称、价格、两种归属和锁定均已验证。旋转 90°，副本编号独立，删除成功。'
  })

  await selectPreset('loft35')
  await reset()
  await changeTab('空间配置')
  await check('复式设置','平层 / 复式切换保留楼层归属',async () => {
    const before=(await room()).items.map(i=>i.floor)
    await b('平层').click(); assert.equal(await state('loft.enabled'),false)
    await b('复式 LOFT').click(); assert.equal(await state('loft.enabled'),true)
    assert.deepEqual((await room()).items.map(i=>i.floor),before)
    return '折叠为平层再恢复复式，原有家具楼层归属完整。'
  })
  await details('层高与楼梯', true)
  await numeric('复式设置','一层净高','loft.firstFloorHeight',225)
  for (const side of ['left','right']) await select('复式设置','楼梯位置','loft.stairSide',side)
  await check('复式设置','移动阁楼保留楼上家具的相对位置',async () => {
    const before=await room(),shift=before.length-before.loft.mezzanineDepth
    await choose(label('阁楼位置'),'top')
    const moved=await room()
    assert.equal(moved.loft.mezzanineWall,'top')
    for (const [i,item] of before.items.entries()) {
      assert.equal(moved.items[i].x,item.x)
      assert.equal(moved.items[i].y,item.y-(item.floor===2?shift:0))
      assert.deepEqual([moved.items[i].width,moved.items[i].depth],[item.width,item.depth])
    }
    await choose(label('阁楼位置'),'bottom')
    assert.deepEqual((await room()).items,before.items)
    return '上层家具随阁楼平移 ' + shift + ' cm，底层家具原位保留。切回原侧后全部尺寸与坐标逐项相同。'
  })
  await check('复式设置','缩短房间保护楼上家具的实际尺寸',async () => {
    const before=await room()
    await num('房间长度',280)
    const shrunk=await room(),bed=shrunk.items.find(i=>i.kind==='bed')
    assert.ok(shrunk.loft.mezzanineDepth>=bed.depth && shrunk.length>=bed.depth+100)
    assert.deepEqual(shrunk.items.map(i=>[i.width,i.depth]),before.items.map(i=>[i.width,i.depth]))
    if (shrunk.length !== before.length) {
      await num('房间长度',before.length)
      // Reinstate the original depth (and all geometry) without relying on a clamped slider.
      await closeNotice()
      await importRoom({version:4,room:before})
      await closeNotice()
      await changeTab('空间配置')
      await details('层高与楼梯',true)
    }
    return '尝试设为 280 cm 时，200 cm 楼上床架尺寸保持，阁楼和挑空区仍完整容纳。'
  })
  await check('复式设置','阁楼进深与两层面积联动',async () => {
    const field=page.locator('#deck-depth')
    const old=Number(await field.inputValue())
    await field.press('ArrowLeft')
    const r=await room()
    assert.equal(r.loft.mezzanineDepth,old-1)
    const area=(r.width*r.loft.mezzanineDepth/10000).toFixed(2)
    assert.ok((await page.locator('.area-summary').innerText()).includes(area))
    return '阁楼进深从 ' + old + ' 调至 ' + (old-1) + ' cm，二层面积 ' + area + '㎡。'
  })
  await changeTab('避坑体检')
  await check('复式体检','商住提醒开关',async () => {
    const flag=label('商住两用 LOFT')
    await flag.uncheck()
    assert.equal(await state('loft.isCommercialLoft'), false)
    assert.equal(await page.locator('[data-check=loft-property]').count(),0)
    await flag.check()
    assert.equal(await state('loft.isCommercialLoft'), true)
    assert.equal(await page.locator('[data-check=loft-property]').count(),1)
    return '取消后提醒消失，恢复后再次出现。'
  })
  async function allChecks() {
    const more=page.locator('.rf-check-more')
    if (await more.getAttribute('aria-expanded') !== 'true') await more.click()
  }
  await allChecks()
  for (const [height,cls] of [[424,'fail'],[425,'warn'],[444,'warn'],[445,'pass']]) {
    await check('复式体检','二层净高 ' + (height-240) + ' cm',async () => {
      await num('总层高',height)
      const card=page.locator('[data-check=loft-headroom]')
      assert.ok(await card.evaluate((el,info)=>el.classList.contains('is-'+info),cls))
      assert.ok((await card.innerText()).includes((height-240)+' cm'))
      return '总层高 ' + height + ' − 225 − 15 = ' + (height-240) + ' cm，诊断等级 ' + cls + '。'
    })
  }
  await details('层高与楼梯', false)
  async function inspectRows(type) {
    await allChecks()
    const rows=page.locator('[data-check]')
    const ids=await rows.evaluateAll(els=>els.map(el=>el.dataset.check))
    for (const id of ids) {
      await check('体检详情',type + ' · ' + id,async () => {
        const row=page.locator('[data-check="' + id + '"]'), button=row.locator('button')
        const wasOpen=await button.getAttribute('aria-expanded')==='true'
        if (wasOpen) await button.click()
        await button.click()
        assert.ok((await row.locator('p').innerText()).length>5)
        assert.ok(await row.locator('p').isVisible())
        await button.click();assert.ok(await row.locator('p').isHidden())
        return (await row.locator('strong').innerText()) + '详情可展开、收起。'
      })
    }
    await page.locator('.rf-check-more').click()
    assert.equal(await rows.count(),4)
  }
  await radio('居住模式','情侣合住','mode','couple')
  await inspectRows('复式')
  await selectPreset('area20')
  await reset()
  await radio('居住模式','情侣合住','mode','couple')
  await inspectRows('独卫一室户')
  await radio('居住模式','居家办公','mode','wfh')
  await radio('居住模式','单人独居','mode','single')
  await check('体检','面积明细',async () => {
    await details('面积明细',true)
    assert.deepEqual((await page.locator('.rf-area-breakdown dd').allTextContents()).map(s=>s.replace(/\s/g,'')),['约27㎡','19.72㎡','16.57㎡'])
    await details('面积明细',false)
    return '建面参考 27㎡，实测套内 19.72㎡，净起居 16.57㎡，明细可收起。'
  })
  await check('决策面板','三个页签与键盘导航',async () => {
    await tab('避坑体检').press('ArrowRight'); await assertTab('租金预算')
    await tab('租金预算').press('End'); await assertTab('看房清单')
    await tab('看房清单').press('Home'); await assertTab('避坑体检')
    await changeTab('租金预算')
    return '方向键、Home、End 与点击切换均更新页签。'
  })
  for (const [name,key,val] of [['月租金','rent',3600],['同地段市场租金','marketRent',4000],
    ['押金月数','depositMonths',2],['物业费','propertyFee',97],['宽带费','broadband',65]]) {
    await numeric('租金与费用',name,'lease.'+key,val)
  }
  for (const [caption,months] of [['季付',3],['半年付',6],['月付',1]]) await radio('付款周期',caption,'lease.payMonths',months)
  await radio('水电费率','商水商电','lease.utilities','commercial')
  await radio('水电费率','民水民电','lease.utilities','residential')
  await numeric('采购预算','预算上限','budget',2200)
  await check('预算核对','综合租金、首期付款、明细、费率依据',async () => {
    const r=await room(),personal=r.items.filter(i=>i.ownership==='tenant').reduce((s,i)=>s+i.price,0)
    const format=n=>'¥'+n.toLocaleString('zh-CN')
    assert.deepEqual(await page.locator('.rf-lease-totals dd').allTextContents(),[format(3600*3+personal),format(3600+97+65+156)])
    assert.match(await page.locator('.rf-budget-balance').innerText(),/超支.*¥769/s)
    await details('家具采购明细',true); assert.equal(await page.locator('.rf-budget-items > div').count(),r.items.length)
    await details('家具采购明细',false)
    await details('估算口径与上海政策依据',true)
    assert.equal(await page.locator('.rf-source a').count(),2)
    await details('估算口径与上海政策依据',false)
    return '首期付款和月均费用与独立计算一致。添置超支 ¥769，六项明细和估算依据可展开。'
  })
  await changeTab('看房清单')
  const rows = page.locator('.rf-view-item')
  assert.equal(await rows.count(),8)
  const titles = await rows.locator('label').allTextContents()
  for (const [i,title] of titles.entries()) {
    await check('看房记录',title,async () => {
      const tick=label('核验'+title), status=label('结果'+title), note=label('备注'+title)
      await tick.check()
      assert.equal(await status.inputValue(),'pass')
      await tick.uncheck()
      assert.equal(await status.inputValue(),'')
      await choose(status,'issue')
      assert.ok(await tick.isChecked())
      if (i%2===0) await choose(status,'pass')
      await note.fill('现场记录 '+(i+1)+' '+title)
      const v=(await room()).viewing[i]
      assert.ok(v.checked && v.note.includes(title))
      assert.equal(v.status,i%2===0?'pass':'issue')
      assert.equal(await label('看房核验进度').getAttribute('value'),String(i+1))
      return '已核验 ' + (i+1) + '/8，状态和现场备注均已保存。'
    })
  }
  await check('看房记录','清单页 Markdown 下载与刷新恢复',async () => {
    const pending=page.waitForEvent('download')
    await b('导出完整看房与布局报告').click()
    const download=await pending
    assert.equal(await download.failure(),null)
    assert.ok(download.suggestedFilename().endsWith('.md'))
    const outfile=path.join(runDir,'看房记录-八项.md')
    await download.saveAs(outfile)
    const md=await fs.readFile(outfile,'utf8')
    assert.equal((md.match(/^- \[x\]/gm)||[]).length,8)
    for (const title of titles) assert.ok(md.includes(title))
    const before=await room()
    await page.reload(); await changeTab('看房清单')
    assert.deepEqual((await room()).viewing,before.viewing)
    assert.deepEqual((await room()).lease,before.lease)
    assert.equal(await label('看房核验进度').getAttribute('value'),'8')
    return '下载报告含全部八条现场记录。刷新后租约、备注及核验结果逐项一致。'
  })
  await check('布局导入','复式楼上家具尺寸经过导入与重载保持一致',async () => {
    await selectPreset('loft35')
    await reset()
    const fixture=await room()
    const desk=fixture.items.find(i=>i.floor===2 && i.kind==='desk')
    desk.width=117.5
    const expected=fixture.items.map(i=>[i.id,i.floor,i.width,i.depth,i.height,i.rotation])
    await importRoom({version:4,room:fixture})
    assert.deepEqual((await room()).items.map(i=>[i.id,i.floor,i.width,i.depth,i.height,i.rotation]),expected)
    await page.reload()
    assert.deepEqual((await room()).items.map(i=>[i.id,i.floor,i.width,i.depth,i.height,i.rotation]),expected)
    return 'JSON 导入及刷新恢复后，家具编号、楼层、三维尺寸、朝向完全一致，包括 117.5 cm 实测桌宽。'
  })
}
