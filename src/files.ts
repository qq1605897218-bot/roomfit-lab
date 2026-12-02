import { CORNER_LABELS, MODE_NAMES, VIEWING_CHECKS, discountLabel, leaseCosts, roomAreas, secondFloorHeight, type Room, type Report } from './model'
import { cameraFindings } from './firstPersonGeometry'

const money = (value: number) => '¥' + value.toLocaleString('zh-CN')

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename.replace(/[\\/:*?"<>|]/g, '-')
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function exportJSON(room: Room) {
  const contents = JSON.stringify({ app: 'RoomFit Lab', version: 6, room }, null, 2)
  download(new Blob([contents], { type: 'application/json;charset=utf-8' }), room.name + '-RoomFit.json')
}

export function checklist(room: Room, report: Report) {
  const text = (name: string) => name.replace(/[\r\n]+/g, ' ')
  const wallLabels = { top: '上墙', bottom: '下墙', left: '左墙', right: '右墙' }
  const levels = { pass: '通过', fail: '风险', warn: '注意', info: '建议' }
  const { gross, net, ensuite, advertised, firstFloor, secondFloor } = roomAreas(room)
  const bath = room.ensuite
  const costs = leaseCosts(room)
  const { lease } = room
  const shopping = room.items.filter(i => i.ownership === 'tenant')
  const standard = room.items.filter(i => i.ownership === 'landlord')
  return [
    '# ' + text(room.name) + ' · 完整看房与布局报告',
    '',
    room.loft.enabled
      ? `复式 · ${room.width} × ${room.length} cm · 1F ${firstFloor.toFixed(2)}㎡ + 2F阁楼 ${secondFloor.toFixed(2)}㎡ = 合计 ${gross.toFixed(2)}㎡ · 净起居 ${net.toFixed(2)}㎡`
      : `房间 ${room.width} × ${room.length} cm · 建面参考约 ${advertised.toFixed(0)} m² · 实测套内 ${gross.toFixed(2)} m² · 净起居可用 ${net.toFixed(2)} m²`,
    ...(room.loft.enabled ? [`总层高 ${room.loft.totalHeight} cm · 一层净高 ${room.loft.firstFloorHeight} cm · 楼板 15 cm · 二层净高 ${secondFloorHeight(room)} cm · 阁楼进深 ${room.loft.mezzanineDepth} cm · ${room.loft.stairSide === 'left' ? '左' : '右'}侧楼梯`] : []),
    bath.enabled
      ? `${bath.wetDrySeparated ? '干湿分离独卫' : '普通独卫'} · ${CORNER_LABELS[bath.corner]} · ${bath.width} × ${bath.depth} cm（${ensuite.toFixed(2)} m²）· ${bath.hasWindow ? '明卫（有窗）' : '暗卫（无窗）'} · ${bath.doorSide === 'vertical' ? '竖墙开门' : '横墙开门'}，门宽 ${bath.doorWidth} cm。`
      : '独立卫浴 · 无独卫',
    `房门位于${wallLabels[room.door.wall]}，宽 ${room.door.width} cm。窗户朝${room.window.orientation}。`,
    room.kitchenette.enabled ? `${room.kitchenette.stoveType === 'gas' ? '明火灶台' : '电磁炉'} · ${wallLabels[room.kitchenette.wall]} · ${room.kitchenette.length} × ${room.kitchenette.depth} cm · ${room.kitchenette.hasExhaust ? '有' : '无'}独立油烟机` : '无灶台',
    room.balcony.enabled ? `生活阳台 · ${wallLabels[room.balcony.wall]} · 进深 ${room.balcony.depth} cm · ${room.balcony.enclosed ? '封闭' : '开放'}` : '无生活阳台',
    `${MODE_NAMES[room.mode]} · RoomFit 评分 ${report.score}/100 · ${report.status} · 净可用面积占用率 ${report.occupancy}%`,
    '',
    '## 全屋整体漫游 · 各层回中位置',
    ...cameraFindings(room).map(f => `- ${f.name} · 眼高 ${f.eye} cm · 正前方净距 ${f.clearance} cm · ${f.assessment} · ${f.daylight}`),
    '',
    '## 租金与入住成本',
    `月租 ${money(lease.monthlyRent)} · 市场参考 ${money(lease.marketRent)} · ${discountLabel(costs.discount)}`,
    `押金 ${lease.depositMonths} 个月 · 每 ${lease.payMonths} 个月付租 · ${lease.utilities === 'commercial' ? '商水商电' : '民水民电'}`,
    `每月物业 ${money(lease.propertyFee)} · 宽带 ${money(lease.broadband)} · 估算水电 ${money(costs.utilityCost)}`,
    `首期租金 + 押金 + 个人添置 = ${money(costs.upfront)} · 月均综合居住成本 ${money(costs.monthly)}`,
    `按本模式每月 ${costs.kwh} 度电、${costs.water} m³ 水估算，实际费用以账单为准。`,
    ...(costs.discount > 9 ? ['- 租金高于上海面向社会供应保租房的九折参考线。'] : []),
    ...(lease.depositMonths > 1 ? ['- 押金超过上海保租房一个月租金的上限。'] : []),
    ...(lease.payMonths > 3 ? ['- 首期预收租金超过上海保租房一个季度的上限。'] : []),
    '',
    `## 公寓标配（${standard.length} 件 · ¥0）`,
    ...standard.map(i => `- ${room.loft.enabled ? i.floor + 'F ' : ''}${text(i.name)} · ${i.locked ? '锁定' : '已解锁'} · ¥0`),
    '',
    `## 个人添置（${shopping.length} 件）`,
    ...(shopping.length ? shopping.map(item =>
      `- [ ] ${room.loft.enabled ? item.floor + 'F ' : ''}${text(item.name)} · ${item.width} × ${item.depth} × ${item.height} cm · ${money(item.price)}`
    ) : ['暂无个人添置。']),
    '',
    `合计 ${money(report.total)} / 预算 ${money(room.budget)} · ${report.total > room.budget ? '超支' : '剩余'} ${money(Math.abs(room.budget - report.total))}`,
    '',
    '## 避坑体检',
    ...report.checks.map(check => `- [${levels[check.level]}] ${check.title}：${check.detail}`),
    '',
    `## 现场看房 · 已核验 ${room.viewing.filter(v => v.checked).length} / ${VIEWING_CHECKS.length} 项`,
    ...VIEWING_CHECKS.map(c => {
      const v = room.viewing.find(entry => entry.id === c.id)
      return `- [${v?.checked ? 'x' : ' '}] ${c.title} · ${!v?.checked ? '待核验' : v.status === 'issue' ? '发现问题' : '通过'}${v?.note ? ' · ' + text(v.note) : ''}`
    }),
  ].join('\n')
}

export function exportMarkdown(room: Room, report: Report) {
  download(new Blob([checklist(room, report)], { type: 'text/markdown;charset=utf-8' }), room.name + '-看房报告.md')
}

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const prior = document.activeElement
    const field = document.createElement('textarea')
    field.value = value
    field.style.cssText = 'position:fixed;top:0;left:-10000px'
    document.body.append(field)
    field.select()
    let copied = false
    try { copied = document.execCommand('copy') } catch { copied = false }
    finally {
      field.remove()
      if (prior instanceof HTMLElement) prior.focus({ preventScroll: true })
    }
    return copied
  }
}

export async function exportPNG(svg: SVGSVGElement, room: Room, report: Report) {
  const areas = roomAreas(room)
  const content = svg.cloneNode(true) as SVGSVGElement
  const viewBox = content.getAttribute('data-export-viewbox') || content.getAttribute('viewBox')
  if (viewBox) content.setAttribute('viewBox', viewBox)
  content.setAttribute('width', '1952')
  content.setAttribute('height', '1400')
  content.removeAttribute('class')
  content.removeAttribute('style')
  const serialized = new XMLSerializer().serializeToString(content)
  const url = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 2160
    canvas.height = 1952
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('浏览器未能建立 PNG 画布。')
    ctx.scale(2, 2)
    ctx.fillStyle = '#f7f6f2'
    ctx.fillRect(0, 0, 1080, 976)
    const font = '"Microsoft YaHei", "PingFang SC", sans-serif'
    ctx.font = 'bold 19px ' + font
    ctx.fillStyle = '#976b44'
    const floor = room.loft.enabled ? (svg.dataset.floor === '2' ? '2F 二层阁楼' : '1F 一层') : '平层'
    ctx.fillText('RoomFit Lab  /  空间布局图   v6.0  ·  ' + floor, 52, 52)
    ctx.font = 'bold 34px ' + font
    ctx.fillStyle = '#1c1917'
    ctx.fillText(room.name, 52, 105, 950)
    ctx.font = '18px ' + font
    ctx.fillStyle = '#6a625a'
    ctx.fillText(`${room.width} × ${room.length} cm   ·   ${room.ensuite.enabled ? (room.ensuite.hasWindow ? '明卫' : '暗卫') + ' ' + areas.ensuite.toFixed(2) + ' m²' : '无独卫'}   ·   窗户朝${room.window.orientation}   ·   ${room.items.length} 件家具`, 52, 141)
    ctx.fillStyle = '#f1efe6'
    ctx.fillRect(40, 166, 1000, 712)
    ctx.drawImage(image, 52, 172, 976, 700)
    ctx.fillStyle = '#785a40'
    ctx.font = 'bold 20px ' + font
    const areaText = room.loft.enabled
      ? `1F ${areas.firstFloor.toFixed(2)}㎡ + 2F ${areas.secondFloor.toFixed(2)}㎡ = 合计 ${areas.gross.toFixed(2)}㎡`
      : `实测套内 ${areas.gross.toFixed(2)} m²   /   净起居 ${areas.net.toFixed(2)} m²`
    ctx.fillText(areaText, 52, 917)
    ctx.font = '15px ' + font
    ctx.fillText(`体检 ${report.score}/100  ·  ${report.status}`, 52, 945)
    ctx.fillStyle = '#484039'
    ctx.textAlign = 'right'
    ctx.font = '18px ' + font
    ctx.fillText(`个人添置 ${money(report.total)}  /  预算 ${money(room.budget)}`, 1028, 917)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('PNG 编码失败。')
    download(blob, room.name + (room.loft.enabled ? '-' + floor.slice(0, 2) : '') + '-布局图@2x.png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
