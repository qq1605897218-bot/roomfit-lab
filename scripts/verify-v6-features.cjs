const assert = require('node:assert/strict')
const { PNG } = require('pngjs')

// Rasterize the displayed scene itself, excluding floating UI that can change
// independently. Comparing pixels catches missing and completely occluded meshes.
async function snapshot(scene) {
  const data = await scene.evaluate(async svg => {
    const copy = svg.cloneNode(true)
    const { width, height } = svg.getBoundingClientRect()
    copy.setAttribute('width', String(Math.round(width)))
    copy.setAttribute('height', String(Math.round(height)))
    const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })
    const source = URL.createObjectURL(blob)
    try {
      const image = new Image()
      image.src = source
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d').drawImage(image, 0, 0)
      return canvas.toDataURL().split(',')[1]
    } finally {
      URL.revokeObjectURL(source)
    }
  })
  return PNG.sync.read(Buffer.from(data, 'base64'))
}

function changedPixels(before, after) {
  assert.equal(before.width, after.width)
  assert.equal(before.height, after.height)
  let count = 0
  for (let i = 0; i < before.data.length; i += 4) {
    if ([0, 1, 2, 3].some(offset => Math.abs(before.data[i + offset] - after.data[i + offset]) > 8)) count++
  }
  assert.ok(count > 6, '切换设施后画面变化不足：' + count + ' 像素')
  return count
}

module.exports = async function verifyFeatures({ page, b, check, select }) {
  const strip = page.getByRole('group', { name: '房型特征', exact: true })
  const choose = async name => {
    const chip = b(name, strip)
    await chip.click()
    assert.equal(await chip.getAttribute('aria-pressed'), 'true')
  }
  const room = () => page.evaluate(() => {
    const ws = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v6'))
    return ws.rooms[ws.active]
  })
  const load = async (version, data) => {
    await page.getByLabel('导入 JSON 方案').setInputFiles({
      name: '房型验证.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ version, room: data })),
    })
    await page.waitForFunction(name => {
      const ws = JSON.parse(localStorage.getItem('roomfit-lab.workspace.v6'))
      return ws.rooms[ws.active].name === name
    }, data.name)
    return room()
  }
  await check('五个预设及八枚房型快捷键', async () => {
    for (const [id, enabled, stove] of [
      ['area10', false, 'none'], ['area20', true, 'induction'], ['area30', true, 'gas'],
      ['loft35', true, 'gas'], ['custom', false, 'none'],
    ]) {
      await select(id)
      const current = await room()
      assert.equal(current.ensuite.enabled, enabled)
      if (enabled) assert.equal(current.ensuite.wetDrySeparated, true)
      assert.equal(current.kitchenette.stoveType, stove)
      assert.equal(current.kitchenette.enabled, stove !== 'none')
    }
    assert.deepEqual(await strip.getByRole('button').allInnerTexts(),
      ['平层', '复式', '干湿分离', '普通独卫', '无独卫', '明火灶台', '电磁炉', '无灶台'])
    await choose('复式')
    assert.equal((await room()).loft.enabled, true)
    await choose('平层')
    assert.equal((await room()).loft.enabled, false)
    return '20㎡ 为电磁炉，30㎡、35㎡ 为明火，三者默认干湿分离。10㎡ 与自定义默认无灶台。'
  })
  await check('v1–v5 房型导入补全与 v6 往返读取', async () => {
    await select('area30')
    const old = await room()
    delete old.ensuite.wetDrySeparated
    delete old.kitchenette.stoveType
    for (let version = 1; version <= 5; version++) {
      const input = { ...old, name: '旧版房型 ' + version }
      if (version === 1) {
        delete input.ensuite
        delete input.kitchenette
        delete input.loft
      }
      const restored = await load(version, input)
      assert.equal(restored.kitchenette.stoveType, version === 1 ? 'none' : 'gas')
      assert.equal(restored.ensuite.enabled, version !== 1)
      if (restored.ensuite.enabled) assert.equal(restored.ensuite.wetDrySeparated, true)
    }
    const imported = await load(6, { ...old, name: 'v6 普通独卫电磁炉',
      ensuite: { ...old.ensuite, wetDrySeparated: false },
      kitchenette: { ...old.kitchenette, stoveType: 'induction' } })
    assert.equal(imported.ensuite.wetDrySeparated, false)
    assert.equal(imported.kitchenette.stoveType, 'induction')
    return '用实际文件输入导入六个版本，核对旧版缺失字段、无设施房型以及 v6 的显式选择。'
  })
  // Align the bathroom door with the free-roam center so its shower partition
  // can be inspected through the opening; keep the opposite counter unobstructed.
  const base = await room()
  await load(6, { ...base, name: '三视图设施核对', presetId: 'custom', template: 'square',
    width: 600, length: 440, items: [], loft: { ...base.loft, enabled: false },
    balcony: { ...base.balcony, enabled: false },
    window: { ...base.window, wall: 'top', offset: 230, width: 140 },
    ensuite: { ...base.ensuite, corner: 'bottom-left', width: 120, depth: 260, doorSide: 'vertical', doorWidth: 85 },
    kitchenette: { ...base.kitchenette, enabled: true, stoveType: 'gas', wall: 'right', length: 200, depth: 60, offset: 118 },
  })
  const angle = async degrees => {
    const slider = page.getByRole('slider', { name: '360° 环顾' })
    const box = await slider.boundingBox()
    await slider.click({ position: { x: Math.round((degrees + 180) / 360 * box.width), y: box.height / 2 } })
  }
  for (const [label, sceneSelector, attr] of [
    ['2D 平面', 'svg[aria-label="二维家具平面布局图"]', 'data-fixture'],
    ['3D 空间', 'svg[data-view=iso]', 'data-surface'],
    ['第一视角', 'svg[data-view=first-person]', 'data-surface'],
  ]) await check(label + '的玻璃隔断、双眼明火灶和电磁炉', async () => {
    await choose('干湿分离')
    await choose('明火灶台')
    await b(label).click()
    const scene = page.locator(sceneSelector)
    const parts = value => scene.locator('[' + attr + '="' + value + '"]')
    if (label === '第一视角') await angle(-117)
    assert.ok(await parts('shower-partition').count(), '未绘制玻璃隔断')
    const wet = await snapshot(scene)
    await choose('普通独卫')
    assert.equal(await parts('shower-partition').count(), 0)
    const dryDiff = changedPixels(wet, await snapshot(scene))
    await choose('无独卫')
    assert.equal((await room()).ensuite.enabled, false)
    assert.equal(await parts('shower-partition').count(), 0)
    await choose('干湿分离')
    if (label === '第一视角') await angle(106)
    assert.ok(await parts('gas').count(), '未绘制双眼明火灶')
    assert.ok(await parts('range-hood').count(), '未绘制油烟机')
    const gas = await snapshot(scene)
    await choose('电磁炉')
    assert.equal(await parts('gas').count(), 0)
    assert.ok(await parts('induction').count())
    const induction = await snapshot(scene)
    const stoveDiff = changedPixels(gas, induction)
    await choose('无灶台')
    const absent = await room()
    assert.equal(absent.kitchenette.enabled, false)
    assert.equal(absent.kitchenette.stoveType, 'none')
    assert.equal(await parts('induction').count(), 0)
    assert.equal(await parts('range-hood').count(), 0)
    const noneDiff = changedPixels(induction, await snapshot(scene))
    return '独卫隔断切换改变 ' + dryDiff + ' 像素，双眼明火改为电磁炉改变 ' + stoveDiff + ' 像素，移除厨台改变 ' + noneDiff + ' 像素。'
  })
  await check('卫浴与三种灶台的避坑体检、固定设施开关同步', async () => {
    const nav = page.locator('.mini-tabbar')
    for (const [bath, stove, wetMessage, cookMessage] of [
      ['干湿分离', '明火灶台', /独卫干湿分离，洗浴防潮体验佳/, /双眼明火灶需保持床品远离火源/],
      ['普通独卫', '电磁炉', /非干湿分离独卫，洗澡易溅湿马桶与地面，建议加装浴帘和挡水条/, /电磁炉使用平底锅具/],
      ['无独卫', '无灶台', null, /外卖和外出就餐成本/],
    ]) {
      await choose(bath)
      await choose(stove)
      await b('避坑', nav).click()
      await b(/查看全部.*项体检/).click()
      const wet = page.locator('[data-check="wet-dry"]')
      if (wetMessage) {
        await wet.getByRole('button').click()
        assert.match(await wet.innerText(), wetMessage)
      } else assert.equal(await wet.count(), 0)
      const cooking = page.locator('[data-check="cooking"]')
      await cooking.getByRole('button').click()
      assert.match(await cooking.innerText(), cookMessage)
      await b('返回画布').click()
    }
    await b('空间', nav).click()
    await b('开放厨台开关').click()
    await b('独立卫浴开关').click()
    await b('返回画布').click()
    assert.equal(await b('电磁炉', strip).getAttribute('aria-pressed'), 'true')
    assert.equal(await b('普通独卫', strip).getAttribute('aria-pressed'), 'true')
    return '展开并核对干湿分离、普通独卫、无独卫及三款灶台体检；空间页开关同步回写快捷选择。'
  })
}
