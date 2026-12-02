const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright-core')
const { PNG } = require('pngjs')
const project = path.resolve(__dirname, '..')
const work = process.env.ROOMFIT_QA_DIR || 'D:/cc/RoomFit-Lab/work/v3-verification'
fs.mkdirSync(work, { recursive: true })
const runDir = fs.mkdtempSync(path.join(work, 'run-'))
const results = []
const errors = []
const key = 'roomfit-lab.workspace.v3'
let browser, server, context, page, origin, port, version, build, room, ws, toolbar, plan, iso
let defaults = {}, exportBuffer
const b = (name, parent = page) => parent.getByRole('button', {name, exact: typeof name === 'string'})
const t = selector => page.locator(selector)
const see = loc => loc.waitFor({state: 'visible'})
const gone = loc => loc.waitFor({state: 'hidden'})
const txt = loc => loc.innerText()
const num = async (field, n) => { const l = page.getByLabel(field, {exact:true}); await l.fill(String(n)); await l.press('Tab') }
const clean = s => String(s).replace(/\s+/g, ' ').trim()
const hash = s => createHash('sha256').update(s).digest('hex')
const withoutIds = r => ({...r, items: r.items.map(({id, ...item}) => item)})
async function selectValue(select, value) {
  const values = await select.locator('option:enabled').evaluateAll(options => options.map(option => option.value))
  const index = values.indexOf(value)
  assert.notEqual(index, -1, '下拉菜单缺少选项 ' + value)
  await select.press('Space')
  await page.keyboard.press('Home')
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
}
async function check(group, name, fn) {
  try {
    const evidence = await fn()
    results.push([group,name,'PASS',evidence])
    console.log('PASS',group,name,evidence)
  } catch (e) {
    results.push([group,name,'FAIL',clean(String(e.message)).slice(0,220)])
    console.error(group,name,e)
    throw e
  }
}
async function pressed(loc, value=true) {
  assert.equal(await loc.getAttribute('aria-pressed'), String(value))
}
async function openMenu() { const action=b('导出方案'); if (await action.getAttribute('aria-expanded') !== 'true') await action.click(); await see(t('#export-menu')) }
async function importRoom(data) {
  const chooser = page.waitForEvent('filechooser')
  await b('导入方案').click()
  const picker = await chooser
  await picker.setFiles({name:'验证方案.json',mimeType:'application/json',buffer:Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))})
  await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('导入'))
}
async function closeNotice() {
  const n = b('关闭提示')
  if (await n.isVisible()) await n.click()
}
async function captureDownload(name) {
  await openMenu()
  const pending = page.waitForEvent('download')
  await b(name).click()
  const file = await pending
  assert.equal(await file.failure(),null)
  const location=path.join(runDir,file.suggestedFilename())
  await file.saveAs(location)
  return fs.readFileSync(location)
}
async function pick(loc) {
  await loc.scrollIntoViewIfNeeded()
  const pt=await loc.evaluate(el=>{
    const r=el.getBoundingClientRect()
    if(r.width===0 || r.height===0)return null
    for (const nx of [.5,.25,.75,.1,.9,.36,.64,.03,.97,.16,.84]) {
      for (const ny of [.5,.25,.75,.1,.9,.36,.64,.03,.97,.16,.84]) {
        const x=r.x+nx*r.width,y=r.y+ny*r.height,hit=document.elementFromPoint(x,y)
        if (hit && el.contains(hit)) return {x,y}
      }
    }
    return null
  })
  assert.ok(pt,'此图形在当前视角没有可点击的可见区域')
  await page.mouse.click(pt.x,pt.y)
}
async function clearGraphic(svg){
  await svg.scrollIntoViewIfNeeded()
  const point=await svg.evaluate(el=>{
    const r=el.getBoundingClientRect()
    for(const nx of [.05,.94,.17,.84,.5])for(const ny of [.06,.94,.17,.83,.4]){
      const x=r.x+nx*r.width,y=r.y+ny*r.height,hit=document.elementFromPoint(x,y)
      if(hit&&el.contains(hit)&&!hit.closest('[role=button]'))return {x,y}
    }
  })
  assert.ok(point);await page.mouse.click(point.x,point.y);await gone(toolbar)
}
async function selectedName(name) { assert.equal(await page.getByLabel('家具名称',{exact:true}).inputValue(),name); assert.ok((await txt(toolbar)).includes(name)) }
const presets = [
  ['area10', 280, 360, 5], ['area20', 340, 580, 6], ['area30', 420, 700, 8], ['custom', 320, 500, 0],
]
async function selectPreset(id) {
  await t('.preset-card').nth(presets.findIndex(p => p[0] === id)).click()
  assert.equal((await ws()).active, id)
}
async function basic() {
  await check('启动', '默认 20㎡ 独卫一室户', async () => {
    assert.equal((await ws()).active, 'area20')
    assert.equal((await ws()).version, 3)
    assert.equal(await t('.preset-card svg').count(), 4)
    return '全新浏览器上下文加载 v3 工作区及四张房型缩略图。'
  })
  for (const [id, width, length, count] of presets) {
    await check('预设', id, async () => {
      await selectPreset(id)
      const r = defaults[id] = await room()
      assert.deepEqual([r.width, r.length, r.items.length], [width, length, count])
      for (const item of r.items) assert.equal(item.locked, item.ownership === 'landlord')
      for (const [field, enabled] of Object.entries({ensuite: ['area20','area30'].includes(id), kitchenette: ['area20','area30'].includes(id), balcony: id === 'area30'})) {
        assert.equal(r[field].enabled, enabled)
        assert.equal(await plan.locator('[data-' + field + '="plan"]').count(), +enabled)
      }
      return r.name + '，' + width + ' × ' + length + ' cm，' + count + ' 件。结构和家具归属与预设一致。'
    })
    for (const view of ['2D 平面布局', '3D 等轴视角']) {
      await b(view).click()
      const svg = view.startsWith('2D') ? plan : iso
      for (const item of defaults[id].items) {
        await check(view, defaults[id].name + ' · ' + item.name, async () => {
          const el = svg.locator('[data-item-id="' + item.id + '"]')
          await clearGraphic(svg)
          if (svg === iso) {
            let error
            for (const a of [0,1,2,3]) {
              await selectValue(page.getByLabel('等轴视角方向'), String(a))
              try { await pick(el); error = null; break } catch (e) { error = e }
            }
            if (error) throw error
          } else await pick(el)
          await pressed(el)
          await selectedName(item.name)
          return '鼠标命中图形，属性与操作条同步选中。'
        })
      }
      if(svg === iso)await selectValue(page.getByLabel('等轴视角方向'), '0')
    }
    await b('2D 平面布局').click()
  }
}
async function camera(){
  await check('画布','显示网格 · 2D',async()=>{
    const l=b('显示网格'), on=await plan.innerHTML();await l.click();await pressed(l,false);assert.notEqual(await plan.innerHTML(),on)
    await l.click();await pressed(l);assert.equal(await plan.innerHTML(),on);return '网格图层移除后恢复；还原后的 SVG 完全一致。'
  })
  await check('画布','显示活动净空区',async()=>{
    const l=b('显示活动净空区'), on=await plan.innerHTML();await l.click();await pressed(l,false);assert.notEqual(await plan.innerHTML(),on)
    await l.click();await pressed(l);assert.equal(await plan.innerHTML(),on);return '家具净空标注移除并恢复。'
  })
  await check('画布','3D 等轴视角',async()=>{
    await b('3D 等轴视角').click();await pressed(b('3D 等轴视角'));await see(iso);await gone(plan);return '平面 SVG 切换为等轴 SVG，视角控件出现。'
  })
  const angle=page.getByLabel('等轴视角方向',{exact:true})
  for(const [caption,value] of [['逆时针旋转视角',3],['顺时针旋转视角',0]]){
    await check('3D 视角',caption,async()=>{
      const old=await iso.innerHTML();await b(caption).click(); assert.equal(await angle.inputValue(),String(value));assert.notEqual(await iso.innerHTML(),old);return '方向切换到 '+(await angle.locator('option:checked').innerText())+'，投影几何已改变。'
    })
  }
  for(const [i,desc] of [[1,'西南'],[2,'西北'],[3,'东北'],[0,'东南']]){
    await check('3D 方向下拉',desc,async()=>{
      const old=await iso.innerHTML();await selectValue(angle,String(i));assert.equal(await angle.locator('option:checked').innerText(),desc)
      assert.notEqual(await iso.innerHTML(),old)
      const bath=iso.locator('[data-ensuite=iso]')
      for(const id of ['toilet','vanity','shower'])assert.equal(await bath.locator('[data-fixture='+id+']').count(),1)
      assert.equal(await bath.locator('[data-bath-partition]').count(),3)
      assert.equal(await bath.locator('[data-bath-door]').count(),1);assert.equal(await iso.locator('[data-ensuite-floor]').count(),1)
      return '投影切换到 '+desc+'；剖视图含铺砖、3 段隔墙、门洞与门扇和 3 组洁具。'
    })
  }
  await check('画布','显示网格 · 3D',async()=>{
    const on=await iso.innerHTML();await b('显示网格').click();assert.notEqual(await iso.innerHTML(),on);await b('显示网格').click();assert.equal(await iso.innerHTML(),on);return '等轴地面网格图层移除并恢复。'
  })
  await check('画布','2D 平面布局',async()=>{
    await b('2D 平面布局').click();await pressed(b('2D 平面布局'));await see(plan);await gone(iso);return '切回真实平面 SVG 和净空工具。'
  })
  for(const [label,goal] of [['放大','125%'],['缩小','100%']]){
    await check('画布',label,async()=>{
      const old=await plan.getAttribute('viewBox');await b(label).click();assert.equal(await txt(t('.zoom-value')),goal);assert.notEqual(await plan.getAttribute('viewBox'),old);return goal+'，SVG 视框同步缩放。'
    })
  }
  await check('画布','平移画布',async()=>{
    await b('平移画布').click();await pressed(b('平移画布'))
    const stage=t('.stage-clip');await stage.scrollIntoViewIfNeeded();const box=await stage.boundingBox()
    const x=box.x+box.width*.52,y=box.y+box.height*.47
    const before=await t('.drawing').getAttribute('style')
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+52,y+35,{steps:8});await page.mouse.up()
    const after=await t('.drawing').getAttribute('style');assert.notEqual(after,before);return '指针拖曳后图纸位移变为 '+after
  })
  await check('画布','选择家具',async()=>{
    await b('选择家具').click();await pressed(b('选择家具'));await pressed(b('平移画布'),false)
    const target=plan.getByRole('button').first();await pick(target);await pressed(target);await see(toolbar);return '退出平移后，点击家具出现金框属性与浮条。'.replace('金框','')
  })
  await check('画布','适应画布',async()=>{
    await b('放大').click();await b('适应画布').click();assert.equal(await txt(t('.zoom-value')),'100%')
    assert.match(await t('.drawing').getAttribute('style'),/translate\(0px,\s*0px\)/)
    return '缩放复原为 100%，平移从偏移位置回到 (0, 0)。'
  })
}
async function actions(){
  await b('添加1.2m 电脑桌').click()
  const section=t('.rf-edit-actions'), orig=(await room()).items.at(-1)
  for(const [scope,parent] of [['属性面板',section],['浮动操作条',toolbar]]){
    if(!(await section.isVisible())) await pick(plan.getByRole('button').first())
    const rotationLabel=scope==='属性面板'?'旋转':'旋转 90°'
    const original=(await room()).items.filter(i=>i.id===orig.id)[0]
    await check(scope,'旋转 90°',async()=>{
      const v=original.rotation;await b(rotationLabel,parent).click();assert.equal((await room()).items.find(i=>i.id===orig.id).rotation,(v+90)%360)
      return '同一件家具 '+v+'° → '+((v+90)%360)+'°。'
    })
    let copy
    await check(scope,'复制',async()=>{
      const before=(await room()).items.length
      await b('复制',parent).click();const r=await room();copy=r.items.at(-1)
      assert.equal(r.items.length,before+1);assert.notEqual(copy.id,orig.id);assert.equal(copy.catalogId,orig.catalogId)
      assert.equal(copy.rotation,r.items.find(i=>i.id===orig.id).rotation);await selectedName(copy.name)
      return '生成独立编号副本，型号、旋转角与原件一致。'
    })
    await check(scope,'删除',async()=>{
      const before=(await room()).items.length;await b('删除',parent).click();const r=await room()
      assert.equal(r.items.length,before-1);assert.ok(!r.items.some(i=>i.id===copy.id));assert.ok(r.items.some(i=>i.id===orig.id));await gone(toolbar)
      return '仅所选副本被移除，原件仍在，浮条关闭。'
    })
  }
  await pick(plan.getByRole('button').first())
  await check('属性面板','家具名称、宽度、深度与价格',async()=>{
    const f=page.getByLabel('家具名称',{exact:true});await f.fill('测试书桌');await f.press('Tab')
    await num('家具宽度',130);await num('家具深度',65);await num('家具价格',350)
    const it=(await room()).items[0];assert.deepEqual([it.name,it.width,it.depth,it.price],['测试书桌',130,65,350]);await selectedName(it.name)
    return '保存测试书桌 130 × 65 cm、¥350；浮条同步。'
  })
}
async function dragChecks(){
  for(const [w,h,startSelected] of [[1280,800,false],[1280,800,true],[390,844,false],[390,844,true]]){
    await page.setViewportSize({width:w,height:h})
    await check('2D 拖动',w+' px · '+(startSelected?'已选家具':'首次按住家具'),async()=>{
      const item=plan.getByRole('button').first()
      await clearGraphic(plan)
      if(startSelected){await pick(item);await pressed(item)}
      await item.scrollIntoViewIfNeeded()
      const m=await room(),desk=m.items[0], target=[desk.x+20,desk.y+25]
      const p=await plan.evaluate((svg,it)=>{
        const matrix=svg.getScreenCTM(),side=it.rotation%180!==0,center=new DOMPoint(it.x+(side?it.depth:it.width)/2,it.y+(side?it.width:it.depth)/2)
        const start=center.matrixTransform(matrix),end=new DOMPoint(center.x+20,center.y+25).matrixTransform(matrix)
        return [start.x,start.y,end.x,end.y]
      },desk)
      await page.mouse.move(p[0],p[1]);await page.mouse.down();await page.mouse.move(p[2],p[3],{steps:8});await page.mouse.up()
      const next=(await room()).items[0];assert.deepEqual([next.x,next.y],target);await pressed(item)
      return '真实指针按下、移动、释放，房间坐标从 ('+desk.x+', '+desk.y+') 准确移动至 ('+next.x+', '+next.y+') cm。'
    })
  }
  await page.setViewportSize({width:1500,height:950})
}
async function accordions(){
  const more=t('.rf-check-more'),list=t('.rf-check-button'), before=await list.count()
  await check('右栏','查看全部体检',async()=>{
    await more.click();assert.equal(await more.getAttribute('aria-expanded'),'true');assert.ok(await list.count()>before);return before+' 行扩展为 '+await list.count()+' 行。'
  })
  for(const row of await list.all()){
    const caption=await txt(row.locator('strong'))
    await check('体检项目',caption,async()=>{
      await row.click(); assert.equal(await row.getAttribute('aria-expanded'),'true');const detail=page.locator('[id="'+await row.getAttribute('aria-controls')+'"]')
      await see(detail);const value=clean(await txt(detail));assert.ok(value.length>3)
      await row.click();assert.equal(await row.getAttribute('aria-expanded'),'false')
      assert.ok(await detail.isHidden()||await detail.evaluate(el=>el.classList.contains('rf-clamp')))
      return '展开及收起均成功。'+value
    })
  }
  await check('右栏','收起体检项目',async()=>{
    await more.click();assert.equal(await more.getAttribute('aria-expanded'),'false');assert.equal(await list.count(),before);return '可见体检恢复 '+before+' 行。'
  })
}



async function catalog() {
  await selectPreset('custom')
  await b('重置当前房型').click()
  await closeNotice()
  await num('房间宽度', 530)
  await num('房间长度', 600)
  const tabs = t('.rf-catalog-tabs'), rows = t('.rf-catalog-row')
  const names = await rows.evaluateAll(list => list.map(el => el.getAttribute('aria-label')))
  for (const label of ['卧室','办公','客厅','其他','全部']) {
    await check('家具分类', label, async () => {
      await b(label,tabs).click()
      await pressed(b(label,tabs))
      const n = await rows.count()
      assert.ok(n > 0 && (label === '全部' ? n === names.length : n < names.length))
      return '显示 ' + n + ' 个型号。'
    })
  }
  for (const name of names) {
    await check('家具库', name, async () => {
      const before = (await room()).items.length
      await b(name).click()
      const r = await room(), it = r.items.at(-1)
      assert.equal(r.items.length, before + 1)
      assert.equal(it.name, name.slice(2))
      assert.equal(it.ownership, 'tenant')
      await selectedName(it.name)
      for (const [view, svg] of [['2D 平面布局',plan],['3D 等轴视角',iso]]) {
        await b(view).click()
        await clearGraphic(svg)
        const target = svg.locator('[data-item-id="' + it.id + '"]')
        await pick(target)
        await pressed(target)
      }
      await b('2D 平面布局').click()
      await b('删除', toolbar).click()
      assert.equal((await room()).items.length,before)
      return it.width + ' × ' + it.depth + ' cm，两个视图可选择，删除后恢复件数。'
    })
  }
}
async function ownership() {
  const item = (await room()).items[0]
  await pick(plan.locator('[data-item-id="' + item.id + '"]'))
  for (const [group, parent] of [['浮动操作条', toolbar], ['家具属性', t('.rf-inspector')]]) {
    const toggleOwnership = async landlord => {
      const act = group === '浮动操作条' ? b('切换家具归属', parent) :
        parent.getByRole('button',{name:landlord ? /公寓标配/ : /个人添置/})
      await act.click()
    }
    const state = async () => (await room()).items.find(i => i.id === item.id)
    await check(group, '设为公寓标配并锁定', async () => {
      await toggleOwnership(true)
      const it = await state()
      assert.equal(it.ownership, 'landlord')
      assert.equal(it.locked, true)
      assert.ok(await b('删除',toolbar).isDisabled())
      assert.ok(await b('删除',t('.rf-inspector')).isDisabled())
      return '两个操作区均禁止删除，记录为公寓标配。'
    })
    await check(group, '锁定时阻止移动、旋转与删除', async () => {
      const shape = plan.locator('[data-item-id="' + item.id + '"]')
      const before = await state()
      await pick(shape)
      await page.mouse.down()
      await page.mouse.move(50, 50, {steps:3})
      await page.mouse.up()
      await shape.focus()
      for (const key of ['ArrowRight','r','Delete']) await page.keyboard.press(key)
      assert.deepEqual(await state(), before)
      return '指针与键盘尝试后坐标、朝向和家具记录逐字段相同。'
    })
    for(const [label,locked] of [['解锁',false],['锁定',true],['解锁',false]]) {
      await check(group, label + (locked ? '家具' : '家具位置'), async () => {
        await parent.getByRole('button',{name:new RegExp('^' + label)}).click()
        assert.equal((await state()).locked, locked)
        assert.equal(await b('删除',toolbar).isDisabled(), locked)
        return locked ? '删除不可用。' : '删除恢复可用。'
      })
    }
    await check(group, '改为个人添置', async () => {
      await toggleOwnership(false)
      const it = await state()
      assert.equal(it.ownership, 'tenant')
      assert.equal(it.locked, false)
      return '原价 ¥' + it.price + ' 计入个人预算。'
    })
  }
}
async function firstPerson() {
  await check('第一视角','打开透视 SVG', async () => {
    await b('第一视角').click()
    const svg = t('svg[data-view="first-person"]')
    await see(svg)
    assert.ok(await svg.locator('polygon').count() > 15)
    return '真实 SVG 多边形场景已渲染。'
  })
  const svg = t('svg[data-view="first-person"]')
  const slider = page.locator('.canvas-card input[type=range]')
  const shapes = () => svg.locator('polygon').evaluateAll(ps => ps.map(p=>p.getAttribute('points')).join('|'))
  async function clipped() {
    return svg.evaluate(el=>{
      const box = el.viewBox.baseVal
      const faces = [...el.querySelectorAll('polygon')]
      for(const face of faces) {
        const pts = [...face.points]
        if(pts.length < 3 || pts.some(p=> !Number.isFinite(p.x+p.y) || p.x<box.x-.02 || p.y<box.y-.02 || p.x>box.x+box.width+.02 || p.y>box.y+box.height+.02))
          throw new Error('投影越界 ' + face.outerHTML.slice(0,250))
      }
      return faces.length
    })
  }
  let total = 0
  const surfaces = new Set()
  for(const id of ['area10','area20','area30','custom']) {
    await selectPreset(id)
    const fingerprints = new Set()
    for(const [name, camera, eye] of [['推门进屋','entry',162],['床边视角','bed',162],['书桌办公','desk',118]]) {
      await check('透视机位', id + ' · ' + name, async () => {
        await b(name).click()
        assert.equal(await svg.getAttribute('data-camera'),camera)
        assert.match(await t('.canvas-card').innerText(), new RegExp(eye+'\\s*cm','i'))
        assert.match(await t('.canvas-card').innerText(), /正前方净距/)
        const neutral = await shapes()
        assert.ok(!fingerprints.has(hash(neutral)), '三个机位画面必须不同')
        fingerprints.add(hash(neutral))
        const right = b(/向右转.*15/), left = b(/向左转.*15/)
        await right.click()
        assert.equal(Number(await svg.getAttribute('data-yaw')),15)
        assert.notEqual(await shapes(),neutral)
        await left.click()
        assert.equal(Number(await svg.getAttribute('data-yaw')),0)
        assert.equal(await shapes(),neutral)
        await slider.focus()
        await slider.press('Home')
        assert.equal(Number(await svg.getAttribute('data-yaw')),-90)
        await slider.press('End')
        assert.equal(Number(await svg.getAttribute('data-yaw')),90)
        await slider.press('Home')
        let frames = 0
        for(let yaw = -90; yaw<=90; yaw+=15) {
          if(yaw!==-90)await right.click()
          assert.equal(Number(await svg.getAttribute('data-yaw')),yaw)
          assert.equal(Number(await slider.inputValue()),yaw)
          total += await clipped()
          const visible = await svg.locator('polygon[data-surface]').evaluateAll(ps => [...new Set(ps.map(p=>p.dataset.surface))])
          visible.forEach(v=>surfaces.add(v))
          frames++
        }
        await b(/视角回正/).click()
        assert.equal(await shapes(),neutral)
        return '眼高 ' + eye + ' cm，左右转、回正及 ' + frames + ' 个方向的投影坐标与视口边界通过。'
      })
    }
  }
  await check('透视几何','结构与家具的可见表面',async()=>{
    for(const surface of ['wall','floor','daylight','bath','kitchen','balcony','furniture'])assert.ok(surfaces.has(surface),surface)
    return '检查 ' + total.toLocaleString() + ' 个多边形样本，覆盖 ' + [...surfaces].join('、') + '。'
  })
  await selectPreset('area30')
  await b('推门进屋').click()
  await check('第一视角','水平指针拖动',async()=>{
    const before=await shapes()
    await svg.scrollIntoViewIfNeeded()
    const r=await svg.boundingBox(), x=r.x+r.width*.5, y=r.y+r.height*.55
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-65,y+2,{steps:8});await page.mouse.up()
    assert.notEqual(Number(await svg.getAttribute('data-yaw')),0)
    assert.notEqual(await shapes(),before)
    await b(/视角回正/).click()
    assert.equal(await shapes(),before)
    return '真实指针改变环顾角度与投影，回正精确还原。'
  })
  await t('.canvas-card').screenshot({path:path.join(runDir,'perspective.png')})
  await b('2D 平面布局').click()
}



async function exportsAndImports() {
  await selectPreset('area30')
  await check('页首','重置当前房型及关闭通知',async()=>{
    const prior=await room()
    await num('房间宽度',prior.width+15)
    assert.equal((await room()).width,prior.width+15)
    await b('重置当前房型').click()
    assert.deepEqual(withoutIds(await room()),withoutIds(defaults.area30))
    assert.match(await txt(t('.notice')),/重置/)
    await b('关闭提示').click()
    await gone(t('.notice'))
    return '房间、结构、家具与租金恢复默认值，关闭提示生效。'
  })
  await check('导出','导出菜单、Escape、点击外部',async()=>{
    const menu=t('#export-menu')
    for(const close of [()=>b('导出方案').click(),()=>page.keyboard.press('Escape'),()=>t('h1').click()]) {
      await openMenu()
      assert.equal(await menu.locator('button').count(),3)
      await close();await gone(menu)
    }
    return '菜单含三项导出，三种关闭方式均生效。'
  })
  await check('PNG','从第一视角导出 2× 平面布局图',async()=>{
    await b('第一视角').click()
    const bytes=await captureDownload(/导出高清布局图/), png=PNG.sync.read(bytes)
    assert.deepEqual([png.width,png.height],[2160,1952])
    const drawing=await page.evaluate(()=>window.__pngEvidence)
    for(const section of ['ensuite','kitchenette','balcony'])assert.ok(drawing.svg.includes('data-'+section+'="plan"'),section)
    for(const label of ['v3.0','实测套内','个人添置'])assert.ok(drawing.text.some(a=>a.s.includes(label)),label)
    const colors=new Set()
    for(let y=360;y<1700;y+=9)for(let x=130;x<2040;x+=9){
      const start=(y*png.width+x)*4
      colors.add(png.data.subarray(start,start+3).toString('hex'))
    }
    assert.ok(colors.size>180,'布局图应含家具与建筑细节')
    return png.width+' × '+png.height+' px，'+bytes.length+' 字节，'+colors.size+' 种抽样色，源图含厨卫阳台。'
  })
  const validate=async value=>{
    const r=await room()
    for(const word of ['净起居','生活阳台','开放厨台','推门进屋','床边视角','书桌办公','正前方净距','公寓标配','个人添置','0 / 8','月均综合居住成本'])assert.ok(value.includes(word),word)
    for(const it of r.items)assert.ok(value.includes(it.name))
    return value.length
  }
  await check('Markdown','复制完整看房与采购清单',async()=>{
    await openMenu();await b(/复制完整看房与采购清单/).click()
    await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('已复制'))
    const n=await validate(await page.evaluate(()=>navigator.clipboard.readText()))
    return '系统剪贴板有 '+n+' 字，含面积、三机位、费用、清单与现场记录。'
  })
  await check('Markdown','无剪贴板权限时的复制与关闭',async()=>{
    await page.evaluate(()=>{
      window.__savedWrite=navigator.clipboard.writeText
      window.__savedExec=document.execCommand
      navigator.clipboard.writeText=async()=>{throw new DOMException('权限测试','NotAllowedError')}
      document.execCommand=()=>false
    })
    try {
      await openMenu();await b(/复制完整看房与采购清单/).click();await see(t('dialog[open]'))
      await t('dialog textarea').focus()
      await validate(await t('dialog textarea').inputValue())
      await b('关闭清单').click();await gone(t('dialog'))
    } finally {
      await page.evaluate(()=>{ navigator.clipboard.writeText=window.__savedWrite;document.execCommand=window.__savedExec })
    }
    return '可手动全选完整 Markdown，关闭后回到画布。'
  })
  await check('JSON','导出及回读 v3',async()=>{
    exportBuffer=await captureDownload(/导出可编辑方案/)
    const data=JSON.parse(exportBuffer)
    assert.equal(data.version,3)
    assert.deepEqual(data.room,await room())
    await selectPreset('area10');await closeNotice();await importRoom(exportBuffer)
    assert.deepEqual(data.room,await room())
    return '真实下载 '+exportBuffer.length+' 字节，经原生文件选择器导回，所有字段一致。'
  })
  for(const [version,presetId] of [[1,'compact'],[2,'sh-studio']]) {
    await check('兼容导入','v'+version+' JSON',async()=>{
      const baseline=version===1 ? defaults.area10 : defaults.area20
      const legacy={presetId,name:'旧房间 '+version,width:baseline.width,length:baseline.length,
        budget:baseline.budget,door:baseline.door,window:baseline.window,
        items:baseline.items.map(({ownership,locked,...old})=>old)}
      if(version===2)legacy.ensuite=baseline.ensuite
      await closeNotice()
      await importRoom({app:'RoomFit Lab',version,room:legacy})
      const r=await room()
      assert.equal(r.presetId,'custom')
      assert.deepEqual([r.width,r.length,r.name],[legacy.width,legacy.length,legacy.name])
      assert.deepEqual(r.items.map(({ownership,locked,...old})=>old),legacy.items)
      assert.equal(r.ensuite.enabled,version===2)
      assert.equal(r.kitchenette.enabled,false)
      assert.equal(r.balcony.enabled,false)
      return '旧尺寸、家具、坐标与卫浴完整保留，自定义槽保存新字段。'
    })
  }
  await check('兼容导入','非法 JSON 与未知版本',async()=>{
    const before=await ws()
    for(const bad of [Buffer.from('{bad'),{version:99,room:defaults.area20}]){
      await closeNotice();await importRoom(bad);assert.match(await txt(t('.notice')),/导入失败/)
      assert.deepEqual(await ws(),before)
    }
    await closeNotice();return '两次失败均保留工作区。'
  })
  await selectPreset('area20')
  await b('2D 平面布局').click()
}
async function keyboardEdits() {
  await selectPreset('custom')
  await b('重置当前房型').click();await closeNotice()
  await b('添加床头柜').click()
  const shape=plan.locator('[data-item-id]').first()
  await check('键盘','方向键、R、Esc、Del',async()=>{
    await shape.focus()
    const before=(await room()).items[0]
    const key=before.x+45<(await room()).width?'ArrowRight':'ArrowLeft'
    await page.keyboard.press(key)
    const moved=(await room()).items[0]
    assert.notEqual(moved.x,before.x)
    await page.keyboard.press('r')
    assert.equal((await room()).items[0].rotation,(before.rotation+90)%360)
    await page.keyboard.press('Escape');await gone(toolbar)
    await pick(shape);await shape.focus();await page.keyboard.press('Delete')
    assert.equal((await room()).items.length,0)
    return '坐标和旋转写入，取消选择与删除生效。'
  })
}



async function layout() {
  await selectPreset('area30')
  await closeNotice()
  const tab = name=>page.getByRole('tab',{name,exact:true})
  for(const [w,h] of [[1440,900],[1024,768],[768,1024],[390,844],[320,740]]) {
    await check('响应式', w+' × '+h, async()=>{
      await page.setViewportSize({width:w,height:h})
      const checkWidth=async()=>{
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'页面横向溢出')
      }
      for(const view of ['2D 平面布局','3D 等轴视角','第一视角']) {
        await b(view).click();await checkWidth()
        if(view==='2D 平面布局'){
          await pick(plan.locator('[data-item-id]').first())
          await see(toolbar)
          await toolbar.getByRole('button',{name:'解锁',exact:true}).click({trial:true})
        }
        if(view==='3D 等轴视角'){
          await b('逆时针旋转视角').click()
          await b('顺时针旋转视角').click()
        }
        if(view==='第一视角') {
          await b('书桌办公').click()
          await b(/向左转.*15/).click()
          await b(/视角回正/).click()
        }
      }
      for(const label of ['空间避坑','租金与添置','现场看房']){
        await tab(label).click()
        await checkWidth()
        const right=t('.right-column'), r=await right.boundingBox()
        assert.ok(r.x>=-1 && r.x+r.width<=w+1)
        for(const field of await right.locator('button:visible, select:visible, input:visible, summary:visible').all()){
          const bounds=await field.boundingBox()
          assert.ok(bounds && bounds.x>=-1 && bounds.x+bounds.width<=w+1,await field.getAttribute('aria-label'))
        }
      }
      await openMenu()
      for(const item of await t('#export-menu button').all())await item.click({trial:true})
      await b('导出方案').click()
      await tab('空间避坑').click()
      await b('2D 平面布局').click()
      if(w===390 || w===1440) {
        await page.evaluate(()=>scrollTo(0,0))
        await page.screenshot({path:path.join(runDir,'workspace-'+w+'.png')})
      }
      return '三视图、三面板、浮条及导出菜单均可操作；文档与字段宽度在视口内。'
    })
  }
  await page.setViewportSize({width:1500,height:950})
}
async function prepare() {
  const vite = await import(pathToFileURL(path.join(project,'node_modules/vite/dist/node/index.js')).href)
  server=await vite.preview({root:project,configFile:false,logLevel:'error',build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0,open:false},appType:'spa'})
  port=server.httpServer.address().port;origin='http://127.0.0.1:'+port
  const html=await (await fetch(origin)).text()
  const assets=[...html.matchAll(/(?:src|href)="[^"]*?assets\/([^"]+\.(js|css))"/g)].map(m=>m[1])
  assert.ok(assets.some(a=>a.endsWith('.js')) && assets.some(a=>a.endsWith('.css')))
  build=assets.map(a=>a+' · SHA-256 '+hash(fs.readFileSync(path.join(project,'dist/assets',a))))
  const bin=process.env.ROOMFIT_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser=await chromium.launch({executablePath:bin,headless:true,args:['--disable-background-networking','--disable-extensions','--no-first-run']})
  version=browser.version()
  context=await browser.newContext({viewport:{width:1500,height:950},acceptDownloads:true,permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce'})
  await context.addInitScript(()=>{
    if(location.protocol!=='http:' && location.protocol!=='https:')return
    const original=CanvasRenderingContext2D.prototype.fillText, serialize=XMLSerializer.prototype.serializeToString
    window.__pngEvidence={text:[],svg:''}
    CanvasRenderingContext2D.prototype.fillText=function(s,x,y,...rest){window.__pngEvidence.text.push({s,x,y});return original.call(this,s,x,y,...rest)}
    XMLSerializer.prototype.serializeToString=function(n){const s=serialize.call(this,n);if(n instanceof SVGSVGElement)window.__pngEvidence.svg=s;return s}
    const prior=JSON.parse(sessionStorage.getItem('qa.control-audit') || '{}')
    const present=new Set(prior.present), used=new Set(prior.used)
    const selector='button,summary,input:not([type=file]),select,textarea'
    function semantic(n) {
      let label = n.getAttribute('aria-label') || n.labels?.[0]?.textContent || n.getAttribute('title') || n.textContent.trim()
      if(n.matches('.rf-check-button'))label='诊断详情'
      if(n.matches('.rf-check-more'))label=label.replace(/\d+/g,'N')
      if(n.closest('.quick-bar'))label='浮条 '+label
      if(n.closest('.rf-inspector'))label='属性 '+label
      if(n.closest('.right-column'))label='右栏 '+label
      return label.replace(/\s+/g,' ').trim()
    }
    let queued=false
    const scan=()=>{
      queued=false
      document.querySelectorAll(selector).forEach(n=>{
        if(!n.disabled && !n.closest('[hidden]') && n.checkVisibility() && n.getBoundingClientRect().height>0)present.add(semantic(n))
      })
    }
    new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(scan)}}).observe(document,{childList:true,attributes:true,subtree:true})
    for(const event of ['click','input','change','focusin','keydown']) document.addEventListener(event,e=>{
      const n=e.target.closest?.(selector)
      if(!n || !e.isTrusted)return
      if(n.matches('button,summary') && event!=='click')return
      if(n.matches('input,select,textarea') && !n.readOnly && event==='focusin')return
      used.add(semantic(n))
    },true)
    window.__audit=()=>{scan();return {present:[...present],used:[...used],missing:[...present].filter(v=>!used.has(v))}}
    window.addEventListener('pagehide',()=>sessionStorage.setItem('qa.control-audit',JSON.stringify(window.__audit())))
  })
  context.on('page', p=>{
    p.on('pageerror',e=>errors.push('pageerror '+e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push('console.error '+m.text())})
  })
  page=await context.newPage()
  page.setDefaultTimeout(3500)
  await page.goto(origin)
  await see(t('.preset-card').first())
  ws=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
  room=async()=>{const w=await ws();return w.rooms[w.active]}
  await page.waitForFunction(k=>!!localStorage.getItem(k),key)
  plan=t('.artboard svg[aria-label="二维家具平面布局图"]')
  iso=t('.artboard svg[aria-label="三维等轴房间布局图"]')
  toolbar=page.getByRole('toolbar',{name:'所选家具快捷操作'})
}
function buildChecks() {
  const {spawnSync} = require('node:child_process')
  for (const command of ['npx.cmd tsc --noEmit','npm.cmd run build']) {
    const env={...process.env,Path:'C:\\Program Files\\nodejs;'+process.env.Path}
    const p=spawnSync(process.env.ComSpec || 'cmd.exe',['/d','/c',command],{cwd:project,env,encoding:'utf8',windowsHide:true})
    if (p.error || p.status!==0)throw Error(command+'\n'+p.stdout+'\n'+p.stderr+'\n'+(p.error||''))
    console.log(command, p.stdout)
    results.push(['构建',command,'PASS','退出码 0。'])
  }
}
function writeReport() {
  const failed=results.filter(row=>row[2]!=='PASS').length
  const esc=s=>clean(s).replaceAll('|','\\|')
  const lines=['# RoomFit Lab v3 按钮验证报告','',
    '**'+(results.length-failed)+' 项通过，'+failed+' 项失败。**','',
    '- 测试时间为 '+new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（上海）。',
    '- Playwright 控制本机 Google Chrome '+version+'，从独立浏览器上下文访问 Vite 提供的生产目录 \`dist/\`。',
    '- 实际操作鼠标、键盘、文件选择器与系统剪贴板，并回读 PNG 像素、JSON、DOM 和每个房型的本地存档。',
    '- 用 \`npm.cmd run verify:v3\` 可重新构建并验证。可用 \`ROOMFIT_CHROME\` 指定 Chrome 路径，\`ROOMFIT_QA_DIR\` 指定运行记录目录。',
    '- 本次截图、下载样本和逐项结果位于 \`'+runDir.replaceAll('\\','/')+'\`。',
    ...(build||[]).map(asset=>'- \`'+asset+'\`'),'',
    '| 序号 | 区域 | 验证项目 | 结果 | 实际观测 |','| ---: | --- | --- | :---: | --- |',
    ...results.map((row,i)=>'| '+(i+1)+' | '+row.map(esc).join(' | ')+' |'),'']
  fs.writeFileSync(path.join(project,'button_test_report.md'),lines.join('\n').replaceAll('\\\x60','\x60'))
}
async function run() {
  let failure
  const only=process.env.ROOMFIT_QA_SECTION
  try {
    if(!only)buildChecks()
    await prepare()
    if(only && only!=='basic') {
      for(const [id] of presets) {await selectPreset(id);defaults[id]=await room()}
    }
    const h={page,b,t,check,room,ws,selectPreset,selectValue,plan,iso,num,pressed,see,gone,defaults,runDir,importRoom,closeNotice,accordions}
    const suites={
      basic,structure:()=>require('./verify-structure.cjs')(h),
      camera:async()=>{await selectPreset('area20');await camera()},
      first:firstPerson,
      furniture:async()=>{await catalog();await actions();await ownership();await dragChecks();await keyboardEdits()},
      lifecycle:()=>require('./verify-lifecycle.cjs')(h),
      files:exportsAndImports,layout,projection:()=>require('./verify-projection.cjs')(h),
    }
    for (const [name,suite] of Object.entries(suites)) {
      if(only && only!==name)continue
      console.log('SUITE',name)
      await suite()
    }
    if(!only)await check('完整性','实操控件事件覆盖',async()=>{
      const audit=await page.evaluate(()=>window.__audit())
      fs.writeFileSync(path.join(runDir,'controls.json'),JSON.stringify(audit,null,2))
      assert.deepEqual(audit.missing,[])
      return audit.present.length+' 类可用 HTML 按钮、折叠标题和表单控件均记录到操作；两个图纸的家具另按型号执行命中测试。'
    })
    await check('运行时','页面异常与控制台错误',async()=>{
      assert.deepEqual(errors,[]);return 'console.error = 0，pageerror = 0。'
    })
  } catch(e) {
    failure=e
    if(!results.some(row=>row[2]==='FAIL'))results.push(['执行','异常','FAIL',String(e.message)])
    if(page) {
      await page.screenshot({path:path.join(runDir,'failure.png')}).catch(()=>{})
      fs.writeFileSync(path.join(runDir,'failure.html'),await page.content().catch(()=>''))
    }
  } finally {
    await browser?.close()
    if(server) {
      await server.close()
      await check('预览服务','关闭临时服务器',async()=>{
        const stopped=await fetch(origin,{signal:AbortSignal.timeout(800)}).then(()=>false,()=>true)
        assert.ok(stopped)
        return '服务已停止，重新连接 127.0.0.1:'+port+' 被拒绝。'
      })
    }
    fs.writeFileSync(path.join(runDir,'results.json'),JSON.stringify({version,build,errors,results},null,2))
    if(!only)writeReport()
  }
  if(failure)throw failure
  console.log('ALL PASS',results.length,runDir)
}
run().catch(e=>{console.error('FAILED',runDir,e);process.exitCode=1})

