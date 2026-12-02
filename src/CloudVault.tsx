import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Bookmark, BookmarkCheck, Check, Cloud, Columns2, Copy, FolderOpen,
  KeyRound, Link2, LogOut, Mail, MapPin, Plus, Search, Share2, Sparkles, Star, Trash2, X,
} from 'lucide-react'
import { CustomSelect } from './CustomSelect'
import { copyText } from './files'
import type { Room } from './model'
import {
  ApiError,
  cloudApi,
  type AuthCapabilities,
  type CloudUser,
  type SavedRoomDetail,
  type SavedRoomSummary,
} from './cloudApi'

type DistrictOption = { id: string; district: string }

type Props = {
  open: boolean
  onClose: () => void
  user: CloudUser | null
  capabilities: AuthCapabilities
  rooms: SavedRoomSummary[]
  loadingRooms: boolean
  activeCloudRoom: SavedRoomSummary | null
  currentRoom: Room
  currentAreaSqm: number
  currentScore: number
  currentDistrictId: string
  currentDistrictName: string
  currentRent: number
  districts: DistrictOption[]
  onAuthSuccess: (user: CloudUser, preferences: {
    districtId: string
    hubId: string
    meters: 300 | 500 | 800 | 1200
    commercialId: 'core' | 'basic' | 'quiet'
  } | null) => void
  onLogout: () => Promise<void>
  onRefreshRooms: () => Promise<void>
  onLoadRoom: (detail: SavedRoomDetail) => void
  onSavedRoom: (detail: SavedRoomDetail) => void
  onDeletedRoom: (id: string) => void
  onNotify: (message: string) => void
}

const stoveLabel = (stove: string) =>
  stove === 'gas' ? '明火灶台' : stove === 'induction' ? '电磁炉' : '无灶台'

export function CloudVault({
  open,
  onClose,
  user,
  capabilities,
  rooms,
  loadingRooms,
  activeCloudRoom,
  currentRoom,
  currentAreaSqm,
  currentScore,
  currentDistrictId,
  currentDistrictName,
  currentRent,
  districts,
  onAuthSuccess,
  onLogout,
  onRefreshRooms,
  onLoadRoom,
  onSavedRoom,
  onDeletedRoom,
  onNotify,
}: Props) {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'otp'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpCooldown, setOtpCooldown] = useState(0)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')

  // Save form state
  const [title, setTitle] = useState('')
  const [communityTag, setCommunityTag] = useState('')
  const [notes, setNotes] = useState('')
  const [isFavorite, setIsFavorite] = useState(true)
  const [saving, setSaving] = useState(false)

  // Vault filter & comparison state
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [districtFilter, setDistrictFilter] = useState('all')
  const [searchText, setSearchText] = useState('')
  const [compareMode, setCompareMode] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAuthError('')
    setConfirmDeleteId(null)
    if (activeCloudRoom) {
      setTitle(activeCloudRoom.title)
      setCommunityTag(activeCloudRoom.communityTag)
      setNotes(activeCloudRoom.notes)
      setIsFavorite(activeCloudRoom.isFavorite)
    } else {
      setTitle(`${currentDistrictName.replace(/(新区|区)$/, '')} · ${currentRoom.name}`)
      setCommunityTag('')
      setNotes('')
      setIsFavorite(true)
    }
  }, [open, activeCloudRoom, currentDistrictName, currentRoom.name])

  useEffect(() => {
    if (otpCooldown <= 0) return
    const timer = window.setInterval(() => {
      setOtpCooldown(prev => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [otpCooldown])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const districtMap = useMemo(() => {
    const map: Record<string, string> = {}
    for (const d of districts) map[d.id] = d.district
    return map
  }, [districts])

  const filteredRooms = useMemo(() => {
    const kw = searchText.trim().toLowerCase()
    return rooms.filter(item => {
      if (onlyFavorites && !item.isFavorite) return false
      if (districtFilter !== 'all' && item.districtId !== districtFilter) return false
      if (kw) {
        const hay = `${item.title} ${item.communityTag} ${item.notes} ${districtMap[item.districtId] || ''}`.toLowerCase()
        if (!hay.includes(kw)) return false
      }
      return true
    })
  }, [rooms, onlyFavorites, districtFilter, searchText, districtMap])

  if (!open) return null

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAuthError('')
    setAuthBusy(true)
    try {
      if (authMode === 'login') {
        const res = await cloudApi.login(email, password)
        onAuthSuccess(res.user, res.preferences)
        onNotify(`欢迎回来，${res.user.displayName}`)
      } else if (authMode === 'register') {
        const res = await cloudApi.register(email, password, displayName)
        onAuthSuccess(res.user, res.preferences)
        onNotify(`账号已创建，可随时收藏房型到云端`)
      } else {
        const res = await cloudApi.verifyOtp(email, otpCode, displayName)
        onAuthSuccess(res.user, res.preferences)
        onNotify(`验证码登录成功，欢迎 ${res.user.displayName}`)
      }
      setPassword('')
      setOtpCode('')
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : '网络异常，请稍后再试。')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleRequestOtp = async () => {
    setAuthError('')
    if (!email.trim()) {
      setAuthError('请先填写邮箱地址。')
      return
    }
    setAuthBusy(true)
    try {
      await cloudApi.requestOtp(email)
      setOtpSent(true)
      setOtpCooldown(60)
      onNotify('6 位验证码已发送到你的邮箱，10 分钟内有效')
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : '验证码发送失败，请稍后再试。')
    } finally {
      setAuthBusy(false)
    }
  }

  const buildPayload = () => ({
    title: title.trim() || currentRoom.name,
    communityTag: communityTag.trim(),
    notes: notes.trim(),
    isFavorite,
    districtId: currentDistrictId,
    areaSqm: Number(currentAreaSqm.toFixed(2)),
    monthlyRent: currentRoom.lease.monthlyRent || currentRent,
    roomfitScore: currentScore,
    room: currentRoom,
  })

  const handleSave = async (mode: 'create' | 'update') => {
    setSaving(true)
    try {
      const payload = buildPayload()
      const res =
        mode === 'update' && activeCloudRoom
          ? await cloudApi.updateRoom(activeCloudRoom.id, payload)
          : await cloudApi.createRoom(payload)
      onSavedRoom(res.room)
      onNotify(mode === 'update' ? `已覆盖更新云端方案「${res.room.title}」` : `已收藏到云端 D1：「${res.room.title}」`)
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '保存失败，请检查网络连接。')
    } finally {
      setSaving(false)
    }
  }

  const handleLoad = async (id: string) => {
    setBusyId(id)
    try {
      const res = await cloudApi.getRoom(id)
      onLoadRoom(res.room)
      onClose()
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '读取云端房型失败。')
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleFav = async (item: SavedRoomSummary) => {
    setBusyId(item.id)
    try {
      await cloudApi.toggleFavorite(item.id, !item.isFavorite)
      await onRefreshRooms()
      onNotify(!item.isFavorite ? `已星标收藏「${item.title}」` : `已取消星标「${item.title}」`)
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '更新收藏状态失败。')
    } finally {
      setBusyId(null)
    }
  }

  const handleShare = async (item: SavedRoomSummary) => {
    setBusyId(item.id)
    try {
      if (item.shareEnabled && item.shareUrl) {
        await copyText(item.shareUrl)
        onNotify('只读分享链接已复制，可直接发给室友或中介看 720° 房型')
        return
      }
      const res = await cloudApi.setShare(item.id, true)
      await onRefreshRooms()
      if (res.shareUrl) {
        await copyText(res.shareUrl)
        onNotify('已开启只读分享并复制链接')
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '生成分享链接失败。')
    } finally {
      setBusyId(null)
    }
  }

  const handleDisableShare = async (item: SavedRoomSummary) => {
    setBusyId(item.id)
    try {
      await cloudApi.setShare(item.id, false)
      await onRefreshRooms()
      onNotify(`已关闭「${item.title}」的公开分享`)
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '关闭分享失败。')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (item: SavedRoomSummary) => {
    setBusyId(item.id)
    try {
      await cloudApi.deleteRoom(item.id)
      setConfirmDeleteId(null)
      onDeletedRoom(item.id)
      onNotify(`已移除「${item.title}」`)
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : '删除失败。')
    } finally {
      setBusyId(null)
    }
  }

  const favCount = rooms.filter(r => r.isFavorite).length
  const segIndex = authMode === 'login' ? 0 : authMode === 'register' ? 1 : 2

  return (
    <div className="cv-backdrop" role="dialog" aria-modal="true" aria-labelledby="cv-modal-title" onClick={e => {
      if (e.target === e.currentTarget) onClose()
    }}>
      <div className="cv-sheet">
        <header className="cv-header">
          <div className="cv-header-title">
            <span className="cv-cloud-badge"><Cloud size={15} /></span>
            <div>
              <h2 id="cv-modal-title">云端收藏与房型库</h2>
              <p>Cloudflare D1 亚太边缘持久化 · 跨设备同步与分享</p>
            </div>
          </div>
          <button type="button" className="cv-close" aria-label="关闭云端房型库" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <div className="cv-body">
          {!user ? (
            <section className="cv-card cv-auth-card">
              <div className="cv-auth-intro">
                <Sparkles size={16} />
                <div>
                  <strong>登录你的住好房云端账号</strong>
                  <span>保存每套房型的 2D/3D/720° 布局、干湿分离配置、看房打勾记录与只读分享链接。</span>
                </div>
              </div>

              <div className="cv-segmented ios-segmented" role="tablist" aria-label="登录方式">
                <span
                  className="ios-seg-thumb"
                  aria-hidden="true"
                  style={{ width: 'calc((100% - 6px) / 3)', transform: `translateX(${segIndex * 100}%)` }}
                />
                <button type="button" role="tab" aria-selected={authMode === 'login'} className={authMode === 'login' ? 'active' : ''}
                  onClick={() => { setAuthMode('login'); setAuthError('') }}>邮箱登录</button>
                <button type="button" role="tab" aria-selected={authMode === 'register'} className={authMode === 'register' ? 'active' : ''}
                  onClick={() => { setAuthMode('register'); setAuthError('') }}>快速注册</button>
                <button type="button" role="tab" aria-selected={authMode === 'otp'} className={authMode === 'otp' ? 'active' : ''}
                  onClick={() => { setAuthMode('otp'); setAuthError('') }}>邮箱验证码</button>
              </div>

              {authMode === 'otp' && !capabilities.emailOtpEnabled ? (
                <div className="cv-otp-notice">
                  <Mail size={16} />
                  <div>
                    <strong>邮箱验证码通道已就绪（待绑定发信密钥）</strong>
                    <p>当前 Cloudflare 账号尚未接入发信密钥（<code>RESEND_API_KEY</code> 或 <code>BREVO_API_KEY</code>）。配置后此处将自动启用 6 位邮箱验证码登录；现在可先使用「快速注册 / 邮箱登录」立即体验云端持久化。</p>
                    <div className="cv-otp-actions">
                      <button type="button" className="cv-btn primary" onClick={() => setAuthMode('register')}>去快速注册</button>
                      <button type="button" className="cv-btn" onClick={() => setAuthMode('login')}>已有账号登录</button>
                    </div>
                  </div>
                </div>
              ) : (
                <form className="cv-form" onSubmit={e => void handleAuthSubmit(e)}>
                  <label className="cv-field">
                    <span><Mail size={13} />邮箱地址</span>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="name@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                    />
                  </label>

                  {authMode === 'register' && (
                    <label className="cv-field">
                      <span>昵称（可选，用于分享卡片展示）</span>
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="如：小李看房笔记"
                        value={displayName}
                        onChange={e => setDisplayName(e.target.value)}
                      />
                    </label>
                  )}

                  {authMode !== 'otp' ? (
                    <label className="cv-field">
                      <span><KeyRound size={13} />登录密码（至少 6 位）</span>
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={128}
                        autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                        placeholder="输入密码"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                      />
                    </label>
                  ) : (
                    <div className="cv-otp-row">
                      <label className="cv-field">
                        <span>6 位邮箱验证码</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          placeholder="请输入 6 位数字"
                          value={otpCode}
                          onChange={e => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        />
                      </label>
                      <button
                        type="button"
                        className="cv-btn"
                        disabled={authBusy || otpCooldown > 0}
                        onClick={() => void handleRequestOtp()}
                      >
                        {otpCooldown > 0 ? `${otpCooldown}s 后重发` : otpSent ? '重新发送' : '获取验证码'}
                      </button>
                    </div>
                  )}

                  {authError && <div className="cv-error" role="alert">{authError}</div>}

                  <button type="submit" className="cv-btn primary cv-submit" disabled={authBusy}>
                    {authBusy ? '处理中…' : authMode === 'login' ? '登录并同步云端' : authMode === 'register' ? '注册并开启云端收藏' : '验证并登录'}
                  </button>
                </form>
              )}
            </section>
          ) : (
            <>
              {/* Account Bar */}
              <section className="cv-user-bar">
                <div className="cv-user-meta">
                  <span className="cv-avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{user.displayName}</strong>
                    <small>{user.email} · {rooms.length} 套方案（{favCount} 收藏）</small>
                  </div>
                </div>
                <button type="button" className="cv-btn ghost" onClick={() => void onLogout()}>
                  <LogOut size={14} />退出
                </button>
              </section>

              {/* Save / Update Current Room */}
              <section className="cv-card cv-save-card">
                <div className="cv-card-head">
                  <strong>
                    {activeCloudRoom ? <><Cloud size={15} />当前已关联云端方案</> : <><Bookmark size={15} />保存当前房型到云端</>}
                  </strong>
                  <button
                    type="button"
                    className={'cv-fav-toggle' + (isFavorite ? ' is-fav' : '')}
                    aria-pressed={isFavorite}
                    onClick={() => setIsFavorite(!isFavorite)}
                  >
                    <Star size={13} fill={isFavorite ? 'currentColor' : 'none'} />
                    {isFavorite ? '星标收藏' : '普通保存'}
                  </button>
                </div>

                <div className="cv-snapshot-pills">
                  <span><MapPin size={11} />{currentDistrictName}</span>
                  <span>{currentRoom.loft.enabled ? '复式 LOFT' : '平层'}</span>
                  <span>{currentAreaSqm.toFixed(1)}㎡</span>
                  <span>{currentRoom.ensuite.enabled ? (currentRoom.ensuite.wetDrySeparated ? '干湿分离' : '普通独卫') : '无独卫'}</span>
                  <span>{stoveLabel(currentRoom.kitchenette.enabled ? currentRoom.kitchenette.stoveType : 'none')}</span>
                  <span>¥{(currentRoom.lease.monthlyRent || currentRent).toLocaleString('zh-CN')}/月</span>
                  <span>评分 {currentScore}</span>
                </div>

                <div className="cv-form-grid">
                  <label className="cv-field">
                    <span>方案名称</span>
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="例如：张江广兰路 35㎡ 复式首选"
                      value={title}
                      onChange={e => setTitle(e.target.value)}
                    />
                  </label>
                  <label className="cv-field">
                    <span>小区 / 房源标签</span>
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="如：广兰路 2 号线 · 4 楼朝南"
                      value={communityTag}
                      onChange={e => setCommunityTag(e.target.value)}
                    />
                  </label>
                </div>

                <label className="cv-field">
                  <span>看房与中介备注</span>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    placeholder="记录房东底价、水电单价、隔音感受、可议价空间…"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                  />
                </label>

                <div className="cv-save-actions">
                  {activeCloudRoom ? (
                    <>
                      <button type="button" className="cv-btn primary" disabled={saving} onClick={() => void handleSave('update')}>
                        <Check size={14} />{saving ? '同步中…' : '覆盖更新原方案'}
                      </button>
                      <button type="button" className="cv-btn" disabled={saving} onClick={() => void handleSave('create')}>
                        <Plus size={14} />另存为新收藏
                      </button>
                    </>
                  ) : (
                    <button type="button" className="cv-btn primary" disabled={saving} onClick={() => void handleSave('create')}>
                      <BookmarkCheck size={14} />{saving ? '正在写入 D1…' : '立即收藏并保存到云端'}
                    </button>
                  )}
                </div>
              </section>

              {/* Vault List & Comparison */}
              <section className="cv-vault-section">
                <div className="cv-vault-toolbar">
                  <div className="cv-filter-pills">
                    <button type="button" className={!onlyFavorites ? 'active' : ''} onClick={() => setOnlyFavorites(false)}>
                      全部 ({rooms.length})
                    </button>
                    <button type="button" className={onlyFavorites ? 'active' : ''} onClick={() => setOnlyFavorites(true)}>
                      <Star size={12} />收藏 ({favCount})
                    </button>
                  </div>
                  {rooms.length >= 2 && (
                    <button
                      type="button"
                      className={'cv-btn compact' + (compareMode ? ' active' : '')}
                      onClick={() => setCompareMode(!compareMode)}
                    >
                      <Columns2 size={13} />{compareMode ? '返回列表' : '横向对比'}
                    </button>
                  )}
                </div>

                <div className="cv-search-row">
                  <div className="cv-search-input">
                    <Search size={14} />
                    <input
                      type="text"
                      placeholder="按方案名、小区或备注搜索…"
                      value={searchText}
                      onChange={e => setSearchText(e.target.value)}
                    />
                  </div>
                  <div className="cv-district-select">
                    <CustomSelect
                      compact
                      ariaLabel="按上海行政区筛选"
                      value={districtFilter}
                      options={[
                        { value: 'all', label: '全上海' },
                        ...districts.map(d => ({ value: d.id, label: d.district })),
                      ]}
                      onChange={setDistrictFilter}
                    />
                  </div>
                </div>

                {loadingRooms ? (
                  <div className="cv-empty">正在从 Cloudflare D1 读取你的房型库…</div>
                ) : filteredRooms.length === 0 ? (
                  <div className="cv-empty">
                    {rooms.length === 0
                      ? '云端还没有收藏房型，点击上方「立即收藏并保存到云端」即可永久保存当前户型。'
                      : '当前筛选条件下没有匹配的房型方案。'}
                  </div>
                ) : compareMode ? (
                  <div className="cv-compare-wrap">
                    <table className="cv-compare-table">
                      <thead>
                        <tr>
                          <th>对比项</th>
                          {filteredRooms.slice(0, 6).map(item => (
                            <th key={item.id}>
                              <span>{item.title}</span>
                              {item.communityTag && <small>{item.communityTag}</small>}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>上海行政区</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id}>{districtMap[i.districtId] || i.districtId}</td>)}
                        </tr>
                        <tr>
                          <td>参考月租</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id} className="num"><b>¥{i.monthlyRent.toLocaleString('zh-CN')}</b>/月</td>)}
                        </tr>
                        <tr>
                          <td>套内面积</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id} className="num">{i.areaSqm.toFixed(1)}㎡ ({i.isLoft ? '复式' : '平层'})</td>)}
                        </tr>
                        <tr>
                          <td>卫浴配置</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id}>{i.hasEnsuite ? (i.wetDrySeparated ? '干湿分离' : '普通独卫') : '无独卫'}</td>)}
                        </tr>
                        <tr>
                          <td>厨房灶台</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id}>{stoveLabel(i.stoveType)}</td>)}
                        </tr>
                        <tr>
                          <td>避坑评分</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id} className="num"><b>{i.roomfitScore}</b> 分</td>)}
                        </tr>
                        <tr>
                          <td>看房核验</td>
                          {filteredRooms.slice(0, 6).map(i => <td key={i.id} className="num">{i.viewingDone} / 8 项</td>)}
                        </tr>
                        <tr>
                          <td>快捷载入</td>
                          {filteredRooms.slice(0, 6).map(i => (
                            <td key={i.id}>
                              <button type="button" className="cv-btn compact primary" onClick={() => void handleLoad(i.id)}>载入画布</button>
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="cv-room-list">
                    {filteredRooms.map(item => {
                      const isCurrent = activeCloudRoom?.id === item.id
                      const isBusy = busyId === item.id
                      return (
                        <article key={item.id} className={'cv-room-item' + (isCurrent ? ' is-current' : '')}>
                          <div className="cv-room-head">
                            <div className="cv-room-title-wrap">
                              <button
                                type="button"
                                className={'cv-star' + (item.isFavorite ? ' is-fav' : '')}
                                aria-label={item.isFavorite ? '取消收藏' : '加入星标收藏'}
                                disabled={isBusy}
                                onClick={() => void handleToggleFav(item)}
                              >
                                <Star size={15} fill={item.isFavorite ? 'currentColor' : 'none'} />
                              </button>
                              <div>
                                <h3>
                                  {item.title}
                                  {isCurrent && <em className="cv-live-tag">编辑中</em>}
                                </h3>
                                <div className="cv-room-sub">
                                  <span>{districtMap[item.districtId] || item.districtId}</span>
                                  {item.communityTag && <><span>·</span><span>{item.communityTag}</span></>}
                                </div>
                              </div>
                            </div>
                            <strong className="cv-room-rent num">¥{item.monthlyRent.toLocaleString('zh-CN')}<small>/月</small></strong>
                          </div>

                          <div className="cv-room-tags">
                            <span>{item.isLoft ? '复式 LOFT' : '平层'} · {item.areaSqm.toFixed(1)}㎡</span>
                            <span>{item.hasEnsuite ? (item.wetDrySeparated ? '干湿分离' : '普通独卫') : '无独卫'}</span>
                            <span>{stoveLabel(item.stoveType)}</span>
                            <span>评分 {item.roomfitScore}</span>
                            <span>看房 {item.viewingDone}/8</span>
                          </div>

                          {item.notes && <p className="cv-room-notes">{item.notes}</p>}

                          {item.shareEnabled && item.shareUrl && (
                            <div className="cv-share-bar">
                              <Link2 size={12} />
                              <code>{item.shareUrl}</code>
                              <button type="button" onClick={() => void handleShare(item)} title="复制分享链接"><Copy size={12} /></button>
                              <button type="button" onClick={() => void handleDisableShare(item)} title="关闭分享">关闭</button>
                            </div>
                          )}

                          <div className="cv-room-actions">
                            <button type="button" className="cv-btn compact primary" disabled={isBusy} onClick={() => void handleLoad(item.id)}>
                              <FolderOpen size={13} />{isBusy ? '读取中…' : '载入画布'}
                            </button>
                            <button type="button" className="cv-btn compact" disabled={isBusy} onClick={() => void handleShare(item)}>
                              <Share2 size={13} />{item.shareEnabled ? '复制分享' : '分享链接'}
                            </button>
                            {confirmDeleteId === item.id ? (
                              <button type="button" className="cv-btn compact danger" disabled={isBusy} onClick={() => void handleDelete(item)}>
                                确认删除
                              </button>
                            ) : (
                              <button type="button" className="cv-btn compact ghost" disabled={isBusy} onClick={() => setConfirmDeleteId(item.id)}>
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
