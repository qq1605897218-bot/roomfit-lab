// RoomFit Lab (住好房) — Cloudflare Workers API + D1 Backend
// Uses generated Env binding types from worker-configuration.d.ts (`wrangler types`).

const SESSION_COOKIE = 'rf_session'
const SESSION_DAYS = 30
const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60
const OTP_TTL_MINUTES = 10
const OTP_COOLDOWN_SECONDS = 60
const PBKDF2_ITERATIONS = 100_000
const MAX_ROOM_BODY_BYTES = 262_144
const MAX_AUTH_BODY_BYTES = 16_384

type UserRow = {
  id: string
  email: string
  display_name: string
  password_hash: string | null
  email_verified: number
  created_at: string
  last_login_at: string | null
}

type PrefsRow = {
  user_id: string
  district_id: string
  work_hub_id: string
  metro_meters: number
  commercial_pref: string
  updated_at: string
}

type SavedRoomRow = {
  id: string
  user_id: string
  title: string
  community_tag: string
  notes: string
  is_favorite: number
  district_id: string
  preset_id: string
  is_loft: number
  area_sqm: number
  has_ensuite: number
  wet_dry_separated: number
  stove_type: string
  monthly_rent: number
  roomfit_score: number
  viewing_done: number
  schema_version: number
  room_json: string
  share_slug: string | null
  share_enabled: number
  created_at: string
  updated_at: string
}

type OtpRow = {
  id: string
  email: string
  code_hash: string
  salt: string
  attempts: number
  max_attempts: number
  expires_at: string
  consumed_at: string | null
  created_at: string
}

type EmailProviderConfig =
  | { provider: 'resend'; apiKey: string; from: string }
  | { provider: 'brevo'; apiKey: string; from: string }
  | null

function readOptionalSecret(env: Env, key: string): string {
  const val = Reflect.get(env as unknown as Record<string, unknown>, key)
  return typeof val === 'string' ? val.trim() : ''
}

function getEmailProvider(env: Env): EmailProviderConfig {
  const resendKey = readOptionalSecret(env, 'RESEND_API_KEY')
  if (resendKey) {
    return {
      provider: 'resend',
      apiKey: resendKey,
      from: readOptionalSecret(env, 'EMAIL_FROM') || 'RoomFit Lab <onboarding@resend.dev>',
    }
  }
  const brevoKey = readOptionalSecret(env, 'BREVO_API_KEY')
  const from = readOptionalSecret(env, 'EMAIL_FROM')
  if (brevoKey && from) {
    return { provider: 'brevo', apiKey: brevoKey, from }
  }
  return null
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function randomHex(byteLength: number): string {
  const buf = new Uint8Array(byteLength)
  crypto.getRandomValues(buf)
  return toHex(buf)
}

function randomSlug(length = 10): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const out: string[] = []
  const maxValid = Math.floor(256 / alphabet.length) * alphabet.length
  const buf = new Uint8Array(32)
  while (out.length < length) {
    crypto.getRandomValues(buf)
    for (const byte of buf) {
      if (byte < maxValid) {
        out.push(alphabet[byte % alphabet.length])
        if (out.length >= length) break
      }
    }
  }
  return out.join('')
}

function randomSixDigitCode(): string {
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000
  let value = 0
  do {
    crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return String(value % 1_000_000).padStart(6, '0')
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return toHex(new Uint8Array(digest))
}

async function timingSafeCompareStrings(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ])
  return crypto.subtle.timingSafeEqual(ha, hb)
}

async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    256,
  )
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`
}

async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false
  const parts = stored.split('$')
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false
  const iterations = Number(parts[1])
  const salt = fromHex(parts[2])
  const expected = fromHex(parts[3])
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000 || !salt || !expected) {
    return false
  }
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    expected.byteLength * 8,
  )
  const derived = new Uint8Array(bits)
  return derived.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(derived, expected)
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const email = raw.trim().toLowerCase()
  if (email.length < 5 || email.length > 254) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

function clampText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return ''
  return raw.trim().slice(0, maxLen)
}

function parseOriginCors(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')
  if (!origin) return {}
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  const requestOrigin = new URL(request.url).origin
  if (origin === requestOrigin || allowed.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      Vary: 'Origin',
    }
  }
  return {}
}

function jsonResponse(
  data: unknown,
  init: { status?: number; cors?: Record<string, string>; headers?: Record<string, string> } = {},
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(init.cors || {}),
    ...(init.headers || {}),
  })
  return new Response(JSON.stringify(data), { status: init.status ?? 200, headers })
}

function buildSessionCookie(token: string, requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === 'https:'
  const attrs = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (isHttps) attrs.push('Secure')
  return attrs.join('; ')
}

function clearSessionCookie(requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === 'https:'
  const attrs = [`${SESSION_COOKIE}=`, 'Path=/', 'Max-Age=0', 'HttpOnly', 'SameSite=Lax']
  if (isHttps) attrs.push('Secure')
  return attrs.join('; ')
}

async function readBoundedJson(request: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const lengthHeader = request.headers.get('Content-Length')
  if (lengthHeader && Number(lengthHeader) > maxBytes) {
    throw new HttpError(413, '请求内容过大，超出限制。')
  }
  const reader = request.body?.getReader()
  if (!reader) return {}
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new HttpError(413, '请求内容过大，超出限制。')
    }
    chunks.push(value)
  }
  if (total === 0) return {}
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(merged))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, '请求 JSON 格式无效。')
    }
    return parsed as Record<string, unknown>
  } catch (err) {
    if (err instanceof HttpError) throw err
    throw new HttpError(400, '无法解析 JSON 请求体。')
  }
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function extractSessionToken(request: Request): string | null {
  const auth = request.headers.get('Authorization')
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim()
    if (token.length >= 32 && token.length <= 128) return token
  }
  const cookieHeader = request.headers.get('Cookie') || ''
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const k = part.slice(0, idx).trim()
    if (k === SESSION_COOKIE) {
      const val = part.slice(idx + 1).trim()
      if (val.length >= 32 && val.length <= 128) return val
    }
  }
  return null
}

async function getAuthenticatedUser(request: Request, env: Env): Promise<{ user: UserRow; tokenHash: string } | null> {
  const rawToken = extractSessionToken(request)
  if (!rawToken) return null
  const tokenHash = await sha256Hex(rawToken)
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.password_hash, u.email_verified, u.created_at, u.last_login_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > datetime('now')
     LIMIT 1`,
  )
    .bind(tokenHash)
    .first<UserRow>()
  if (!row) return null
  return { user: row, tokenHash }
}

async function createSession(userId: string, request: Request, env: Env, ctx: ExecutionContext): Promise<string> {
  const token = randomHex(32)
  const tokenHash = await sha256Hex(token)
  const sessionId = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE * 1000).toISOString().replace('T', ' ').slice(0, 19)
  const ua = (request.headers.get('User-Agent') || '').slice(0, 200)

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sessions (id, user_id, token_hash, user_agent, expires_at) VALUES (?, ?, ?, ?, ?)`,
    ).bind(sessionId, userId, tokenHash, ua, expiresAt),
    env.DB.prepare(`UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`).bind(
      userId,
    ),
  ])

  ctx.waitUntil(
    env.DB.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run().catch(err => {
      console.error(JSON.stringify({ message: 'session cleanup failed', error: String(err) }))
    }),
  )
  return token
}

async function ensurePreferences(userId: string, env: Env): Promise<PrefsRow> {
  const existing = await env.DB.prepare(
    `SELECT user_id, district_id, work_hub_id, metro_meters, commercial_pref, updated_at
     FROM user_preferences WHERE user_id = ? LIMIT 1`,
  )
    .bind(userId)
    .first<PrefsRow>()
  if (existing) return existing
  await env.DB.prepare(
    `INSERT OR IGNORE INTO user_preferences (user_id, district_id, work_hub_id, metro_meters, commercial_pref)
     VALUES (?, 'pudong', 'lujiazui', 800, 'basic')`,
  )
    .bind(userId)
    .run()
  return {
    user_id: userId,
    district_id: 'pudong',
    work_hub_id: 'lujiazui',
    metro_meters: 800,
    commercial_pref: 'basic',
    updated_at: new Date().toISOString(),
  }
}

function serializeUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name || user.email.split('@')[0],
    emailVerified: Boolean(user.email_verified),
    createdAt: user.created_at,
  }
}

function serializePrefs(row: PrefsRow) {
  return {
    districtId: row.district_id,
    hubId: row.work_hub_id,
    meters: row.metro_meters,
    commercialId: row.commercial_pref,
    updatedAt: row.updated_at,
  }
}

function serializeRoom(row: SavedRoomRow, includeRoomJson: boolean, publicOrigin: string) {
  const base = {
    id: row.id,
    title: row.title,
    communityTag: row.community_tag,
    notes: row.notes,
    isFavorite: Boolean(row.is_favorite),
    districtId: row.district_id,
    presetId: row.preset_id,
    isLoft: Boolean(row.is_loft),
    areaSqm: row.area_sqm,
    hasEnsuite: Boolean(row.has_ensuite),
    wetDrySeparated: Boolean(row.wet_dry_separated),
    stoveType: row.stove_type,
    monthlyRent: row.monthly_rent,
    roomfitScore: row.roomfit_score,
    viewingDone: row.viewing_done,
    schemaVersion: row.schema_version,
    shareEnabled: Boolean(row.share_enabled),
    shareSlug: row.share_enabled ? row.share_slug : null,
    shareUrl: row.share_enabled && row.share_slug ? `${publicOrigin}/?share=${row.share_slug}` : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
  if (!includeRoomJson) return base
  let room: unknown = null
  try {
    room = JSON.parse(row.room_json)
  } catch {
    room = null
  }
  return { ...base, room }
}

function extractRoomMetrics(body: Record<string, unknown>) {
  const rawRoom = body.room
  if (!rawRoom || typeof rawRoom !== 'object' || Array.isArray(rawRoom)) {
    throw new HttpError(400, '缺少有效的房型数据 room。')
  }
  const roomObj = rawRoom as Record<string, unknown>
  const roomJson = JSON.stringify(roomObj)
  if (roomJson.length > 200_000) {
    throw new HttpError(413, '单个房型 JSON 超出大小限制。')
  }

  const loft = (roomObj.loft && typeof roomObj.loft === 'object' ? roomObj.loft : {}) as Record<string, unknown>
  const ensuite = (roomObj.ensuite && typeof roomObj.ensuite === 'object' ? roomObj.ensuite : {}) as Record<string, unknown>
  const kitchenette = (roomObj.kitchenette && typeof roomObj.kitchenette === 'object'
    ? roomObj.kitchenette
    : {}) as Record<string, unknown>
  const lease = (roomObj.lease && typeof roomObj.lease === 'object' ? roomObj.lease : {}) as Record<string, unknown>
  const viewing = Array.isArray(roomObj.viewing) ? roomObj.viewing : []

  const width = typeof roomObj.width === 'number' && Number.isFinite(roomObj.width) ? roomObj.width : 400
  const length = typeof roomObj.length === 'number' && Number.isFinite(roomObj.length) ? roomObj.length : 500
  const isLoft = Boolean(loft.enabled)
  const fallbackArea = Number(((width * length) / 10_000).toFixed(2))
  const areaSqm =
    typeof body.areaSqm === 'number' && Number.isFinite(body.areaSqm) && body.areaSqm > 0
      ? Number(body.areaSqm.toFixed(2))
      : fallbackArea

  const stoveRaw = kitchenette.enabled ? kitchenette.stoveType : 'none'
  const stoveType = stoveRaw === 'gas' || stoveRaw === 'induction' ? stoveRaw : 'none'

  const monthlyRentRaw =
    typeof body.monthlyRent === 'number'
      ? body.monthlyRent
      : typeof lease.monthlyRent === 'number'
        ? lease.monthlyRent
        : typeof lease.rent === 'number'
          ? lease.rent
          : 0
  const monthlyRent = Math.max(0, Math.min(999_999, Math.round(monthlyRentRaw)))

  const roomfitScore =
    typeof body.roomfitScore === 'number' && Number.isFinite(body.roomfitScore)
      ? Math.max(0, Math.min(100, Math.round(body.roomfitScore)))
      : 0

  const viewingDone = viewing.filter(
    v => v && typeof v === 'object' && Boolean((v as Record<string, unknown>).checked),
  ).length

  const title = clampText(body.title, 80) || clampText(roomObj.name, 80) || '未命名房型方案'
  const communityTag = clampText(body.communityTag, 80)
  const notes = clampText(body.notes, 1000)
  const districtId = clampText(body.districtId, 32) || 'pudong'
  const presetId = clampText(roomObj.presetId, 32) || 'custom'
  const isFavorite = body.isFavorite === undefined ? 1 : body.isFavorite ? 1 : 0

  return {
    title,
    communityTag,
    notes,
    isFavorite,
    districtId,
    presetId,
    isLoft: isLoft ? 1 : 0,
    areaSqm,
    hasEnsuite: ensuite.enabled ? 1 : 0,
    wetDrySeparated: ensuite.enabled && ensuite.wetDrySeparated ? 1 : 0,
    stoveType,
    monthlyRent,
    roomfitScore,
    viewingDone,
    roomJson,
  }
}

async function sendOtpEmail(provider: NonNullable<EmailProviderConfig>, to: string, code: string): Promise<void> {
  const subject = `RoomFit 住好房 · 你的登录验证码是 ${code}`
  const text = `你好，\n\n你的 RoomFit 住好房邮箱验证码为：${code}\n验证码 10 分钟内有效，请勿泄露给他人。\n\n如非本人操作，可忽略此邮件。`
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;max-width:460px;margin:0 auto;padding:24px;color:#222">
    <h2 style="margin:0 0 12px;font-size:20px">RoomFit 住好房</h2>
    <p style="margin:0 0 16px;line-height:1.6">你正在登录或注册 RoomFit 住好房云端房型库，本次 6 位验证码如下：</p>
    <div style="font-size:32px;font-weight:700;letter-spacing:6px;padding:14px 20px;background:#f5f3ee;border-radius:12px;display:inline-block">${code}</div>
    <p style="margin:16px 0 0;font-size:13px;color:#666">验证码 10 分钟内有效，请勿向任何人提供。</p>
  </div>`

  if (provider.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: provider.from, to: [to], subject, text, html }),
    })
    if (!res.ok) {
      const errText = await res.text()
      console.error(JSON.stringify({ message: 'resend email failed', status: res.status, detail: errText.slice(0, 300) }))
      throw new HttpError(502, '验证码邮件发送失败，请稍后重试。')
    }
    return
  }

  // Brevo transactional email API
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': provider.apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender: { email: provider.from, name: 'RoomFit 住好房' },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
  })
  if (!res.ok) {
    const errText = await res.text()
    console.error(JSON.stringify({ message: 'brevo email failed', status: res.status, detail: errText.slice(0, 300) }))
    throw new HttpError(502, '验证码邮件发送失败，请稍后重试。')
  }
}

function logEvent(
  env: Env,
  ctx: ExecutionContext,
  userId: string | null,
  eventType: string,
  districtId: string | null,
  meta: Record<string, unknown> = {},
) {
  ctx.waitUntil(
    env.DB.prepare(
      `INSERT INTO room_events (user_id, event_type, district_id, meta_json) VALUES (?, ?, ?, ?)`,
    )
      .bind(userId, eventType, districtId, JSON.stringify(meta))
      .run()
      .catch(err => {
        console.error(JSON.stringify({ message: 'event log failed', eventType, error: String(err) }))
      }),
  )
}

async function handleApi(request: Request, env: Env, ctx: ExecutionContext, cors: Record<string, string>): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method.toUpperCase()
  const publicOrigin = (env.APP_PUBLIC_URL || url.origin).replace(/\/+$/, '')

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors })
  }

  // --- Health & Auth Capabilities ---
  if (path === '/api/health' && method === 'GET') {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS rooms FROM saved_rooms WHERE deleted_at IS NULL`).first<{
      rooms: number
    }>()
    const emailProvider = getEmailProvider(env)
    return jsonResponse(
      {
        ok: true,
        service: 'roomfit-lab',
        database: 'roomfit-lab-db',
        region: 'apac',
        emailOtpEnabled: Boolean(emailProvider),
        savedRoomsTotal: row?.rooms ?? 0,
      },
      { cors },
    )
  }

  if (path === '/api/auth/capabilities' && method === 'GET') {
    const emailProvider = getEmailProvider(env)
    return jsonResponse(
      {
        passwordAuth: true,
        emailOtpEnabled: Boolean(emailProvider),
        emailProvider: emailProvider?.provider ?? null,
      },
      { cors },
    )
  }

  // --- Auth: Register (Email + Password) ---
  if (path === '/api/auth/register' && method === 'POST') {
    const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
    const email = normalizeEmail(body?.email)
    const password = typeof body?.password === 'string' ? body.password : ''
    const displayName = clampText(body?.displayName, 40)
    if (!email) throw new HttpError(400, '请输入有效的邮箱地址。')
    if (password.length < 6 || password.length > 128) {
      throw new HttpError(400, '密码长度需在 6 到 128 位之间。')
    }

    const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ? LIMIT 1`).bind(email).first<{ id: string }>()
    if (existing) {
      throw new HttpError(409, '该邮箱已注册，请直接登录。')
    }

    const userId = crypto.randomUUID()
    const passwordHash = await hashPassword(password)
    const resolvedName = displayName || email.split('@')[0].slice(0, 24)
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, email, display_name, password_hash, email_verified) VALUES (?, ?, ?, ?, 0)`,
      ).bind(userId, email, resolvedName, passwordHash),
      env.DB.prepare(
        `INSERT INTO user_preferences (user_id, district_id, work_hub_id, metro_meters, commercial_pref)
         VALUES (?, 'pudong', 'lujiazui', 800, 'basic')`,
      ).bind(userId),
    ])

    const token = await createSession(userId, request, env, ctx)
    const userRow = await env.DB.prepare(
      `SELECT id, email, display_name, password_hash, email_verified, created_at, last_login_at FROM users WHERE id = ?`,
    )
      .bind(userId)
      .first<UserRow>()
    const prefs = await ensurePreferences(userId, env)
    logEvent(env, ctx, userId, 'auth_register', prefs.district_id)

    return jsonResponse(
      {
        user: userRow ? serializeUser(userRow) : { id: userId, email, displayName: resolvedName, emailVerified: false },
        token,
        preferences: serializePrefs(prefs),
      },
      {
        status: 201,
        cors,
        headers: { 'Set-Cookie': buildSessionCookie(token, request.url) },
      },
    )
  }

  // --- Auth: Login (Email + Password) ---
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
    const email = normalizeEmail(body?.email)
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!email || !password) throw new HttpError(400, '请输入邮箱和密码。')

    const user = await env.DB.prepare(
      `SELECT id, email, display_name, password_hash, email_verified, created_at, last_login_at
       FROM users WHERE email = ? LIMIT 1`,
    )
      .bind(email)
      .first<UserRow>()

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw new HttpError(401, '邮箱或密码不正确。')
    }

    const token = await createSession(user.id, request, env, ctx)
    const prefs = await ensurePreferences(user.id, env)
    logEvent(env, ctx, user.id, 'auth_login', prefs.district_id)

    return jsonResponse(
      {
        user: serializeUser(user),
        token,
        preferences: serializePrefs(prefs),
      },
      {
        cors,
        headers: { 'Set-Cookie': buildSessionCookie(token, request.url) },
      },
    )
  }

  // --- Auth: Email OTP Request (Activated once RESEND_API_KEY or BREVO_API_KEY is configured) ---
  if (path === '/api/auth/otp/request' && method === 'POST') {
    const emailProvider = getEmailProvider(env)
    if (!emailProvider) {
      return jsonResponse(
        {
          error: '邮箱验证码发信服务尚未配置（请设置 RESEND_API_KEY 或 BREVO_API_KEY 密钥），请先使用「邮箱 + 密码」注册登录。',
          code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
        },
        { status: 503, cors },
      )
    }

    const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
    const email = normalizeEmail(body?.email)
    if (!email) throw new HttpError(400, '请输入有效的邮箱地址。')

    const recent = await env.DB.prepare(
      `SELECT created_at FROM email_otps WHERE email = ? ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(email)
      .first<{ created_at: string }>()
    if (recent) {
      const elapsedSec = (Date.now() - Date.parse(recent.created_at.replace(' ', 'T') + 'Z')) / 1000
      if (Number.isFinite(elapsedSec) && elapsedSec < OTP_COOLDOWN_SECONDS) {
        const wait = Math.ceil(OTP_COOLDOWN_SECONDS - elapsedSec)
        throw new HttpError(429, `发送过于频繁，请 ${wait} 秒后再试。`)
      }
    }

    const code = randomSixDigitCode()
    const salt = randomHex(16)
    const codeHash = await sha256Hex(`${email}:${code}:${salt}`)
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000).toISOString().replace('T', ' ').slice(0, 19)

    await env.DB.prepare(
      `INSERT INTO email_otps (id, email, purpose, code_hash, salt, expires_at) VALUES (?, ?, 'login', ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), email, codeHash, salt, expiresAt)
      .run()

    await sendOtpEmail(emailProvider, email, code)
    return jsonResponse({ ok: true, expiresInSeconds: OTP_TTL_MINUTES * 60 }, { cors })
  }

  // --- Auth: Email OTP Verify ---
  if (path === '/api/auth/otp/verify' && method === 'POST') {
    const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
    const email = normalizeEmail(body?.email)
    const code = typeof body?.code === 'string' ? body.code.trim() : ''
    const displayName = clampText(body?.displayName, 40)
    if (!email || !/^\d{6}$/.test(code)) {
      throw new HttpError(400, '请输入有效的邮箱与 6 位数字验证码。')
    }

    const otp = await env.DB.prepare(
      `SELECT id, email, code_hash, salt, attempts, max_attempts, expires_at, consumed_at, created_at
       FROM email_otps
       WHERE email = ? AND consumed_at IS NULL AND expires_at > datetime('now')
       ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(email)
      .first<OtpRow>()

    if (!otp || otp.attempts >= otp.max_attempts) {
      throw new HttpError(401, '验证码已失效或错误次数过多，请重新获取。')
    }

    const candidateHash = await sha256Hex(`${email}:${code}:${otp.salt}`)
    const matched = await timingSafeCompareStrings(candidateHash, otp.code_hash)
    if (!matched) {
      await env.DB.prepare(`UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?`).bind(otp.id).run()
      throw new HttpError(401, '验证码错误，请重试。')
    }

    await env.DB.prepare(`UPDATE email_otps SET consumed_at = datetime('now') WHERE id = ?`).bind(otp.id).run()

    let user = await env.DB.prepare(
      `SELECT id, email, display_name, password_hash, email_verified, created_at, last_login_at
       FROM users WHERE email = ? LIMIT 1`,
    )
      .bind(email)
      .first<UserRow>()

    if (!user) {
      const userId = crypto.randomUUID()
      const resolvedName = displayName || email.split('@')[0].slice(0, 24)
      await env.DB.prepare(
        `INSERT INTO users (id, email, display_name, password_hash, email_verified) VALUES (?, ?, ?, NULL, 1)`,
      )
        .bind(userId, email, resolvedName)
        .run()
      user = await env.DB.prepare(
        `SELECT id, email, display_name, password_hash, email_verified, created_at, last_login_at
         FROM users WHERE id = ? LIMIT 1`,
      )
        .bind(userId)
        .first<UserRow>()
    } else if (!user.email_verified) {
      await env.DB.prepare(`UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?`)
        .bind(user.id)
        .run()
      user.email_verified = 1
    }

    if (!user) throw new HttpError(500, '账户创建异常，请重试。')
    const token = await createSession(user.id, request, env, ctx)
    const prefs = await ensurePreferences(user.id, env)
    logEvent(env, ctx, user.id, 'auth_otp_login', prefs.district_id)

    return jsonResponse(
      { user: serializeUser(user), token, preferences: serializePrefs(prefs) },
      { cors, headers: { 'Set-Cookie': buildSessionCookie(token, request.url) } },
    )
  }

  // --- Auth: Current User ---
  if (path === '/api/auth/me' && method === 'GET') {
    const auth = await getAuthenticatedUser(request, env)
    if (!auth) {
      return jsonResponse({ user: null, preferences: null, roomCount: 0, favoriteCount: 0 }, { cors })
    }
    const [prefs, counts] = await Promise.all([
      ensurePreferences(auth.user.id, env),
      env.DB.prepare(
        `SELECT COUNT(*) AS total, SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END) AS favorites
         FROM saved_rooms WHERE user_id = ? AND deleted_at IS NULL`,
      )
        .bind(auth.user.id)
        .first<{ total: number; favorites: number | null }>(),
    ])
    return jsonResponse(
      {
        user: serializeUser(auth.user),
        preferences: serializePrefs(prefs),
        roomCount: counts?.total ?? 0,
        favoriteCount: counts?.favorites ?? 0,
      },
      { cors },
    )
  }

  // --- Auth: Logout ---
  if (path === '/api/auth/logout' && method === 'POST') {
    const auth = await getAuthenticatedUser(request, env)
    if (auth) {
      await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(auth.tokenHash).run()
    }
    return jsonResponse(
      { ok: true },
      { cors, headers: { 'Set-Cookie': clearSessionCookie(request.url) } },
    )
  }

  // --- Public Share Read ---
  const shareMatch = path.match(/^\/api\/share\/([a-z0-9_-]{6,32})$/i)
  if (shareMatch && method === 'GET') {
    const slug = shareMatch[1]
    const row = await env.DB.prepare(
      `SELECT r.*, u.display_name AS author_name
       FROM saved_rooms r
       JOIN users u ON u.id = r.user_id
       WHERE r.share_slug = ? AND r.share_enabled = 1 AND r.deleted_at IS NULL
       LIMIT 1`,
    )
      .bind(slug)
      .first<SavedRoomRow & { author_name: string }>()
    if (!row) throw new HttpError(404, '该分享链接不存在或已关闭分享。')
    logEvent(env, ctx, null, 'share_view', row.district_id, { slug })
    return jsonResponse(
      {
        sharedRoom: {
          ...serializeRoom(row, true, publicOrigin),
          authorName: row.author_name || '住好房用户',
        },
      },
      { cors },
    )
  }

  // --- Public Rent Benchmarks from D1 ---
  if (path === '/api/rents' && method === 'GET') {
    const [latest, history] = await Promise.all([
      env.DB.prepare(
        `SELECT snapshot_date, updated_at, dataset_json, summary
         FROM rent_snapshots ORDER BY snapshot_date DESC LIMIT 1`,
      ).first<{ snapshot_date: string; updated_at: string; dataset_json: string; summary: string }>(),
      env.DB.prepare(
        `SELECT snapshot_date, updated_at, summary
         FROM rent_snapshots ORDER BY snapshot_date DESC LIMIT 30`,
      ).all<{ snapshot_date: string; updated_at: string; summary: string }>(),
    ])
    if (!latest) {
      return jsonResponse({ error: '暂无云端租金快照' }, { status: 404, cors })
    }
    const dataset = JSON.parse(latest.dataset_json) as Record<string, unknown>
    return jsonResponse(
      {
        ...dataset,
        source: 'cloudflare-d1',
        history: history.results || [],
      },
      { cors },
    )
  }

  // --- Authenticated Routes Below ---
  const auth = await getAuthenticatedUser(request, env)
  if (!auth) {
    throw new HttpError(401, '请先登录后再同步或管理云端收藏。')
  }
  const userId = auth.user.id

  // --- Preferences ---
  if (path === '/api/preferences' && method === 'GET') {
    const prefs = await ensurePreferences(userId, env)
    return jsonResponse({ preferences: serializePrefs(prefs) }, { cors })
  }

  if (path === '/api/preferences' && method === 'PUT') {
    const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
    const districtId = clampText(body?.districtId, 32) || 'pudong'
    const hubId = clampText(body?.hubId, 32) || 'lujiazui'
    const metersRaw = Number(body?.meters)
    const meters = [300, 500, 800, 1200].includes(metersRaw) ? metersRaw : 800
    const commercialRaw = clampText(body?.commercialId, 16)
    const commercialId = ['core', 'basic', 'quiet'].includes(commercialRaw) ? commercialRaw : 'basic'

    await env.DB.prepare(
      `INSERT INTO user_preferences (user_id, district_id, work_hub_id, metro_meters, commercial_pref, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         district_id = excluded.district_id,
         work_hub_id = excluded.work_hub_id,
         metro_meters = excluded.metro_meters,
         commercial_pref = excluded.commercial_pref,
         updated_at = datetime('now')`,
    )
      .bind(userId, districtId, hubId, meters, commercialId)
      .run()

    const prefs = await ensurePreferences(userId, env)
    return jsonResponse({ preferences: serializePrefs(prefs) }, { cors })
  }

  // --- Rooms: List & Create ---
  if (path === '/api/rooms' && method === 'GET') {
    const onlyFav = url.searchParams.get('favorite') === '1'
    const districtFilter = clampText(url.searchParams.get('district'), 32)
    const query = clampText(url.searchParams.get('q'), 64)

    const clauses = ['user_id = ?', 'deleted_at IS NULL']
    const binds: (string | number)[] = [userId]

    if (onlyFav) {
      clauses.push('is_favorite = 1')
    }
    if (districtFilter && districtFilter !== 'all') {
      clauses.push('district_id = ?')
      binds.push(districtFilter)
    }
    if (query) {
      clauses.push('(title LIKE ? OR community_tag LIKE ? OR notes LIKE ?)')
      const like = `%${query}%`
      binds.push(like, like, like)
    }

    const res = await env.DB.prepare(
      `SELECT id, user_id, title, community_tag, notes, is_favorite, district_id, preset_id,
              is_loft, area_sqm, has_ensuite, wet_dry_separated, stove_type, monthly_rent,
              roomfit_score, viewing_done, schema_version, '' AS room_json, share_slug,
              share_enabled, created_at, updated_at
       FROM saved_rooms
       WHERE ${clauses.join(' AND ')}
       ORDER BY is_favorite DESC, updated_at DESC
       LIMIT 100`,
    )
      .bind(...binds)
      .all<SavedRoomRow>()

    return jsonResponse(
      { rooms: (res.results || []).map(row => serializeRoom(row, false, publicOrigin)) },
      { cors },
    )
  }

  if (path === '/api/rooms' && method === 'POST') {
    const body = await readBoundedJson(request, MAX_ROOM_BODY_BYTES)
    const m = extractRoomMetrics(body || {})
    const id = crypto.randomUUID()
    const shareEnabled = body?.shareEnabled ? 1 : 0
    const shareSlug = shareEnabled ? randomSlug(10) : null

    await env.DB.prepare(
      `INSERT INTO saved_rooms (
         id, user_id, title, community_tag, notes, is_favorite, district_id, preset_id,
         is_loft, area_sqm, has_ensuite, wet_dry_separated, stove_type, monthly_rent,
         roomfit_score, viewing_done, schema_version, room_json, share_slug, share_enabled
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 6, ?, ?, ?)`,
    )
      .bind(
        id,
        userId,
        m.title,
        m.communityTag,
        m.notes,
        m.isFavorite,
        m.districtId,
        m.presetId,
        m.isLoft,
        m.areaSqm,
        m.hasEnsuite,
        m.wetDrySeparated,
        m.stoveType,
        m.monthlyRent,
        m.roomfitScore,
        m.viewingDone,
        m.roomJson,
        shareSlug,
        shareEnabled,
      )
      .run()

    const created = await env.DB.prepare(`SELECT * FROM saved_rooms WHERE id = ? AND user_id = ? LIMIT 1`)
      .bind(id, userId)
      .first<SavedRoomRow>()
    if (!created) throw new HttpError(500, '房型保存失败，请重试。')

    logEvent(env, ctx, userId, 'room_create', m.districtId, {
      isLoft: Boolean(m.isLoft),
      wetDrySeparated: Boolean(m.wetDrySeparated),
      monthlyRent: m.monthlyRent,
    })

    return jsonResponse({ room: serializeRoom(created, true, publicOrigin) }, { status: 201, cors })
  }

  // --- Rooms: Single Item Routes (/api/rooms/:id, /favorite, /share) ---
  const roomActionMatch = path.match(/^\/api\/rooms\/([a-zA-Z0-9-]{8,64})(?:\/(favorite|share))?$/)
  if (roomActionMatch) {
    const roomId = roomActionMatch[1]
    const subAction = roomActionMatch[2]

    if (!subAction && method === 'GET') {
      const row = await env.DB.prepare(
        `SELECT * FROM saved_rooms WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
      )
        .bind(roomId, userId)
        .first<SavedRoomRow>()
      if (!row) throw new HttpError(404, '未找到该收藏房型。')
      return jsonResponse({ room: serializeRoom(row, true, publicOrigin) }, { cors })
    }

    if (!subAction && method === 'PUT') {
      const existing = await env.DB.prepare(
        `SELECT * FROM saved_rooms WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
      )
        .bind(roomId, userId)
        .first<SavedRoomRow>()
      if (!existing) throw new HttpError(404, '未找到该收藏房型。')

      const body = await readBoundedJson(request, MAX_ROOM_BODY_BYTES)
      const m = extractRoomMetrics({
        ...body,
        title: body?.title ?? existing.title,
        communityTag: body?.communityTag ?? existing.community_tag,
        notes: body?.notes ?? existing.notes,
        districtId: body?.districtId ?? existing.district_id,
        isFavorite: body?.isFavorite ?? Boolean(existing.is_favorite),
      })

      await env.DB.prepare(
        `UPDATE saved_rooms SET
           title = ?, community_tag = ?, notes = ?, is_favorite = ?, district_id = ?, preset_id = ?,
           is_loft = ?, area_sqm = ?, has_ensuite = ?, wet_dry_separated = ?, stove_type = ?,
           monthly_rent = ?, roomfit_score = ?, viewing_done = ?, room_json = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      )
        .bind(
          m.title,
          m.communityTag,
          m.notes,
          m.isFavorite,
          m.districtId,
          m.presetId,
          m.isLoft,
          m.areaSqm,
          m.hasEnsuite,
          m.wetDrySeparated,
          m.stoveType,
          m.monthlyRent,
          m.roomfitScore,
          m.viewingDone,
          m.roomJson,
          roomId,
          userId,
        )
        .run()

      const updated = await env.DB.prepare(`SELECT * FROM saved_rooms WHERE id = ? AND user_id = ? LIMIT 1`)
        .bind(roomId, userId)
        .first<SavedRoomRow>()
      if (!updated) throw new HttpError(500, '房型更新失败。')
      return jsonResponse({ room: serializeRoom(updated, true, publicOrigin) }, { cors })
    }

    if (!subAction && method === 'DELETE') {
      const res = await env.DB.prepare(
        `UPDATE saved_rooms SET deleted_at = datetime('now'), share_enabled = 0, updated_at = datetime('now')
         WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      )
        .bind(roomId, userId)
        .run()
      if ((res.meta?.changes ?? 0) === 0) throw new HttpError(404, '未找到该收藏房型。')
      logEvent(env, ctx, userId, 'room_delete', null, { roomId })
      return jsonResponse({ ok: true, id: roomId }, { cors })
    }

    if (subAction === 'favorite' && method === 'PATCH') {
      const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
      const existing = await env.DB.prepare(
        `SELECT is_favorite FROM saved_rooms WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
      )
        .bind(roomId, userId)
        .first<{ is_favorite: number }>()
      if (!existing) throw new HttpError(404, '未找到该收藏房型。')
      const nextFav = typeof body?.isFavorite === 'boolean' ? (body.isFavorite ? 1 : 0) : existing.is_favorite ? 0 : 1
      await env.DB.prepare(
        `UPDATE saved_rooms SET is_favorite = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
      )
        .bind(nextFav, roomId, userId)
        .run()
      return jsonResponse({ id: roomId, isFavorite: Boolean(nextFav) }, { cors })
    }

    if (subAction === 'share' && method === 'POST') {
      const body = await readBoundedJson(request, MAX_AUTH_BODY_BYTES)
      const existing = await env.DB.prepare(
        `SELECT share_slug, share_enabled, district_id FROM saved_rooms
         WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
      )
        .bind(roomId, userId)
        .first<{ share_slug: string | null; share_enabled: number; district_id: string }>()
      if (!existing) throw new HttpError(404, '未找到该收藏房型。')

      const enabled = typeof body?.enabled === 'boolean' ? body.enabled : !existing.share_enabled
      const slug = existing.share_slug || (enabled ? randomSlug(10) : null)
      await env.DB.prepare(
        `UPDATE saved_rooms SET share_enabled = ?, share_slug = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`,
      )
        .bind(enabled ? 1 : 0, slug, roomId, userId)
        .run()

      if (enabled) logEvent(env, ctx, userId, 'room_share_enable', existing.district_id, { roomId })
      return jsonResponse(
        {
          id: roomId,
          shareEnabled: enabled,
          shareSlug: enabled ? slug : null,
          shareUrl: enabled && slug ? `${publicOrigin}/?share=${slug}` : null,
        },
        { cors },
      )
    }
  }

  return jsonResponse({ error: 'API 路径不存在。' }, { status: 404, cors })
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    const cors = parseOriginCors(request, env)
    try {
      const response = await handleApi(request, env, ctx, cors)
      console.log(
        JSON.stringify({
          message: 'api_request',
          method: request.method,
          path: url.pathname,
          status: response.status,
        }),
      )
      return response
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse({ error: error.message }, { status: error.status, cors })
      }
      const message = error instanceof Error ? error.message : String(error)
      console.error(
        JSON.stringify({
          message: 'api_unhandled_error',
          method: request.method,
          path: url.pathname,
          error: message,
        }),
      )
      return jsonResponse({ error: '服务端处理异常，请稍后重试。' }, { status: 500, cors })
    }
  },
} satisfies ExportedHandler<Env>
