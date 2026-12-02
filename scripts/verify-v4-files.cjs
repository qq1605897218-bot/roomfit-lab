const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')

module.exports = async function({ page,context,b,tab,room,ws,selectPreset,check,runDir,importRoom,num }) {
  const open = async () => {
    await b('导出报告').click()
    assert.equal(await b('导出报告').getAttribute('aria-expanded'),'true')
  }
  const download = async (selector, extension, prefix='') => {
    await open()
    const pending = page.waitForEvent('download')
    await b(selector).click()
    const file = await pending
    assert.equal(await file.failure(), null)
    assert.ok(file.suggestedFilename().endsWith(extension))
    const location = path.join(runDir, prefix + file.suggestedFilename())
    await file.saveAs(location)
    return fs.readFileSync(location)
  }
  await check('页首','导出菜单的三种关闭操作', async()=>{
    for(const close of [()=>b('导出报告').click(),()=>page.keyboard.press('Escape'),()=>page.locator('h1').click()]) {
      await open()
      assert.equal(await page.locator('#export-menu button').count(),4)
      await close()
      assert.ok(await page.locator('#export-menu').isHidden())
    }
    return '重复点击、Esc 和外部点击都关闭菜单。'
  })
  await page.evaluate(()=>{
    window.pngEvidence={text:[],floor:null}
    const serialize=XMLSerializer.prototype.serializeToString
    XMLSerializer.prototype.serializeToString=function(node) {
      if(node instanceof SVGSVGElement) window.pngEvidence.floor=node.dataset.floor
      return serialize.call(this,node)
    }
    const fill=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(...args) {
      window.pngEvidence.text.push(args[0]); return fill.apply(this,args)
    }
  })
  const original=await room()
  const pngs=[]
  for(const floor of [1,2]) await check('PNG','导出 '+floor+'F 平面',async()=>{
    await b('2D 平面').click()
    await b(floor===1?'1F 一层':'2F 二层阁楼').click()
    if(floor===2) await b('第一视角').click()
    await page.evaluate(()=>window.pngEvidence.text=[])
    const bytes=await download(/导出高清布局图/,'.png')
    pngs.push(bytes)
    const png=PNG.sync.read(bytes)
    assert.deepEqual([png.width,png.height],[2160,1952])
    const sampled=new Set()
    for(let y=420;y<1600;y+=13) for(let x=400;x<1750;x+=13) {
      const i=(y*png.width+x)*4
      sampled.add(png.data.readUInt32BE(i))
    }
    assert.ok(sampled.size>60)
    const info=await page.evaluate(()=>window.pngEvidence)
    assert.equal(info.floor,String(floor))
    for(const value of ['v4.0',floor+'F','20.16','12.42','32.58']) assert.ok(info.text.some(row=>row.includes(value)),value)
    if(floor===2) assert.ok(!pngs[0].equals(bytes))
    return '实际 PNG 2160×1952。读取 '+sampled.size+' 种图内像素颜色，并核对页眉楼层与 32.58㎡ 合计面积。'
  })
  let md, json
  await check('Markdown','下载与报告内容',async()=>{
    md=(await download(/下载看房报告/,'.md')).toString('utf8')
    for(const needle of ['1F 20.16㎡ + 2F阁楼 12.42㎡ = 合计 32.58㎡','190 cm','楼梯','商住','1F 推门仰望挑高','2F 阁楼俯瞰客厅','租金','现场看房','2F ']) assert.ok(md.includes(needle),needle)
    return md.split('\n').length+' 行，含两层面积、净高、双层家具、机位、预算与看房清单。'
  })
  await check('剪贴板','复制报告及手动复制回退',async()=>{
    await open(); await b('复制报告文本').click()
    assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),md)
    await page.evaluate(()=>{
      navigator.clipboard.writeText=async()=>{ throw new Error('permission denied') }
      const exec=document.execCommand.bind(document)
      document.execCommand=(cmd,...args)=>cmd==='copy'?false:exec(cmd,...args)
    })
    await open(); await b('复制报告文本').click()
    const field=page.getByRole('textbox',{name:'完整看房与布局报告'})
    assert.equal(await field.inputValue(),md)
    await field.focus()
    assert.equal(await field.evaluate(n=>n.selectionEnd-n.selectionStart),md.length)
    await b('关闭清单').click()
    assert.ok(await field.isHidden())
    return '系统剪贴板逐字等于下载的 Markdown。模拟拒绝后手动复制框完整选中，关闭按钮可用。'
  })
  await check('JSON','导出、导入与刷新后恢复',async()=>{
    json=JSON.parse((await download(/导出可编辑方案/,'.json')).toString('utf8'))
    assert.equal(json.version,4); assert.deepEqual(json.room,original)
    await selectPreset('custom')
    await importRoom(json)
    assert.deepEqual(await room(),original)
    await page.reload()
    assert.equal((await ws()).active,'loft35')
    assert.deepEqual(await room(),original)
    return 'JSON 带 v4 schema，全部家具位置、归属与楼层、结构、租金和八项看房记录逐字段一致。'
  })
  await check('存档','五个预设独立保存与局部重置',async()=>{
    const expected={}, saved={}
    for(const id of ['area10','area20','area30','loft35','custom']) {
      await selectPreset(id)
      const r=await room()
      expected[id]=r.width+10; await num('房间宽度',expected[id])
      assert.equal((await room()).width,expected[id])
      saved[id]=await room()
    }
    await page.reload()
    for(const id of Object.keys(expected)) { await selectPreset(id); assert.deepEqual(await room(),saved[id]) }
    await b('重置当前房型').click()
    assert.equal((await room()).width,320)
    await b('关闭提示').click()
    const w=await ws()
    for(const id of ['area10','area20','area30','loft35']) assert.deepEqual(w.rooms[id],saved[id])
    return '修改并刷新五个户型，只重置当前自定义户型，其余四个草稿逐字段保留。'
  })
  await selectPreset('area20')
  const legacy=await room()
  delete legacy.loft
  for(const item of legacy.items) delete item.floor
  for(const version of [1,2,3]) await check('导入兼容','v'+version+' JSON',async()=>{
    const payload=structuredClone(legacy)
    if(version<=2) {
      payload.presetId=version===1?'compact':'bj-ensuite'
      for(const field of ['lease','viewing','kitchenette','balcony','mode','template']) delete payload[field]
      if(version===1) delete payload.ensuite
      for(const item of payload.items) {delete item.ownership;delete item.locked}
    }
    payload.name='旧方案 '+version
    await importRoom({version,room:payload})
    const r=await room()
    assert.equal(r.name,payload.name); assert.equal(r.loft.enabled,false)
    assert.equal(r.items.length,payload.items.length); assert.ok(r.items.every(i=>i.floor===1))
    return '旧平层家具默认属于 1F，尺寸、名称和件数恢复。'
  })
  await check('导入校验','损坏文件及未知版本',async()=>{
    const before=await room()
    for(const bad of [Buffer.from('{'),{version:88,room:before}]) {
      await importRoom(bad)
      assert.match(await page.locator('.notice').innerText(),/导入失败/)
      assert.deepEqual(await room(),before)
    }
    return '两次错误都有可读提示，当前方案完整保留。'
  })
  await check('本地迁移','迁入 v3 工作区并保留原存档',async()=>{
    const old={version:3,active:'area20',rooms:{area20:legacy}}
    await page.evaluate(value=>{
      localStorage.removeItem('roomfit-lab.workspace.v4')
      localStorage.setItem('roomfit-lab.workspace.v3',JSON.stringify(value))
    },old)
    await page.reload()
    const migrated=await ws(); assert.equal(migrated.version,4);assert.equal(migrated.active,'area20')
    assert.equal(migrated.rooms.area20.items.length,old.rooms.area20.items.length)
    assert.ok(migrated.rooms.area20.items.every(i=>i.floor===1))
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('roomfit-lab.workspace.v3'))),old)
    return '刷新时自动生成 v4 工作区。旧存档原样保留。'
  })
}
