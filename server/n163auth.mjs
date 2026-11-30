// 网易云扫码登录：QR 生成/轮询/Cookie 存取（用户自己的 VIP 账号，等同官方客户端登录）
import QRCode from 'qrcode'
import { db, now } from './db.mjs'
import { eapiPost, get } from './netease.mjs'

const QR_TYPE = 3 // 3 = 客户端扫码（mygo 验证过的取值）
const PENDING_TTL = 180_000
const pendingKeys = new Map() // unikey -> createdAt

function cleanupPending() {
  const t = now()
  for (const [k, at] of pendingKeys) if (t - at > PENDING_TTL) pendingKeys.delete(k)
}

// 绑定键：已登录 1g1g 用户按账号，匿名按设备
export function bindKeyFor(ctx) {
  return ctx.userId ? `user:${ctx.userId}` : `device:${ctx.deviceId || 'unknown'}`
}

export function loadSession(ctx) {
  if (!ctx.userId && !ctx.deviceId) return {}
  const row = db.prepare('SELECT cookie_json FROM netease_auth WHERE bind_key = ?').get(bindKeyFor(ctx))
  if (!row) return {}
  try {
    const parsed = JSON.parse(row.cookie_json)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch { return {} }
}

export function authTag(ctx) {
  return ctx.userId || ctx.deviceId ? (loadSession(ctx).MUSIC_U ? 'vip' : 'free') : 'free'
}

export function getProfile(ctx) {
  if (!ctx.userId && !ctx.deviceId) return null
  const row = db.prepare('SELECT nickname, vip_type FROM netease_auth WHERE bind_key = ?').get(bindKeyFor(ctx))
  return row ? { nickname: row.nickname, vipType: row.vip_type } : null
}

export function unbind(ctx) {
  if (!ctx.userId && !ctx.deviceId) return
  db.prepare('DELETE FROM netease_auth WHERE bind_key = ?').run(bindKeyFor(ctx))
}

// 1) 生成 unikey + QR data URL
export async function createQr() {
  cleanupPending()
  const { data } = await eapiPost('/api/login/qrcode/unikey', { type: QR_TYPE })
  const unikey = data.unikey
  pendingKeys.set(unikey, now())
  const qrurl = `https://music.163.com/login?codekey=${unikey}`
  const qr = await QRCode.toDataURL(qrurl, { width: 220, margin: 1 })
  return { key: unikey, qr }
}

// 2) 轮询扫码状态；803 时保存 Cookie 并拉取昵称/VIP 信息
export async function checkQr(key, ctx) {
  cleanupPending()
  if (!pendingKeys.has(key)) return { code: 800, message: '二维码已过期，请刷新' }
  const session = loadSession(ctx)
  const { data, setCookies } = await eapiPost('/api/login/qrcode/client/login', { key, type: QR_TYPE }, session)
  const code = data.code
  if (code === 803) {
    pendingKeys.delete(key)
    saveCookies(setCookies || [], ctx)
    const profile = await fetchProfile(ctx)
    return { code: 803, profile }
  }
  if (code === 800) pendingKeys.delete(key)
  return { code, message: data.message || '' }
}

function saveCookies(setCookies, ctx) {
  const picked = {}
  for (const raw of setCookies) {
    const [pair] = raw.split(';')
    const eq = pair.indexOf('=')
    const name = pair.slice(0, eq).trim()
    if (['MUSIC_U', '__csrf', 'NMTID'].includes(name)) picked[name] = pair.slice(eq + 1).trim()
  }
  if (!picked.MUSIC_U) return
  db.prepare(`
    INSERT INTO netease_auth (bind_key, cookie_json, created_at, last_used_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(bind_key) DO UPDATE SET
      cookie_json = excluded.cookie_json, last_used_at = excluded.last_used_at
  `).run(bindKeyFor(ctx), JSON.stringify(picked), now(), now())
}

// 3) 用新 Cookie 拉账号信息（接口失效时降级为空昵称，不影响登录本身）
async function fetchProfile(ctx) {
  const session = loadSession(ctx)
  let nickname = '', vipType = 0
  try {
    const { data } = await get('https://music.163.com/api/user/account', {}, session)
    const profile = data.profile || data.account || {}
    nickname = profile.nickname || profile.userName || ''
    vipType = profile.vipType ?? 0
  } catch { /* 降级 */ }
  db.prepare('UPDATE netease_auth SET nickname = ?, vip_type = ?, last_used_at = ? WHERE bind_key = ?')
    .run(nickname, vipType, now(), bindKeyFor(ctx))
  return { nickname, vipType }
}
