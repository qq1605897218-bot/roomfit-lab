#!/usr/bin/env node
/**
 * RoomFit Lab — 上海周边房租变动检测与热更新脚本
 *
 * 用法：
 *   1) 检查当前基准数据与健康状态：
 *      node scripts/update-shanghai-rents.mjs --check
 *   2) 传入最新采集的 JSON 文件（仅在价格有真实变动时更新 public/data 与 dist/data 并写入 changelog）：
 *      node scripts/update-shanghai-rents.mjs --apply path/to/latest-rents.json
 *   3) 通过 stdin 传入 JSON patch（格式：{ "sourceSummary"?: string, "updates": [{ "areaId": "pudong-zhangjiang", "tier": "area20", "market": 4700, "affordable"?: 4050 }] }）：
 *      echo '...' | node scripts/update-shanghai-rents.mjs --stdin
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(__dirname, '..')
const publicFile = path.join(projectRoot, 'public', 'data', 'rent-benchmarks.json')
const distFile = path.join(projectRoot, 'dist', 'data', 'rent-benchmarks.json')

function shanghaiNow() {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date())
  const get = type => parts.find(p => p.type === type)?.value ?? '00'
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    timestamp: `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`,
  }
}

function readBenchmarks() {
  if (!fs.existsSync(publicFile)) {
    throw new Error(`未找到基准文件：${publicFile}`)
  }
  return JSON.parse(fs.readFileSync(publicFile, 'utf8'))
}

function syncDist(content) {
  const distDir = path.dirname(distFile)
  if (fs.existsSync(path.join(projectRoot, 'dist'))) {
    fs.mkdirSync(distDir, { recursive: true })
    fs.writeFileSync(distFile, content, 'utf8')
    return true
  }
  return false
}

function applyUpdates(current, payload) {
  const updates = Array.isArray(payload?.updates) ? payload.updates : []
  const changes = []
  const next = structuredClone(current)

  for (const area of next.areas) {
    for (const tier of Object.values(area.rents)) {
      tier.delta = 0
    }
  }

  for (const item of updates) {
    const area = next.areas.find(a => a.id === item.areaId)
    if (!area || !area.rents[item.tier]) continue
    const slot = area.rents[item.tier]
    const prevMarket = Number(slot.market)
    const prevAff = Number(slot.affordable)
    const nextMarket = typeof item.market === 'number' && Number.isFinite(item.market) ? Math.round(item.market) : prevMarket
    const nextAff = typeof item.affordable === 'number' && Number.isFinite(item.affordable)
      ? Math.round(item.affordable)
      : Math.round(nextMarket * 0.85 / 50) * 50

    if (nextMarket !== prevMarket || nextAff !== prevAff) {
      const diff = nextMarket - prevMarket
      slot.market = nextMarket
      slot.affordable = nextAff
      slot.delta = diff
      if (typeof item.range === 'string' && item.range.trim()) slot.range = item.range.trim()
      changes.push({
        areaId: area.id,
        areaName: area.name,
        tier: item.tier,
        prevMarket,
        nextMarket,
        delta: diff,
        prevAff,
        nextAff,
      })
    }
  }

  if (changes.length === 0) {
    return { changed: false, changes, next: current }
  }

  const now = shanghaiNow()
  next.updatedAt = now.timestamp
  if (typeof payload.sourceSummary === 'string' && payload.sourceSummary.trim()) {
    next.sourceSummary = payload.sourceSummary.trim()
  }
  const summaryText = changes
    .map(c => `${c.areaName}(${c.tier}): ¥${c.prevMarket}→¥${c.nextMarket} (${c.delta >= 0 ? '+' : ''}¥${c.delta})`)
    .join('；')
  next.changelog = [{ date: now.date, summary: summaryText }, ...(next.changelog || [])].slice(0, 30)

  const serialized = JSON.stringify(next, null, 2) + '\n'
  fs.writeFileSync(publicFile, serialized, 'utf8')
  const syncedDist = syncDist(serialized)
  return { changed: true, changes, syncedDist, updatedAt: next.updatedAt }
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8').trim()
}

async function main() {
  const args = process.argv.slice(2)
  const current = readBenchmarks()

  if (args.includes('--check') || args.length === 0) {
    const serialized = JSON.stringify(current, null, 2) + '\n'
    const syncedDist = syncDist(serialized)
    console.log(JSON.stringify({
      status: 'ok',
      city: current.city,
      updatedAt: current.updatedAt,
      areasCount: current.areas.length,
      syncedDist,
    }, null, 2))
    return
  }

  let raw = ''
  if (args.includes('--stdin')) {
    raw = await readStdin()
  } else {
    const idx = args.indexOf('--apply')
    const filePath = idx >= 0 ? args[idx + 1] : args[0]
    if (!filePath) throw new Error('请指定 JSON 文件路径，或使用 --stdin / --check')
    raw = fs.readFileSync(path.resolve(filePath), 'utf8')
  }

  const payload = JSON.parse(raw.replace(/^\uFEFF/, ''))
  const result = applyUpdates(current, payload)
  console.log(JSON.stringify(result, null, 2))
}

main().catch(err => {
  console.error('[update-shanghai-rents] 失败：', err instanceof Error ? err.message : err)
  process.exit(1)
})
