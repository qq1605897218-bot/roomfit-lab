const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')

const close = (a, b, tolerance = .001) => assert.ok(Math.abs(a - b) < tolerance, a + ' ≠ ' + b)
const box = svg => svg.evaluate(el => {
  const { x, y, width, height } = el.viewBox.baseVal
  return { x, y, width, height }
})
const worldAt = (svg, point) => svg.evaluate((el, point) => {
  const p = new DOMPoint(point.x, point.y).matrixTransform(el.getScreenCTM().inverse())
  return { x: p.x, y: p.y, scale: el.getScreenCTM().a }
}, point)

async function stage({ page, b, check, nav, select, room }) {
  for (const view of ['2D 平面', '3D 空间']) {
    await b(view).click()
    const svg = page.locator('.drawing > svg')
    const zoom = page.locator('.zoom-value')
    await check(view + ' · 缩放按钮两端与适应画布', async () => {
      const fit = await box(svg)
      for (let percent = 125; percent <= 350; percent += 25) {
        await b('放大').click()
        assert.equal(await zoom.innerText(), percent + '%')
        const actual = await box(svg)
        close(actual.width, fit.width * 100 / percent)
        close(actual.height, fit.height * 100 / percent)
      }
      assert.ok(await b('放大').isDisabled())
      for (let percent = 325; percent >= 50; percent -= 25) {
        await b('缩小').click()
        assert.equal(await zoom.innerText(), percent + '%')
      }
      assert.ok(await b('缩小').isDisabled())
      await b('适应画布').click()
      assert.deepEqual(await box(svg), fit)
      return '逐级点击至 350% 再至 50%，每步 25 个百分点，宽高等比缩放。适应画布还原原始图框。'
    })
    await check(view + ' · 滚轮锚点、拖动平移与复位', async () => {
      await svg.scrollIntoViewIfNeeded()
      const r = await svg.boundingBox(), fit = await box(svg)
      const p = { x: Math.round(r.x + r.width * .38), y: Math.round(r.y + r.height * .42) }
      const before = await worldAt(svg, p)
      await page.mouse.move(p.x, p.y)
      const scroll = await page.locator('.mini-scroll').evaluate(el => el.scrollTop)
      await page.mouse.wheel(0, -450)
      await page.waitForFunction(() => parseInt(document.querySelector('.zoom-value').textContent) > 200)
      const percent = await zoom.innerText(), after = await worldAt(svg, p)
      close(before.x, after.x, .05); close(before.y, after.y, .05)
      assert.equal(await page.locator('.mini-scroll').evaluate(el => el.scrollTop), scroll)
      await b('平移画布').click()
      await page.mouse.move(p.x, p.y); await page.mouse.down()
      await page.mouse.move(p.x + 65, p.y - 45, { steps: 7 }); await page.mouse.up()
      const moved = await worldAt(svg, { x: p.x + 65, y: p.y - 45 })
      close(after.x, moved.x, .05); close(after.y, moved.y, .05)
      await page.mouse.wheel(0, 30)
      await page.waitForFunction(last => document.querySelector('.zoom-value').textContent !== last, percent)
      await b('选择家具').click(); await b('适应画布').click()
      assert.deepEqual(await box(svg), fit)
      for (const label of view.startsWith('2D') ? ['显示网格', '显示活动净空区'] : ['显示网格']) {
        const toggle = b(label), old = await toggle.getAttribute('aria-pressed')
        await toggle.click(); assert.notEqual(await toggle.getAttribute('aria-pressed'), old)
        await toggle.click()
      }
      return '滚轮实测 ' + percent + '，鼠标下的图纸坐标保持一致，平移 65 × −45 px，画布外页面未滚动。'
    })
  }
  await check('三维方向与楼层筛选', async () => {
    const iso = page.locator('[data-view="iso"]')
    const direction = page.getByLabel('等轴视角方向'), initial = await direction.inputValue()
    await b('逆时针旋转视角').click(); assert.notEqual(await direction.inputValue(), initial)
    await b('顺时针旋转视角').click(); assert.equal(await direction.inputValue(), initial)
    for (const option of ['1','2','3','0']) { await direction.selectOption(option); assert.equal(await direction.inputValue(), option) }
    for (const [label, filter] of [['仅看 1F','1'], ['仅看 2F','2'], ['全屋双层','all']]) {
      await b(label).click()
      assert.equal(await iso.getAttribute('data-floor-filter'), filter)
    }
    return '四个方位、双向旋转以及全屋、1F、2F 筛选均生效。'
  })
  await check('平移与家具点选、拖放互不干扰', async () => {
    await select('custom'); await nav('家具').click(); await b('添加床头柜').click(); await nav('漫游').click()
    const original = (await room()).items[0]
    const surfacePoint = async attr => {
      const svg = page.locator('.drawing > svg')
      await svg.scrollIntoViewIfNeeded()
      return svg.evaluate((el, attr) => {
        const r = el.getBoundingClientRect()
        for (let y = Math.ceil(r.top); y < r.bottom; y += 2) {
          for (let x = Math.ceil(r.left); x < r.right; x += 2) {
            if (document.elementFromPoint(x,y)?.closest('[' + attr + ']')) return { x, y }
          }
        }
        throw Error('家具没有可点区域')
      }, attr)
    }
    await b('2D 平面').click()
    await page.keyboard.press('Escape')
    const p = await surfacePoint('data-item-id')
    await page.mouse.move(p.x, p.y); await page.mouse.down()
    await page.mouse.move(p.x + 14, p.y + 20, { steps: 5 }); await page.mouse.up()
    const moved = (await room()).items[0]
    assert.ok(moved.x !== original.x || moved.y !== original.y)
    assert.ok(await page.getByRole('toolbar', {name:'所选家具快捷操作'}).isVisible())
    for (const [mode, attr] of [['2D 平面','data-item-id'], ['3D 空间','data-surface-item']]) {
      await b(mode).click(); await page.keyboard.press('Escape')
      const point = await surfacePoint(attr)
      await page.mouse.click(point.x, point.y)
      assert.ok(await page.getByRole('toolbar', {name:'所选家具快捷操作'}).isVisible())
      await b('平移画布').click()
      const before = await box(page.locator('.drawing > svg'))
      await page.mouse.move(point.x, point.y); await page.mouse.down()
      await page.mouse.move(point.x + 28, point.y + 19, { steps: 4 }); await page.mouse.up()
      assert.notEqual((await box(page.locator('.drawing > svg'))).x, before.x)
      assert.deepEqual((await room()).items[0], moved)
      await b('适应画布').click(); await b('选择家具').click()
    }
    return '实际拖动床头柜后，在两种视图中点选同一件家具。切换手形工具后拖动只改变图框，家具坐标保持一致。'
  })
}

async function shell({ page, b, nav, select, check, mobile, runDir }) {
  const act = async locator => mobile ? locator.tap() : locator.click()
  const sheet = page.locator('.mini-sheet')
  await check('默认小程序、五个预设、底栏与快捷入口', async () => {
    const frame = await page.locator('.mini-frame').boundingBox()
    assert.equal(frame.width, mobile ? 390 : 430)
    close(frame.x, (page.viewportSize().width - frame.width) / 2)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width)
    const bar = await page.locator('.mini-tabbar').boundingBox()
    const strip = page.locator('[aria-label="房型特征"]')
    assert.equal(await strip.getByRole('button').count(), 8)
    assert.ok(await strip.evaluate(el => el.scrollWidth <= el.clientWidth + 1), '八枚房型选项应同时可见')
    await page.screenshot({ path: path.join(runDir, mobile ? 'home-phone.png' : 'home-mini.png') })
    for (const id of ['area10','area20','area30','custom','loft35']) await select(id)
    for (const [label, shortcut] of [['空间','调空间'],['家具','加家具'],['避坑','看避坑'],['租金','算租金']]) {
      await act(nav(label)); assert.ok(await sheet.isVisible())
      await act(b('返回画布')); await act(b(shortcut))
      assert.equal(await nav(label).getAttribute('aria-pressed'), 'true')
      await act(nav('漫游'))
    }
    await act(b('工作选址与周边匹配'))
    assert.equal(await page.locator('[aria-label="工作位置参考"]').locator('option').count(), 10)
    await act(b('返回画布'))
    close((await page.locator('.mini-tabbar').boundingBox()).y, bar.y, 1)
    return frame.width + ' px 小程序，5 种预设、4 个抽屉和首页通勤入口可操作，底栏固定。'
  })
  await check('模式切换保留楼层，两种界面均可改房型和租金', async () => {
    await act(b('2D 平面')); await act(b('2F 二层阁楼')); await act(b('宽屏'))
    const desk = page.locator('[data-shell-mode="desktop"]')
    assert.ok(await desk.isVisible()); assert.equal(await page.locator('.drawing > svg').getAttribute('data-floor'), '2')
    const features = desk.locator('[aria-label="房型特征"]')
    await act(b('无灶台', features))
    assert.equal(await b('无灶台', features).getAttribute('aria-pressed'), 'true')
    await act(page.getByRole('tab', { name: '租金预算', exact: true }))
    await page.locator('[aria-label="工作位置参考"]').selectOption('hongqiao')
    await act(page.locator('[data-metro="300"]')); await act(page.locator('[data-commercial="quiet"]'))
    await act(b('套用保租房价'))
    const current = page.locator('.rent-current')
    assert.equal(Number(await page.getByLabel('月租金', { exact:true }).inputValue()), Number(await current.getAttribute('data-affordable')))
    if (!mobile) {
      const [left, canvas, right] = await Promise.all(['.left-column','.canvas-card','.right-column'].map(s => page.locator(s).boundingBox()))
      assert.ok(left.x + left.width <= canvas.x && canvas.x + canvas.width <= right.x)
      await page.screenshot({ path: path.join(runDir, 'wide.png') })
    }
    await act(b('小程序视图')); assert.equal(await page.locator('.drawing > svg').getAttribute('data-floor'), '2')
    await act(b('工作选址与周边匹配'))
    assert.equal(await page.locator('[aria-label="工作位置参考"]').inputValue(), 'hongqiao')
    await act(nav('漫游'))
    return '2F 楼层跨模式保留。宽屏修改灶台、工作地及配套并套用保租房价，回小程序读取相同选择。'
  })
  if (mobile) await check('真触屏漫游、光学变焦与跨缝环顾', async () => {
    await act(b('第一视角'))
    const scene = page.locator('[data-view="first-person"]')
    assert.equal(await scene.getAttribute('data-camera-floor'), '2')
    await act(b('1F 一层')); await act(b('回中'))
    const walk = page.locator('[data-walk="forward"]')
    const position = async () => [await scene.getAttribute('data-cam-x'), await scene.getAttribute('data-cam-y')]
    const start = await position()
    await act(walk); assert.notDeepEqual(await position(), start)
    await act(b('第一视角放大')); assert.equal(Number(await scene.getAttribute('data-zoom')),1.25)
    await act(b('1.0×')); await act(b('回中'))
    await scene.scrollIntoViewIfNeeded()
    const r = await scene.boundingBox(), cdp = await page.context().newCDPSession(page)
    let total = 0, prev = Number(await scene.getAttribute('data-yaw')), wraps = 0
    try {
      const y = r.y + .43 * r.height, x = r.x + .8 * r.width
      for (let i = 0; i < 5; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x, y }] })
        for (let n = 1; n <= 8; n++) await cdp.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{ x: x - r.width * .63 * n / 8, y }] })
        await cdp.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
        const yaw = Number(await scene.getAttribute('data-yaw'))
        total += (yaw - prev + 540) % 360 - 180
        if (yaw < prev) wraps++
        prev = yaw
      }
    } finally { await cdp.detach() }
    assert.ok(total > 360 && wraps > 0, '触屏旋转 ' + total + '°')
    await page.screenshot({ path:path.join(runDir,'roam-phone.png') })
    return '触屏步进和 1.25× 变焦生效，连续横扫 ' + total.toFixed(1) + '°，跨越 ±180° 边界。'
  })
}

async function files({ page, b, room, select, check, downloadDir }) {
  const download = async (name, ext, prefix = '') => {
    await b('更多操作').click()
    const pending = page.waitForEvent('download')
    await b(name).click()
    const item = await pending
    assert.equal(await item.failure(), null)
    assert.ok(item.suggestedFilename().endsWith(ext))
    const file = path.join(downloadDir, prefix + item.suggestedFilename())
    await item.saveAs(file)
    return fs.readFileSync(file)
  }
  await check('两层高清布局图，从 2D 及第一视角导出', async () => {
    await b('2D 平面').click(); await b('1F 一层').click()
    const first = await download(/导出高清布局图/,'.png')
    await b('第一视角').click(); await b('2F 二层阁楼').click()
    const second = await download(/导出高清布局图/,'.png')
    for (const sample of [first, second]) {
      const png = PNG.sync.read(sample)
      assert.deepEqual([png.width, png.height], [2160,1952])
      const colors = new Set()
      for (let x = 450; x < 1700; x += 13) for (let y = 420; y < 1450; y += 13) colors.add(png.data.readUInt32BE((y*png.width+x)*4))
      assert.ok(colors.size > 50)
    }
    assert.ok(!first.equals(second)); assert.ok(fs.readdirSync(downloadDir).some(name => name.includes('2F') && name.endsWith('.png')))
    return '两份 2160 × 1952 的 PNG 解码成功，分层内容不同；分别为 ' + first.length + ' 和 ' + second.length + ' 字节。'
  })
  await check('Markdown 导出、清单复制与菜单关闭', async () => {
    const md = (await download(/下载看房报告/,'.md')).toString('utf8')
    for (const text of ['全屋整体','干湿分离','明火灶台','租金与入住成本','现场看房','避坑体检','2F']) assert.ok(md.includes(text), text)
    assert.doesNotMatch(md, /推门进屋|床边视角|书桌办公|推门仰望|阁楼俯瞰/)
    await b('更多操作').click(); await b('复制完整看房清单').click()
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n','\n'), md)
    await b('更多操作').click(); await page.keyboard.press('Escape'); assert.ok(await b('导入方案').isHidden())
    return '导出报告含房型、各层回中评估、体检和租金。剪贴板与 ' + md.split('\n').length + ' 行 Markdown 逐字一致。'
  })
  const importData = async payload => {
    await b('更多操作').click()
    const choose = page.waitForEvent('filechooser')
    await b('导入方案').click()
    await (await choose).setFiles({name:'room.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))})
    await page.getByRole('status').filter({hasText:'已导入房间方案'}).waitFor()
  }
  await check('v6 JSON 真实下载、导入和刷新', async () => {
    const original = await room(), json = JSON.parse(await download(/导出 JSON/,'.json'))
    assert.equal(json.version, 6); assert.deepEqual(json.room, original)
    await select('custom'); await importData(json); assert.deepEqual(await room(), original)
    await page.reload(); assert.deepEqual(await room(), original)
    return original.items.length + ' 件家具以及厨房、卫浴、阁楼和租约所有字段往返一致。'
  })
  await check('v5 本地工作区迁移和重置当前房型', async () => {
    const oldRoom = await room()
    delete oldRoom.ensuite.wetDrySeparated; delete oldRoom.kitchenette.stoveType
    oldRoom.name = '迁移的阁楼'; oldRoom.lease.rent = oldRoom.lease.monthlyRent = 4321
    await page.evaluate(room => {
      localStorage.removeItem('roomfit-lab.workspace.v6')
      localStorage.setItem('roomfit-lab.workspace.v5', JSON.stringify({version:5,active:room.presetId,rooms:{[room.presetId]:room}}))
    }, oldRoom)
    await page.reload()
    const migrated = await room()
    assert.equal(migrated.name, oldRoom.name); assert.equal(migrated.lease.monthlyRent, 4321)
    assert.deepEqual(migrated.items, oldRoom.items)
    assert.equal(migrated.ensuite.wetDrySeparated, true); assert.equal(migrated.kitchenette.stoveType, 'gas')
    await b('更多操作').click(); await b('重置当前房型').click()
    assert.notEqual((await room()).name, oldRoom.name)
    await b('返回漫游并重置视角').click(); assert.ok(await page.locator('.mini-sheet').isHidden())
    return '旧工作区的房名、家具和月租 ¥4,321 保留，新字段补齐，重置可恢复预设。'
  })
}

module.exports = { stage, shell, files }
