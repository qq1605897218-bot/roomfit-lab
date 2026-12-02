import { useCallback, useEffect, useMemo, useState } from 'react'
import { roomAreas, type Room } from './model'
import { resolveApiBase } from './cloudApi'

const tiers = ['area10', 'area20', 'area30', 'loft35'] as const
type Tier = typeof tiers[number]
type RentPrice = { market: number; affordable: number; delta: number; range: string }
type District = {
  id: string; district: string; name: string; tierGroup: string; metroLines: string[]
  hasMajorHub: boolean; x: number; y: number; rents: Record<Tier, RentPrice>
}
type WorkHub = { id: string; name: string; districtId: string; x: number; y: number }
type Dataset = { updatedAt: string; areas: District[]; workHubs: WorkHub[]; changelog: { summary: string }[] }

// Vite embeds the full public dataset at build time, including all 16 districts and 10 hubs.
// This snapshot works before the request completes and when the feed is unavailable.
declare const __ROOMFIT_RENT_SNAPSHOT__: Dataset
const snapshot = __ROOMFIT_RENT_SNAPSHOT__
const districtKey = 'roomfit-lab.rent-district'
const prefsKey = 'roomfit-lab.rent-preferences'
const legacyDistricts: Record<string, string> = {
  'pudong-zhangjiang': 'pudong', 'xuhui-caohejing': 'xuhui', 'jingan-core': 'jingan',
  'minhang-xinzhuang': 'minhang', 'suburb-newtown': 'songjiang',
}
export const tierNames: Record<Tier, string> = {
  area10: '10㎡ 单间', area20: '20㎡ 独卫', area30: '30㎡ 阳台', loft35: '35㎡ 复式',
}
export const metroOptions = [
  { meters: 300, minutes: 4, factor: 1.18, access: '步行', premium: '+18%' },
  { meters: 500, minutes: 7, factor: 1.10, access: '步行', premium: '+10%' },
  { meters: 800, minutes: 10, factor: 1, access: '步行', premium: '基准' },
  { meters: 1200, minutes: 15, factor: .92, access: '接驳', premium: '−8%' },
] as const
export const commercialOptions = [
  { id: 'core', label: '需要核心商圈', factor: 1.08, premium: '+8%' },
  { id: 'basic', label: '基础商超即可', factor: 1, premium: '基准' },
  { id: 'quiet', label: '安静省钱优先', factor: .95, premium: '−5%' },
] as const
type Metro = typeof metroOptions[number]
type Commercial = typeof commercialOptions[number]
type Preferences = { hubId: string; meters: Metro['meters']; commercialId: Commercial['id'] }
const defaultPreferences: Preferences = { hubId: 'lujiazui', meters: 800, commercialId: 'basic' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const isText = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isRent = (value: unknown): value is number => isFiniteNumber(value) && value >= 1 && value <= 99999999

function isPrice(value: unknown): value is RentPrice {
  return isRecord(value) && isRent(value.market) && isRent(value.affordable) && isFiniteNumber(value.delta) && isText(value.range)
}
function isDistrict(value: unknown): value is District {
  if (!isRecord(value) || !isText(value.id) || !isText(value.district) || !isText(value.name) || !isText(value.tierGroup)
    || typeof value.hasMajorHub !== 'boolean' || !isFiniteNumber(value.x) || !isFiniteNumber(value.y)
    || !Array.isArray(value.metroLines) || !value.metroLines.length || !value.metroLines.every(isText)) return false
  const rents = value.rents
  return isRecord(rents) && tiers.every(tier => isPrice(rents[tier]))
}
function isDataset(value: unknown): value is Dataset {
  if (!isRecord(value) || !isText(value.updatedAt) || !Array.isArray(value.areas) || !Array.isArray(value.workHubs)
    || !Array.isArray(value.changelog) || !value.changelog.every(entry => isRecord(entry) && isText(entry.summary))) return false
  const { areas, workHubs } = value
  return areas.length === snapshot.areas.length && areas.every(isDistrict)
    && snapshot.areas.every(expected => areas.some(area => area.id === expected.id))
    && workHubs.length === snapshot.workHubs.length
    && workHubs.every(hub => isRecord(hub) && isText(hub.id) && isText(hub.name) && isFiniteNumber(hub.x) && isFiniteNumber(hub.y)
      && areas.some(area => area.id === hub.districtId))
    && snapshot.workHubs.every(expected => workHubs.some(hub => hub.id === expected.id))
}

function roomTier(room: Room): Tier {
  if (room.loft.enabled) return 'loft35'
  const area = roomAreas(room).firstFloor
  if (area <= 15) return 'area10'
  return area <= 25 ? 'area20' : 'area30'
}

function readPreferences(): Preferences {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(prefsKey) || '{}')
    if (!isRecord(saved)) return defaultPreferences
    return {
      hubId: snapshot.workHubs.find(hub => hub.id === saved.hubId)?.id ?? defaultPreferences.hubId,
      meters: metroOptions.find(option => option.meters === saved.meters)?.meters ?? defaultPreferences.meters,
      commercialId: commercialOptions.find(option => option.id === saved.commercialId)?.id ?? defaultPreferences.commercialId,
    }
  } catch { return defaultPreferences }
}
function readDistrict() {
  try {
    const stored = localStorage.getItem(districtKey) || 'pudong'
    return legacyDistricts[stored] ?? stored
  } catch { return 'pudong' }
}

export type FeatureAdjustment = {
  factor: number
  tags: { label: string; tone: 'premium' | 'discount' | 'neutral' }[]
}

export function roomFeatureAdjustment(room: Room): FeatureAdjustment {
  const tags: FeatureAdjustment['tags'] = []
  let factor = 1

  if (!room.ensuite.enabled) {
    factor *= 0.84
    tags.push({ label: '无独卫 −16%', tone: 'discount' })
  } else if (room.ensuite.wetDrySeparated) {
    factor *= 1.06
    tags.push({ label: '干湿分离 +6%', tone: 'premium' })
  } else {
    tags.push({ label: '普通独卫 基准', tone: 'neutral' })
  }

  if (!room.kitchenette.enabled || room.kitchenette.stoveType === 'none') {
    factor *= 0.94
    tags.push({ label: '无灶台 −6%', tone: 'discount' })
  } else if (room.kitchenette.stoveType === 'gas') {
    factor *= 1.05
    tags.push({ label: '明火灶台 +5%', tone: 'premium' })
  } else {
    tags.push({ label: '电磁炉 基准', tone: 'neutral' })
  }

  return { factor, tags }
}

function matchDistrict(
  district: District,
  tier: Tier,
  hub: WorkHub,
  hubDistrict: District,
  metro: Metro,
  commercial: Commercial,
  featureFactor: number,
) {
  const base = district.rents[tier]
  const factor = metro.factor * commercial.factor * featureFactor
  const price = { market: Math.round(base.market * factor), affordable: Math.round(base.affordable * factor) }

  // Coordinates are schematic. Allow a station wait and one interchange when the two
  // areas share no listed service. Jinshan and Chongming also need a regional connection.
  const distance = Math.hypot(district.x - hub.x, district.y - hub.y)
  const sharesLine = district.metroLines.some(line => hubDistrict.metroLines.includes(line))
  const regionalAccess = district.id === 'chongming' ? 18 : district.id === 'jinshan' ? 8 : 0
  const rail = Math.max(6, Math.round(5 + distance * 1.35 + (sharesLine ? 0 : 6) + regionalAccess))
  const commute = rail + metro.minutes

  // Rank in equivalent commute minutes. Quiet/budget searches give monthly cost a
  // larger weight and favor districts outside the major commercial centers.
  const costWeight = commercial.id === 'quiet' ? 140 : 380
  const mismatch = commercial.id === 'core' && !district.hasMajorHub ? 20
    : commercial.id === 'quiet' && district.hasMajorHub ? 12 : 0
  const score = commute + price.market / costWeight + mismatch
  return { district, price, rail, walk: metro.minutes, commute, score }
}

export function useRentBenchmarks(room: Room) {
  const [dataset, setDataset] = useState(snapshot)
  const [offline, setOffline] = useState(false)
  const [districtId, selectDistrict] = useState(readDistrict)
  const [preferences, setPreferences] = useState(readPreferences)
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      const apiBase = resolveApiBase()
      const endpoints = [`${apiBase}/api/rents`, './data/rent-benchmarks.json']
      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, { cache: 'no-cache', signal: controller.signal })
          if (!response.ok) continue
          const data: unknown = await response.json()
          if (!isDataset(data)) continue
          if (!controller.signal.aborted) {
            setDataset(data)
            setOffline(false)
          }
          return
        } catch {
          /* Fall through to next endpoint or build-time snapshot. */
        }
      }
      if (!controller.signal.aborted) setOffline(true)
    }
    void refresh()
    return () => controller.abort()
  }, [])

  const tier = roomTier(room)
  const features = useMemo(
    () => roomFeatureAdjustment(room),
    [room.ensuite.enabled, room.ensuite.wetDrySeparated, room.kitchenette.enabled, room.kitchenette.stoveType],
  )
  const hub = dataset.workHubs.find(item => item.id === preferences.hubId) ?? dataset.workHubs[0]
  const metro = metroOptions.find(item => item.meters === preferences.meters) ?? metroOptions[2]
  const commercial = commercialOptions.find(item => item.id === preferences.commercialId) ?? commercialOptions[1]
  const matches = useMemo(() => {
    const hubDistrict = dataset.areas.find(area => area.id === hub.districtId)!
    return dataset.areas.map(district => matchDistrict(district, tier, hub, hubDistrict, metro, commercial, features.factor))
  }, [dataset, tier, hub, metro, commercial, features.factor])
  const recommended = useMemo(() => [...matches].sort((a, b) => a.score - b.score || a.commute - b.commute).slice(0, 3), [matches])
  const selected = matches.find(match => match.district.id === districtId)
    ?? matches.find(match => match.district.id === 'pudong') ?? matches[0]
  const { district, price } = selected
  useEffect(() => {
    try {
      localStorage.setItem(districtKey, district.id)
      localStorage.setItem(prefsKey, JSON.stringify(preferences))
    } catch { /* Preferences still work in this session if storage is unavailable. */ }
  }, [district.id, preferences])

  const updatePreferences = useCallback((patch: Partial<Preferences>) => {
    setPreferences(previous => ({ ...previous, ...patch }))
  }, [])
  const applyCloudPreferences = useCallback((cloud: {
    districtId: string
    hubId: string
    meters: number
    commercialId: string
  }) => {
    const validDistrict = dataset.areas.find(a => a.id === cloud.districtId)?.id
    if (validDistrict) selectDistrict(validDistrict)
    setPreferences(prev => ({
      hubId: dataset.workHubs.find(h => h.id === cloud.hubId)?.id ?? prev.hubId,
      meters: metroOptions.find(m => m.meters === cloud.meters)?.meters ?? prev.meters,
      commercialId: commercialOptions.find(c => c.id === cloud.commercialId)?.id ?? prev.commercialId,
    }))
  }, [dataset.areas, dataset.workHubs])
  return {
    dataset, district, shortName: district.district.replace(/(新区|区)$/, ''), price, tier, offline,
    features, hub, metro, commercial, selected, matches, recommended, selectDistrict, updatePreferences,
    applyCloudPreferences,
  }
}
