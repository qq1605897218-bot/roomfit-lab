const assert = require('node:assert/strict')
const path = require('node:path')
const crypto = require('node:crypto')

const presets = [
  ['loft35', 360, 560, true, true, false],
  ['area10', 280, 360, false, false, false],
  ['area20', 340, 580, true, true, false],
  ['area30', 420, 700, true, true, true],
  ['custom', 320, 500, false, false, false],
]

async function shapeHash(svg) {
  return crypto.createHash('sha256').update(await svg.locator('polygon').evaluateAll(nodes =>
    nodes.map(n => n.getAttribute('points')).join('/'))).digest('hex')
}

async function inspectFurniture(page, svg, items) {
  const controls = svg.locator('g[role="button"][data-item-id]')
  const ids = await controls.evaluateAll(nodes => nodes.map(n => n.dataset.itemId).sort())
  assert.deepEqual(ids, items.map(i => i.id).sort())
  let pointer = 0, keyboard = 0
  await svg.scrollIntoViewIfNeeded()
  for (const item of items) {
    const point = await svg.evaluate((scene, id) => {
      const marker = '[data-surface-item],[data-item-id]'
      const matches = (x, y) => {
        const hit = document.elementFromPoint(x, y)?.closest(marker)
        return hit && (hit.dataset.surfaceItem || hit.dataset.itemId) === id
      }
      const pieces = [...scene.querySelectorAll('[data-surface-item], [data-item-id]')].filter(n =>
        (n.dataset.surfaceItem || n.dataset.itemId) === id)
      const stage = scene.getBoundingClientRect()
      for (const piece of pieces) {
        const rect = piece.getBoundingClientRect()
        const left = Math.max(1, stage.left, rect.left), right = Math.min(innerWidth-1, stage.right, rect.right)
        const top = Math.max(1, stage.top, rect.top), bottom = Math.min(innerHeight-1, stage.bottom, rect.bottom)
        const x = (left+right)/2, y = (top+bottom)/2
        if(matches(x,y)) return {x,y}
        for(let y=top+.6; y<bottom; y+=2) for(let x=left+.6; x<right; x+=2) {
          if(matches(x,y)) return {x,y}
        }
      }
      return null
    }, item.id)
    const target = svg.locator('g[role="button"][data-item-id="'+item.id+'"]')
    if (point) { await page.mouse.click(point.x,point.y); pointer++ }
    else { await target.focus(); await target.press('Enter'); keyboard++ }
    assert.equal(await target.getAttribute('aria-pressed'),'true',item.name+' 选中状态')
    assert.equal(await page.locator('.quick-item strong').innerText(),item.name)
    // Return the stage to the neutral state before testing the next physical hit.
    await page.keyboard.press('Escape')
  }
  if(items.length) assert.ok(pointer>0,'应能通过指针实际选中可见家具')
  return pointer+' 件指针命中，'+keyboard+' 件遮挡家具由键盘选中'
}

module.exports = async function verifyWorkspace({page, check, room, ws, selectPreset, b, tab, importRoom, runDir}) {
  const plan = page.locator('svg[aria-label="二维家具平面布局图"]')
  const iso = page.locator('svg[data-view="iso"]')
  const fp = page.locator('svg[data-view="first-person"]')
  await check('工作区','首次打开默认复式与三维剖视',async()=>{
    assert.equal((await ws()).active,'loft35')
    await iso.waitFor()
    assert.equal(await iso.getAttribute('data-floor-filter'),'all')
    return '全新浏览器默认进入 35㎡ 挑高复式 LOFT 的全屋双层三维视图。'
  })
  for (const [id,w,d,bath,kitchen,balcony] of presets) {
    await selectPreset(id)
    let data = await room()
    const name = data.name, loft = id==='loft35'
    await check(name,'预设尺寸、楼层、卫浴、厨台及阳台',async()=>{
      assert.deepEqual([data.width,data.length,data.loft.enabled,data.ensuite.enabled,data.kitchenette.enabled,data.balcony.enabled],[w,d,loft,bath,kitchen,balcony])
      return w+' × '+d+' cm，'+(loft?'复式':'平层')+'，'+([bath&&'独卫',kitchen&&'厨台',balcony&&'阳台'].filter(Boolean).join('、')||'自由起居空间')+'。'
    })
    await b('2D 平面').click()
    if(!data.items.length) {
      await tab('家具与标配').click()
      await b('添加1.2m 电脑桌').click()
      data=await room()
      assert.equal(data.items.length,1)
      await page.keyboard.press('Escape')
    }
    for (const floor of loft?[1,2]:[1]) {
      await check(name,'2D '+floor+'F 实体与选取',async()=>{
        if(loft) await b(floor===1?'1F 一层':'2F 二层阁楼').click()
        await plan.waitFor()
        assert.equal(await plan.getAttribute('data-floor'),String(floor))
        for (const [attr,expected] of [['ensuite',bath],['kitchenette',kitchen],['balcony',balcony]]) {
          assert.equal(await plan.locator('[data-'+attr+'="plan"]').count()>0,expected&&floor===1)
        }
        if(loft) {
          assert.ok(await plan.locator('[data-loft-feature="stairs"]').count())
          assert.ok(await plan.locator('[data-loft-feature="'+(floor===2?'glass-rail':'projection')+'"]').count())
        }
        return await inspectFurniture(page,plan,data.items.filter(i=>!loft||i.floor===floor))
      })
    }
    await b('3D 空间').click()
    for (const filter of loft?['all',1,2]:['all']) {
      await check(name,'3D '+(filter==='all'?'全屋':filter+'F')+' 实体与选取',async()=>{
        if(loft) await b(filter==='all'?'全屋双层':'仅看 '+filter+'F').click()
        assert.equal(await iso.getAttribute('data-floor-filter'),String(filter))
        const surfaces = new Set(await iso.locator('[data-surface]').evaluateAll(nodes=>nodes.map(n=>n.dataset.surface)))
        assert.equal(surfaces.has('loft-deck'),loft&&filter!==1)
        assert.equal(surfaces.has('loft-railing'),loft&&filter!==1)
        assert.equal(surfaces.has('loft-stair'),loft&&filter!==2)
        assert.equal(surfaces.has('kitchen'),kitchen&&filter!==2)
        assert.equal(surfaces.has('bath'),bath&&filter!==2)
        assert.equal(surfaces.has('balcony'),balcony&&filter!==2)
        const result=await inspectFurniture(page,iso,data.items.filter(i=>filter==='all'||i.floor===filter))
        await page.locator('.artboard').screenshot({path:path.join(runDir,id+'-iso-'+filter+'.png')})
        return result+'。按层核对楼板、楼梯、玻璃栏杆与三类固定设施。'
      })
    }
    await check(name,'四向等轴观察与双向旋转',async()=>{
      if(loft)await b('全屋双层').click()
      const select=page.getByLabel('等轴视角方向')
      const hashes=new Set()
      await select.focus()
      for(let i=0;i<4;i++) {
        await select.press(i===0?'Home':'ArrowDown')
        assert.equal(await select.inputValue(),String(i))
        hashes.add(await shapeHash(iso))
      }
      assert.equal(hashes.size,4)
      await b('顺时针旋转视角').click();assert.equal(await select.inputValue(),'0')
      await b('逆时针旋转视角').click();assert.equal(await select.inputValue(),'3')
      return '四个方向生成四组不同的投影顶点，顺时针与逆时针跨越 0° 边界均正确。'
    })
    await b('第一视角').click()
    const cameras=loft?['1F 推门仰望挑高','2F 阁楼俯瞰客厅','书桌办公']:['推门进屋','床边视角','书桌办公']
    const cameraHashes=new Set()
    for(const [index,cameraName] of cameras.entries()) {
      await check(name,'第一视角 · '+cameraName,async()=>{
        await b(cameraName).click()
        assert.equal(await b(cameraName).getAttribute('aria-pressed'),'true')
        assert.equal(await fp.getAttribute('data-camera-floor'),String(loft&&index!==0?2:1))
        const neutral=await shapeHash(fp)
        assert.ok(!cameraHashes.has(neutral))
        cameraHashes.add(neutral)
        await page.locator('.fp-frame').screenshot({path:path.join(runDir,id+'-camera-'+index+'.png')})
        const slider=page.getByLabel('水平视角',{exact:true})
        await b('向左转 15°').click();assert.equal(Number(await slider.inputValue()),-15)
        assert.notEqual(await shapeHash(fp),neutral)
        await b('向右转 15°').click();assert.equal(Number(await slider.inputValue()),0)
        await slider.focus();await slider.press('Home')
        assert.equal(await slider.inputValue(),'-90');assert.ok(await b('向左转 15°').isDisabled())
        await slider.press('End');assert.equal(await slider.inputValue(),'90');assert.ok(await b('向右转 15°').isDisabled())
        await b('视角回正').click()
        const bounds=await fp.boundingBox()
        assert.ok(bounds&&bounds.width>0)
        const x=bounds.x+bounds.width*.52,y=bounds.y+bounds.height*.56
        await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+45,y,{steps:4});await page.mouse.up()
        assert.ok(Number(await slider.inputValue())<0)
        const stats=await fp.evaluate(el=>{
          const {width,height}=el.viewBox.baseVal
          const polys=[...el.querySelectorAll('polygon')]
          let bad=0
          for(const poly of polys)for(const p of Array.from(poly.points)){
            if(!Number.isFinite(p.x+p.y)||p.x<-.02||p.x>width+.02||p.y<-.02||p.y>height+.02)bad++
          }
          return {faces:polys.length,bad}
        })
        assert.ok(stats.faces>10)
        assert.equal(stats.bad,0)
        await b('视角回正').click()
        assert.equal(await shapeHash(fp),neutral)
        return '独立机位，'+stats.faces+' 个可见面，越界或非有限顶点 0。左右转向、滑杆 ±90°、极限禁用、指针拖动及回正均通过。'
      })
    }
  }
  await check('自定义复式','L 形缺角、楼板翻边与左右梯位',async()=>{
    const custom=await room()
    const cutawayHashes=new Set(),cameraHashes=new Set()
    for(const wall of ['top','bottom'])for(const side of ['left','right']) {
      const fixture={...custom,template:'lshape',loft:{...custom.loft,enabled:true,mezzanineWall:wall,stairSide:side,mezzanineDepth:215}}
      await importRoom(fixture)
      await b('3D 空间').click();await b('全屋双层').click()
      for(const kind of ['loft-deck','loft-stair','loft-railing'])assert.ok(await iso.locator('[data-surface="'+kind+'"]').count())
      cutawayHashes.add(await shapeHash(iso))
      await b('第一视角').click();await b('2F 阁楼俯瞰客厅').click()
      assert.equal(await fp.getAttribute('data-camera-floor'),'2')
      cameraHashes.add(await shapeHash(fp))
    }
    assert.equal(cutawayHashes.size,4);assert.equal(cameraHashes.size,4)
    return 'L 形自定义房在四种阁楼侧与楼梯侧组合均生成独立等轴剖面和二层俯视图，均保留楼板、梯级与护栏。'
  })
}
