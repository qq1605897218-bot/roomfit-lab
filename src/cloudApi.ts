import type { Room } from './model'

const DEFAULT_WORKERS_API = 'https://app.roomfit-lab.workers.dev'
const TOKEN_STORAGE_KEY = 'roomfit-lab.cloud.token.v1'

export function resolveApiBase(): string {
  const envBase = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE
  if (envBase && envBase.trim()) return envBase.trim().replace(/\/+$/, '')
  if (typeof window === 'undefined') return ''
  const host = window.location.hostname
  // Same-origin when running on Cloudflare Workers (or any custom domain pointing to the Worker)
  if (host.endsWith('.workers.dev')) return ''
  // Cross-origin fallback when opened from GitHub Pages or local static Vite preview
  return DEFAULT_WORKERS_API
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token)
    else localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    /* Storage disabled; cookie session still works on same-origin. */
  }
}

export type CloudUser = {
  id: string
  email: string
  displayName: string
  emailVerified: boolean
  createdAt?: string
}

export type CloudPreferences = {
  districtId: string
  hubId: string
  meters: 300 | 500 | 800 | 1200
  commercialId: 'core' | 'basic' | 'quiet'
  updatedAt?: string
}

export type AuthCapabilities = {
  passwordAuth: boolean
  emailOtpEnabled: boolean
  emailProvider: 'resend' | 'brevo' | null
}

export type SavedRoomSummary = {
  id: string
  title: string
  communityTag: string
  notes: string
  isFavorite: boolean
  districtId: string
  presetId: string
  isLoft: boolean
  areaSqm: number
  hasEnsuite: boolean
  wetDrySeparated: boolean
  stoveType: 'gas' | 'induction' | 'none' | string
  monthlyRent: number
  roomfitScore: number
  viewingDone: number
  schemaVersion: number
  shareEnabled: boolean
  shareSlug: string | null
  shareUrl: string | null
  createdAt: string
  updatedAt: string
}

export type SavedRoomDetail = SavedRoomSummary & {
  room: Room | null
  authorName?: string
}

export type SaveRoomPayload = {
  title: string
  communityTag: string
  notes: string
  isFavorite: boolean
  districtId: string
  areaSqm: number
  monthlyRent: number
  roomfitScore: number
  room: Room
  shareEnabled?: boolean
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const base = resolveApiBase()
  const headers = new Headers(options.headers || {})
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const token = getStoredToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${base}${path}`, {
    ...options,
    headers,
    credentials: base === '' ? 'same-origin' : 'include',
  })

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const rec = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
    const msg = typeof rec.error === 'string' ? rec.error : `请求失败 (${response.status})`
    const code = typeof rec.code === 'string' ? rec.code : undefined
    if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/otp/verify') {
      setStoredToken(null)
    }
    throw new ApiError(response.status, msg, code)
  }

  return data as T
}

export const cloudApi = {
  capabilities: () => apiRequest<AuthCapabilities>('/api/auth/capabilities'),

  me: () =>
    apiRequest<{
      user: CloudUser | null
      preferences: CloudPreferences | null
      roomCount: number
      favoriteCount: number
    }>('/api/auth/me'),

  register: async (email: string, password: string, displayName?: string) => {
    const res = await apiRequest<{ user: CloudUser; token: string; preferences: CloudPreferences }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify({ email, password, displayName }) },
    )
    setStoredToken(res.token)
    return res
  },

  login: async (email: string, password: string) => {
    const res = await apiRequest<{ user: CloudUser; token: string; preferences: CloudPreferences }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
    )
    setStoredToken(res.token)
    return res
  },

  requestOtp: (email: string) =>
    apiRequest<{ ok: boolean; expiresInSeconds: number }>('/api/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  verifyOtp: async (email: string, code: string, displayName?: string) => {
    const res = await apiRequest<{ user: CloudUser; token: string; preferences: CloudPreferences }>(
      '/api/auth/otp/verify',
      { method: 'POST', body: JSON.stringify({ email, code, displayName }) },
    )
    setStoredToken(res.token)
    return res
  },

  logout: async () => {
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
    } finally {
      setStoredToken(null)
    }
  },

  savePreferences: (prefs: Omit<CloudPreferences, 'updatedAt'>) =>
    apiRequest<{ preferences: CloudPreferences }>('/api/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    }),

  listRooms: (filters?: { favorite?: boolean; district?: string; q?: string }) => {
    const params = new URLSearchParams()
    if (filters?.favorite) params.set('favorite', '1')
    if (filters?.district && filters.district !== 'all') params.set('district', filters.district)
    if (filters?.q?.trim()) params.set('q', filters.q.trim())
    const qs = params.toString()
    return apiRequest<{ rooms: SavedRoomSummary[] }>(`/api/rooms${qs ? '?' + qs : ''}`)
  },

  getRoom: (id: string) => apiRequest<{ room: SavedRoomDetail }>(`/api/rooms/${encodeURIComponent(id)}`),

  createRoom: (payload: SaveRoomPayload) =>
    apiRequest<{ room: SavedRoomDetail }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRoom: (id: string, payload: SaveRoomPayload) =>
    apiRequest<{ room: SavedRoomDetail }>(`/api/rooms/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  toggleFavorite: (id: string, isFavorite: boolean) =>
    apiRequest<{ id: string; isFavorite: boolean }>(`/api/rooms/${encodeURIComponent(id)}/favorite`, {
      method: 'PATCH',
      body: JSON.stringify({ isFavorite }),
    }),

  setShare: (id: string, enabled: boolean) =>
    apiRequest<{ id: string; shareEnabled: boolean; shareSlug: string | null; shareUrl: string | null }>(
      `/api/rooms/${encodeURIComponent(id)}/share`,
      { method: 'POST', body: JSON.stringify({ enabled }) },
    ),

  deleteRoom: (id: string) =>
    apiRequest<{ ok: boolean; id: string }>(`/api/rooms/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSharedRoom: (slug: string) =>
    apiRequest<{ sharedRoom: SavedRoomDetail }>(`/api/share/${encodeURIComponent(slug)}`),
}
