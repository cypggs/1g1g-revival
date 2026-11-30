// 网易云扫码登录：QR 生成/轮询/Cookie 存取（用户自己的 VIP 账号，等同官方客户端登录）
import QRCode from 'qrcode'
import { db, now } from './db.mjs'
import { eapiPost, get } from './netease.mjs'

const QR_TYPE = 3 // 3 = 客户端扫码（mygo-music-netease 验证过的取值）
const PENDING_TTL = 180_000
// unikey -> { at, cookies }：整个扫码流程串同一套访客 Cookie（NMTID 等），
// 避免 unikey 生成与轮询之间设备指纹不一致触发网易云风控
const pendingKeys = new Map()

function cleanupPending() {
  const t = now()
  for (const [k, v] of pendingKeys) if (t - v.at > PENDING_TTL) pendingKeys.delete(k)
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
  if (!row) return null
  // 登录瞬间拉取资料可能因上游抖动失败，这里惰性补拉一次
  if (!row.nickname) void fetchProfile(ctx)
  return { nickname: row.nickname, vipType: row.vip_type }
}

export function unbind(ctx) {
  if (!ctx.userId && !ctx.deviceId) return
  db.prepare('DELETE FROM netease_auth WHERE bind_key = ?').run(bindKeyFor(ctx))
}

// 1) 生成 unikey + QR data URL
export async function createQr() {
  cleanupPending()
  const { data, setCookies } = await eapiPost('/api/login/qrcode/unikey', { type: QR_TYPE })
  const unikey = data.unikey
  pendingKeys.set(unikey, { at: now(), cookies: pickCookies(setCookies || []) })
  const qrurl = `https://music.163.com/login?codekey=${unikey}`
  const qr = await QRCode.toDataURL(qrurl, { width: 220, margin: 1 })
  return { key: unikey, qr }
}

// 2) 轮询扫码状态；803 时保存 Cookie 并拉取昵称/VIP 信息
export async function checkQr(key, ctx) {
  cleanupPending()
  const pending = pendingKeys.get(key)
  if (!pending) return { code: 800, message: '二维码已过期，请刷新' }
  const session = { ...pending.cookies, ...loadSession(ctx) }
  const { data, setCookies } = await eapiPost('/api/login/qrcode/client/login', { key, type: QR_TYPE }, session)
  const code = data.code
  if (code === 803) {
    pendingKeys.delete(key)
    saveCookies([...(setCookies || []), ...cookiePairsFrom(pending.cookies)], ctx)
    const profile = await fetchProfile(ctx)
    return { code: 803, profile }
  }
  if (code === 800) pendingKeys.delete(key)
  return { code, message: data.message || '' }
}

function pickCookies(setCookies) {
  const picked = {}
  for (const raw of setCookies) {
    const [pair] = raw.split(';')
    const eq = pair.indexOf('=')
    const name = pair.slice(0, eq).trim()
    if (['MUSIC_U', '__csrf', 'NMTID'].includes(name)) picked[name] = pair.slice(eq + 1).trim()
  }
  return picked
}

function cookiePairsFrom(obj) {
  return Object.entries(obj).map(([k, v]) => `${k}=${v}`)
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

// ---- 短信验证码登录（扫码被风控时的备选通道） ----
export async function sendSms(phone) {
  const { data } = await eapiPost('/api/sms/captcha/sent', { cellphone: phone })
  if (data.code !== 200) throw new Error(data.message || '验证码发送失败，请稍后再试')
  return true
}

export async function loginBySms(phone, captcha, ctx) {
  const { data, setCookies } = await eapiPost('/api/login/cellphone', {
    phone, countrycode: '86', captcha, rememberLogin: 'true',
  })
  if (data.code !== 200) return { code: data.code, message: data.message || data.msg || '登录失败' }
  saveCookies(setCookies || [], ctx)
  const profile = await fetchProfile(ctx)
  return { code: 200, profile }
}

// 用新 Cookie 拉账号信息（接口抖动时重试 3 次；最终失败降级为空昵称，不影响登录本身）
async function fetchProfile(ctx) {
  const session = loadSession(ctx)
  let nickname = '', vipType = 0
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await get('https://music.163.com/api/nuser/account/get', {}, session)
      const profile = res.profile || res.account || {}
      nickname = profile.nickname || profile.userName || ''
      vipType = profile.vipType ?? 0
      break
    } catch {
      if (attempt < 2) await new Promise((r) => setTimeout(r, 800))
    }
  }
  db.prepare('UPDATE netease_auth SET nickname = ?, vip_type = ?, last_used_at = ? WHERE bind_key = ?')
    .run(nickname, vipType, now(), bindKeyFor(ctx))
  return { nickname, vipType }
}
