const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function verifyStructure({ page, b, t, check, room, selectPreset, selectValue, plan, iso, num, pressed, runDir }) {
  const names = { ensuite: '独立卫浴', kitchenette: '开放厨台', balcony: '生活阳台' }
  const wallNames = { top: '上侧墙面', right: '右侧墙面', bottom: '下侧墙面', left: '左侧墙面' }
  const getField = label => page.getByLabel(label, { exact: true })
  const view = mode => b(mode === 'plan' ? '2D 平面布局' : '3D 等轴视角').click()
  const state = async (group, key) => group ? (await room())[group][key] : (await room())[key]
  const svgOf = mode => mode === 'plan' ? plan : iso

  async function number(group, label, parent, key, value) {
    await check(group, label, async () => {
      await num(label, value)
      assert.equal(await state(parent, key), value)
      return '输入 ' + value + '，状态与字段值一致。'
    })
  }
  async function details(label, open) {
    await check('结构参数', label + (open ? ' · 展开' : ' · 收起'), async () => {
      const summary = page.locator('summary').filter({ hasText: label })
      const el = summary.locator('..')
      if (await el.evaluate(d => d.open) === open) await summary.click()
      await summary.click()
      assert.equal(await el.evaluate(d => d.open), open)
      return open ? '已通过鼠标展开参数。' : '已通过鼠标折叠参数。'
    })
  }
  async function toggleModule(key, enabled) {
    const name = names[key]
    await check('结构开关', name + (enabled ? ' · 开启' : ' · 关闭'), async () => {
      const button = b(name + '开关')
      assert.notEqual(await state(key, 'enabled'), enabled)
      await button.click()
      await pressed(button, enabled)
      assert.equal(await state(key, 'enabled'), enabled)
      for (const mode of ['plan', 'iso']) {
        await view(mode)
        assert.equal(await svgOf(mode).locator('[data-' + key + '=' + mode + ']').count(), Number(enabled))
      }
      await view('plan')
      return enabled ? '两种 SVG 均新增结构。' : '两种 SVG 均移除结构。'
    })
  }
  async function chooseWalls(group, label, key) {
    for (const [wall, caption] of Object.entries(wallNames)) {
      await check(group, label + ' · ' + caption, async () => {
        await selectValue(getField(label), wall)
        assert.equal(await state(key, 'wall'), wall)
        const offset = (await room())[key].offset
        return '已选' + caption + (offset === undefined ? '。' : '，沿墙起点 ' + offset + ' cm。')
      })
    }
  }
  async function slider(group, label, parent, key) {
    await check(group, label + ' · 两端与单步', async () => {
      const field = getField(label)
      await field.press('Home')
      const low = Number(await field.inputValue())
      assert.equal(await state(parent, key), low)
      await field.press('End')
      const high = Number(await field.inputValue())
      assert.equal(await state(parent, key), high)
      assert.ok(high > low)
      await field.press('ArrowLeft')
      assert.equal(await state(parent, key), high - Number(await field.getAttribute('step') || 1))
      return '真实键盘操作覆盖 ' + low + ' 至 ' + high + ' cm，以及一个刻度的位移。'
    })
  }
  async function option(group, label, parent, key, expected) {
    await check(group, label, async () => {
      await b(label).click()
      await pressed(b(label))
      assert.equal(await state(parent, key), expected)
      return '选中状态与保存值 ' + expected + ' 一致。'
    })
  }

  await selectPreset('custom')
  await b('重置当前房型').click()
  await view('plan')
  for (const area of [10,20,30,40]) {
    await check('自定义面积', area + '㎡', async () => {
      await b(area + '㎡').click()
      const r = await room()
      const actual = r.width * r.length / 10000
      assert.ok(Math.abs(actual - area) < .07)
      assert.equal(Number(await getField('房间宽度').inputValue()), r.width)
      assert.equal(Number(await getField('房间长度').inputValue()), r.length)
      return r.width + ' × ' + r.length + ' cm，实测 ' + actual.toFixed(2) + '㎡。'
    })
  }
  for (const [template, name, modules] of [
    ['square','方正单间',[false,false,false]],
    ['studio','长条独卫一室户',[true,true,false]],
    ['suite','带厨卫+阳台套间',[true,true,true]],
    ['lshape','L型大单间',[false,false,false]],
  ]) {
    await check('自定义模板', name, async () => {
      await b(name).click()
      await pressed(b(name))
      const r = await room()
      assert.equal(r.template, template)
      for (const [i,key] of Object.keys(names).entries()) {
        assert.equal(r[key].enabled, modules[i])
        assert.equal(await plan.locator('[data-' + key + '=plan]').count(), +modules[i])
      }
      const vertices = await plan.locator('defs clipPath polygon').evaluate(el => [...el.points].map(p => [p.x,p.y]))
      assert.equal(vertices.length, template === 'lshape' ? 6 : 4)
      if (template === 'lshape') {
        assert.deepEqual(vertices.slice(1,4), [
          [r.width - Math.round(r.width * .3), 0],
          [r.width - Math.round(r.width * .3), Math.round(r.length * .25)],
          [r.width, Math.round(r.length * .25)],
        ])
      }
      await view('iso')
      assert.equal(await iso.locator('defs clipPath polygon').evaluate(el => el.points.length), vertices.length)
      for (const [i,key] of Object.keys(names).entries()) {
        assert.equal(await iso.locator('[data-' + key + '=iso]').count(), +modules[i])
      }
      await view('plan')
      return vertices.length + ' 个房型轮廓顶点，结构开关及两种图纸中的实体一致。'
    })
  }
  await check('L 型墙面','门窗避让右上缺口', async () => {
    const details = page.locator('details').filter({has:page.locator('summary').filter({hasText:'门窗位置设置'})})
    if (!await details.evaluate(d => d.open)) await details.locator('summary').click()
    await selectValue(getField('房门所在墙'), 'right')
    await getField('房门位置').press('Home')
    await selectValue(getField('窗户所在墙'), 'top')
    await getField('窗户位置').press('End')
    const r = await room()
    assert.equal(r.door.wall,'right')
    assert.ok(r.door.offset >= Math.round(r.length * .25))
    assert.equal(r.window.wall,'top')
    assert.ok(r.window.offset + r.window.width <= r.width - Math.round(r.width * .3))
    await details.locator('summary').click()
    return '右侧入户门、上侧采光窗在滑轨端点均完整落于实墙。'
  })
  await b('方正单间').click()
  await number('房间参数','房间宽度',null,'width',410)
  await number('房间参数','房间长度',null,'length',625)
  for (const direction of ['东','西','北','南']) {
    await check('窗户朝向','朝' + direction,async () => {
      await selectValue(getField('窗户朝向'), direction)
      assert.equal(await state('window','orientation'),direction)
      return '窗户朝' + direction + '，图纸指北针角度 ' + await t('.north-mark svg').evaluate(el => el.style.transform) + '。'
    })
  }
  await details('门窗位置设置',true)
  for (const [key,label,width] of [['door','房门',76],['window','窗户',112]]) {
    if (key === 'window') await selectValue(getField('房门所在墙'), 'right')
    await chooseWalls('门窗定位',label + '所在墙',key)
    await number('门窗定位',label + '宽度',key,'width',width)
    await slider('门窗定位',label + '位置',key,'offset')
  }
  await details('门窗位置设置',false)

  await toggleModule('ensuite',true)
  await details('独卫参数',true)
  for (const [label,corner] of [['左上','top-left'],['右上','top-right'],['左下','bottom-left'],['右下','bottom-right']]) {
    await option('独卫角落',label,'ensuite','corner',corner)
  }
  await number('独卫参数','独卫宽度','ensuite','width',134)
  await number('独卫参数','独卫深度','ensuite','depth',178)
  await option('独卫门洞','横墙开门','ensuite','doorSide','horizontal')
  await option('独卫门洞','竖墙开门','ensuite','doorSide','vertical')
  await number('独卫门洞','独卫门宽','ensuite','doorWidth',74)
  for (const [label,yes] of [['明卫（有窗）',true],['暗卫（无窗）',false]]) {
    await option('独卫通风',label,'ensuite','hasWindow',yes)
    assert.equal(await plan.locator('[data-fixture=bathroom-window]').count(), Number(yes))
  }
  await details('独卫参数',false)
  await toggleModule('ensuite',false)
  await toggleModule('kitchenette',true)
  await details('厨台参数',true)
  await chooseWalls('厨台位置','厨台所在墙','kitchenette')
  await number('厨台尺寸','厨台长度','kitchenette','length',171)
  await number('厨台尺寸','厨台进深','kitchenette','depth',64)
  await slider('厨台位置','厨台偏移','kitchenette','offset')
  await check('开放厨台','电磁炉、水槽、洗衣机位与活动净宽', async () => {
    const drawing = plan.locator('[data-kitchenette=plan]')
    for (const fixture of ['induction','kitchen-sink','washer-slot']) assert.equal(await drawing.locator('[data-fixture='+fixture+']').count(),1)
    assert.equal(await drawing.locator('[data-fixture=induction] circle').count(),4)
    assert.equal(await drawing.locator('rect[height="60"][stroke-dasharray]').count(),1)
    return '台面四道炉圈、不锈钢水槽、台下机位与 60 cm 虚线备餐区均已绘制。'
  })
  for (const enabled of [false,true]) {
    await check('厨台排烟','独立油烟机 · ' + (enabled ? '开启':'关闭'), async () => {
      const checkbox = getField('独立油烟机')
      assert.notEqual(await checkbox.isChecked(),enabled)
      await checkbox.click()
      assert.equal(await state('kitchenette','hasExhaust'),enabled)
      await view('iso')
      assert.equal(await iso.locator('[data-fixture=range-hood]').count(),Number(enabled))
      await view('plan')
      return enabled ? '排烟罩与风管出现在等轴图中。' : '等轴视图已移除油烟机。'
    })
  }
  await details('厨台参数',false)
  await toggleModule('kitchenette',false)
  await toggleModule('balcony',true)
  await details('阳台参数',true)
  await chooseWalls('阳台位置','阳台所在墙','balcony')
  await number('阳台参数','阳台进深','balcony','depth',117)
  await option('阳台围护','开放阳台','balcony','enclosed',false)
  await option('阳台围护','封闭阳台','balcony','enclosed',true)
  await details('阳台参数',false)
  await toggleModule('balcony',false)

  const rentTab = page.getByRole('tab',{name:'租金与添置',exact:true})
  await rentTab.click()
  await number('添置预算','预算上限',null,'budget',6470)
  await page.getByRole('tab',{name:'空间避坑',exact:true}).click()
  await b('重置当前房型').click()
  await selectPreset('area30')
  if (await b('关闭提示').isVisible()) await b('关闭提示').click()
  await check('SVG 图纸','阳台套间三组固定设施、标配锁定与截图', async () => {
    const r = await room()
    const count = r.items.filter(i => i.locked && i.ownership === 'landlord').length
    assert.ok(count > 0)
    for (const mode of ['plan','iso']) {
      await view(mode)
      const svg = svgOf(mode)
      assert.equal(await svg.locator('[data-ownership=landlord][data-locked=true]').count(),count)
      assert.equal(await svg.locator('[data-fixture=sliding-glass]').count(),1)
      for (const key of Object.keys(names)) assert.equal(await svg.locator('[data-' + key + '=' + mode + ']').count(),1)
      assert.ok(!/NaN|Infinity/.test(await svg.innerHTML()))
      await t('.artboard').screenshot({path:path.join(runDir,mode + '-architecture.png')})
    }
    return '两张画布实截；卫浴、开放厨台、阳台玻璃与 ' + count + ' 枚标配锁定标识均已验证。'
  })
  await selectPreset('area20')
  await b('重置当前房型').click()
  await view('plan')
}
