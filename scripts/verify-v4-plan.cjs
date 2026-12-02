const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function verifyPlan({ page, check, room, selectPreset, b, tab, num, importRoom, runDir }) {
  const plan = page.locator('.drawing svg[data-floor]')
  const toolbar = page.getByRole('toolbar', { name: '所选家具快捷操作' })
  const levelButton = floor => b(floor === 1 ? '1F 一层' : '2F 二层阁楼')
  const itemById = async id => (await room()).items.find(item => item.id === id)
  const shape = id => plan.locator('[data-item-id="' + id + '"]')
  const feature = name => plan.locator('[data-loft-feature="' + name + '"]')
  const field = name => page.getByLabel(name, { exact: true })
  const section = name => page.locator('[data-check="' + name + '"]')
  const saved = { width: 1440, height: 900 }
  const report = (name, fn) => check('二维与复式', name, fn)
  async function openDetails(details) {
    if (!await details.evaluate(el => el.open)) await details.locator('summary').click()
  }
  async function expandChecks() {
    const more = page.locator('.rf-check-more')
    if (await more.getAttribute('aria-expanded') === 'false') await more.click()
  }
  async function readCheck(key, level) {
    const row = section(key)
    assert.ok((await row.getAttribute('class')).includes('is-' + level), key + ' 应为 ' + level)
    const btn = row.getByRole('button')
    if (await btn.getAttribute('aria-expanded') !== 'true') await btn.click()
    return row.locator('.rf-check-detail').innerText()
  }
  async function setFloor(floor) {
    await levelButton(floor).click()
    assert.equal(await plan.getAttribute('data-floor'), String(floor))
    assert.equal(await levelButton(floor).getAttribute('aria-pressed'), 'true')
  }
  async function centerCanvas() {
    await page.locator('.stage-clip').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  }
  // Choose an actual exposed hit target. Stock monitors and selection bars may cover the centre of a desk.
  async function hitPoint(item) {
    await centerCanvas()
    const point = await shape(item.id).evaluate(el => {
      const r = el.getBoundingClientRect()
      for (const y of [.5, .25, .75, .14, .86, .35, .65]) {
        for (const x of [.5, .22, .78, .1, .9, .35, .65]) {
          const px = r.x + r.width * x, py = r.y + r.height * y
          const hit = document.elementFromPoint(px, py)
          if (hit && el.contains(hit)) return { x: px, y: py }
        }
      }
    })
    assert.ok(point, '找不到可直接点击的家具位置 ' + item.name)
    return point
  }
  async function drag(item, dx, dy, touch = false) {
    const start = await hitPoint(item)
    const delta = await plan.evaluate((el, offset) => {
      const m = el.getScreenCTM()
      return { x: m.a * offset[0] + m.c * offset[1], y: m.b * offset[0] + m.d * offset[1] }
    }, [dx, dy])
    const end = { x: start.x + delta.x, y: start.y + delta.y }
    if (touch) {
      const cdp = await page.context().newCDPSession(page)
      try {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
        for (let step = 1; step <= 6; step++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
            x: start.x + delta.x * step / 6, y: start.y + delta.y * step / 6,
          }] })
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } finally {
        await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
        await cdp.detach()
      }
    } else {
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 8 })
      await page.mouse.up()
    }
    assert.equal(await shape(item.id).getAttribute('aria-pressed'), 'true')
    return itemById(item.id)
  }

  await selectPreset('loft35')
  await b('2D 平面').click()
  const baseline = await room()
  const floor1Area = baseline.width * baseline.length / 10000
  const floor2Area = baseline.width * baseline.loft.mezzanineDepth / 10000
  await report('360 × 560 cm、4.2 m 挑高及两层面积', async () => {
    assert.deepEqual([baseline.width, baseline.length, baseline.loft.totalHeight], [360, 560, 420])
    const shown = await page.locator('.area-summary').innerText()
    for (const n of [floor1Area, floor2Area, floor1Area + floor2Area]) assert.ok(shown.includes(n.toFixed(2)))
    return '1F ' + floor1Area.toFixed(2) + '㎡ + 2F ' + floor2Area.toFixed(2) + '㎡ = ' + (floor1Area + floor2Area).toFixed(2) + '㎡'
  })
  const stairRun = {}
  for (const floor of [1, 2]) {
    await report(floor + 'F 建筑图层、楼梯方向和可选家具', async () => {
      await setFloor(floor)
      const ids = await plan.locator('[data-item-id]').evaluateAll(els => els.map(el => el.dataset.itemId))
      assert.deepEqual(ids.sort(), baseline.items.filter(i => i.floor === floor).map(i => i.id).sort())
      assert.equal(await plan.locator('[data-ensuite="plan"]').count(), floor === 1 ? 1 : 0)
      assert.equal(await plan.locator('[data-kitchenette="plan"]').count(), floor === 1 ? 1 : 0)
      assert.equal(await plan.locator('[data-fixture="entry-door"]').count(), floor === 1 ? 1 : 0)
      const stairs = feature('stairs')
      assert.equal(await stairs.getByText('UP', { exact: true }).count(), 1)
      const treads = await stairs.locator(':scope > g > rect').count()
      assert.ok(treads >= 10)
      const rect = await stairs.locator(':scope > rect').evaluate(el => ({
        x: el.x.baseVal.value, y: el.y.baseVal.value, width: el.width.baseVal.value, height: el.height.baseVal.value,
      }))
      if (floor === 1) {
        Object.assign(stairRun, rect)
        assert.ok((await feature('projection').textContent()).includes('2F 阁楼投影区'))
      } else {
        assert.deepEqual(stairRun, rect)
        assert.ok((await feature('void').textContent()).includes('4.2 m 落地窗'))
        assert.ok(await feature('glass-rail').locator('rect').count() > 1)
        assert.ok((await feature('landing').textContent()).includes('楼梯口'))
      }
      await page.locator('.artboard').screenshot({ path: path.join(runDir, '复式平面-' + floor + 'F.png') })
      return ids.length + ' 件本层家具；' + treads + ' 级木楼梯；' + (floor === 1 ? '厨卫、入户及阁楼投影' : '挑空、玻璃栏杆与上层平台')
    })
  }

  await report('显示网格、活动净空及窗向北针', async () => {
    await setFloor(2)
    const grid = b('显示网格'), zone = b('显示活动净空区')
    if (await grid.getAttribute('aria-pressed') === 'true') await grid.click()
    const oak = await plan.locator('polygon[fill*="-oak"]').count()
    assert.equal(oak, 1)
    const overlay = plan.locator('polygon[fill*="-major"]')
    assert.equal(await overlay.count(), 0)
    await grid.click(); assert.equal(await overlay.count(), 1)
    await grid.click(); assert.equal(await overlay.count(), 0)
    if (await zone.getAttribute('aria-pressed') === 'true') await zone.click()
    const clearanceBoxes = plan.locator('rect[stroke-dasharray="4 3"]')
    assert.equal(await clearanceBoxes.count(), 0)
    await zone.click(); assert.ok(await clearanceBoxes.count() > 0)
    await zone.click(); assert.equal(await clearanceBoxes.count(), 0)
    assert.equal(await page.locator('.legend-zone').count(), 0)
    const north = page.locator('.north-mark svg')
    const before = await north.getAttribute('style')
    await field('窗户朝向').selectOption('东')
    assert.notEqual(await north.getAttribute('style'), before)
    await field('窗户朝向').selectOption(baseline.window.orientation)
    assert.equal(await north.getAttribute('style'), before)
    return '关闭网格保留橡木地板；活动区和图例同步；朝东、朝南北针随动'
  })
  await report('选择、平移、连续缩放及适应画布', async () => {
    const initialBox = await plan.getAttribute('viewBox')
    await b('平移画布').click(); await centerCanvas()
    const bounds = await plan.boundingBox()
    const start = { x: bounds.x + bounds.width * .35, y: bounds.y + bounds.height * .45 }
    await page.mouse.move(start.x, start.y); await page.mouse.down()
    await page.mouse.move(start.x + 52, start.y + 29, {steps: 4}); await page.mouse.up()
    assert.ok((await page.locator('.drawing').getAttribute('style')).includes('52px'))
    for (let i = 0; i < 6; i++) await b('放大').click()
    assert.ok(await b('放大').isDisabled())
    assert.equal(await page.locator('.zoom-value').innerText(), '250%')
    for (let i = 0; i < 8; i++) await b('缩小').click()
    assert.ok(await b('缩小').isDisabled())
    assert.equal(await page.locator('.zoom-value').innerText(), '50%')
    await b('适应画布').click()
    assert.equal(await plan.getAttribute('viewBox'), initialBox)
    assert.ok((await page.locator('.drawing').getAttribute('style')).includes('0px, 0px'))
    await b('选择家具').click()
    assert.equal(await b('选择家具').getAttribute('aria-pressed'), 'true')
    return '真实平移 52 × 29 px；50% 和 250% 限位；复位回到 100% 原始构图'
  })

  for (const mobile of [false, true]) {
    await page.setViewportSize(mobile ? {width: 390, height: 844} : saved)
    for (const floor of [1,2]) {
      await report((mobile ? '390×844 触屏' : '1440×900 鼠标') + ' · ' + floor + 'F 家具全流程', async () => {
        await setFloor(floor)
        const current = await room()
        const existing = current.items.find(i => i.floor === floor && i.kind === (floor === 1 ? 'sofa' : 'desk'))
        const moved = await drag(existing, floor === 1 ? 20 : -20, floor === 1 ? 15 : -15, mobile)
        assert.notDeepEqual([moved.x, moved.y], [existing.x, existing.y])
        await tab('家具与标配').click()
        await b('添加床头柜').click()
        const added = (await room()).items.at(-1)
        assert.equal(added.floor, floor); assert.equal(added.kind, 'nightstand')
        const movedNew = await drag(added, added.x > 60 ? -20 : 20, 5, mobile)
        assert.notEqual(movedNew.x, added.x)
        await b('旋转 90°', toolbar).click()
        assert.equal((await itemById(added.id)).rotation, 90)
        await page.keyboard.press('r')
        const rotated = await itemById(added.id)
        assert.equal(rotated.rotation, 180)
        const right = rotated.x + 5 <= baseline.width - added.width
        await page.keyboard.press(right ? 'ArrowRight' : 'ArrowLeft')
        assert.equal((await itemById(added.id)).x, rotated.x + (right ? 5 : -5))
        await b('复制', toolbar).click()
        const copy = (await room()).items.at(-1)
        assert.notEqual(copy.id, added.id); assert.equal(copy.floor, floor); assert.equal(copy.rotation, 180)
        await page.keyboard.press('Delete')
        assert.equal(await itemById(copy.id), undefined)
        const hit = await hitPoint(await itemById(added.id))
        await page.mouse.click(hit.x, hit.y)
        await b('删除', toolbar).click()
        assert.equal(await itemById(added.id), undefined)
        assert.equal((await room()).items.length, current.items.length)
        return '既有及新添家具实际拖动；按钮/R 旋转、方向键 5 cm、复制、按钮/Delete 删除；楼层与件数核对'
      })
    }
  }
  await page.setViewportSize(saved)
  await tab('空间配置').click()
  await report('阁楼拖出挑空、首层拖出外墙的边界约束', async () => {
    for (const floor of [1, 2]) {
      await setFloor(floor)
      const item = (await room()).items.find(i => i.floor === floor && i.kind === (floor === 1 ? 'sofa' : 'desk'))
      const edge = baseline.length - baseline.loft.mezzanineDepth
      const moved = floor === 1
        ? await drag(item, -item.x - 12, 0)
        : await drag(item, 0, edge - item.y - 30)
      assert.equal(floor === 1 ? moved.x : moved.y, floor === 1 ? 0 : edge)
    }
    return '向左越墙被约束到 x=0；向挑空拖拽被约束在阁楼边界'
  })

  await tab('避坑体检').click()
  await expandChecks()
  await openDetails(page.locator('.loft-details'))
  for (const [height, level, word] of [[184,'fail','实测梁下净高'], [185,'warn','低矮床架'], [204,'warn','低矮床架'], [205,'pass','站立活动不压头']]) {
    await report('二层净高 ' + height + ' cm 临界诊断', async () => {
      await num('总层高', baseline.loft.firstFloorHeight + 15 + height)
      assert.equal(await page.locator('.headroom-output strong').innerText(), height + ' cm')
      const detail = await readCheck('loft-headroom', level)
      assert.ok(detail.includes(word))
      return detail
    })
  }
  await report('商住属性与签约提醒联动', async () => {
    assert.ok((await readCheck('loft-property','warn')).includes('居住证'))
    const property = field('商住两用 LOFT')
    await property.uncheck()
    assert.equal(await section('loft-property').count(), 0)
    await property.check()
    assert.ok((await readCheck('loft-property','warn')).includes('物业费'))
    return '关闭后移除提醒，开启后恢复商水商电、居住证、物业费核验'
  })

  const sample = baseline.items.find(i => i.kind === 'dining')
  const fixture = (id, floor, x, y) => ({...sample, id, name: '测试家具' + id, floor, x, y, width: 34, depth: 34})
  const baselineFixture = async items => {
    await importRoom({app:'RoomFit Lab', version:4, room:{ ...baseline, items }})
    await page.waitForFunction(expected => {
      const current = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v4'))
      const actual = current.rooms[current.active].items.map(i => [i.id, i.floor, i.x, i.y])
      return JSON.stringify(actual) === JSON.stringify(expected)
    }, items.map(i => [i.id, i.floor, i.x, i.y]))
    await expandChecks()
  }
  await report('同一坐标跨层与同层碰撞对照', async () => {
    for (const floor of [2,1]) {
      const lower = fixture('A',1,153,320), upper = fixture('B',floor,153,320)
      await baselineFixture([lower,upper])
      const level = floor === 1 ? 'fail' : 'pass'
      await readCheck('collision',level)
      const containsConflict = await shape(lower.id).locator('rect[stroke="#C94A3F"]').count()
      assert.equal(containsConflict,floor===1?1:0)
    }
    return '同一水平位置在两层通过，同层立即显示风险和红色家具描边'
  })
  for (const [name, floor, y] of [
    ['首层起步区',1,4],
    ['首层梯段',1,stairRun.y + 8],
    ['二层到达平台',2,baseline.length - baseline.loft.mezzanineDepth + 8],
  ]) {
    await report(name + '占用和解除', async () => {
      const obstacle = fixture('S',floor,stairRun.x + 12,y)
      await baselineFixture([obstacle])
      await setFloor(floor)
      assert.ok((await readCheck('loft-stair','fail')).includes(obstacle.name))
      const moved = await drag(obstacle,-110,0)
      assert.ok(moved.x < stairRun.x)
      await readCheck('loft-stair','pass')
      return '导入区内家具触发风险，实际移出后楼梯通行恢复通过'
    })
  }
  await report('平层、复式往返及刷新保留楼层归属', async () => {
    await baselineFixture(baseline.items)
    await b('平层').click()
    assert.equal(await levelButton(2).count(),0)
    assert.equal(await plan.locator('[data-item-id]').count(),baseline.items.length)
    await page.reload()
    await b('2D 平面').click()
    assert.equal((await room()).loft.enabled,false)
    await b('复式 LOFT').click()
    await setFloor(2)
    assert.deepEqual((await room()).items.map(i => [i.id,i.floor]),baseline.items.map(i => [i.id,i.floor]))
    assert.equal(await plan.locator('[data-item-id]').count(),baseline.items.filter(i=>i.floor===2).length)
    return '平层显示全部家具；刷新后恢复复式，原有楼层和家具 ID 均保留'
  })
}
