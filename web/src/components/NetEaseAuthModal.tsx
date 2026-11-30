// 网易云登录弹窗：扫码 / 短信验证码 两种方式 + 绑定/解绑
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../stores/appStore'
import { get, post } from '../services/api'

type QrState = 'loading' | 'waiting' | 'confirming' | 'expired' | 'error'

export function NetEaseAuthModal() {
  const { neAuthOpen, setNeAuthOpen, neAuth, fetchNeAuth, unbindNe } = useApp()
  const [tab, setTab] = useState<'qr' | 'sms'>('qr')
  const [qr, setQr] = useState('')
  const [state, setState] = useState<QrState>('loading')
  const [error, setError] = useState('')
  const keyRef = useRef('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // 短信登录表单
  const [phone, setPhone] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [smsSending, setSmsSending] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const [smsError, setSmsError] = useState('')

  async function loadQr() {
    setState('loading')
    setError('')
    try {
      const data = await get<{ key: string; qr: string }>('/api/n163/qr')
      keyRef.current = data.key
      setQr(data.qr)
      setState('waiting')
    } catch {
      setState('error')
      setError('二维码生成失败，请稍后重试')
    }
  }

  function stopPolling() {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
  }

  useEffect(() => {
    if (!neAuthOpen) { stopPolling(); return }
    if (neAuth) return // 已绑定：展示账号信息，不拉二维码
    if (tab !== 'qr') { stopPolling(); return }
    void loadQr()
    pollRef.current = setInterval(async () => {
      if (!keyRef.current) return
      try {
        const r = await get<{ code: number; message?: string; profile?: { nickname: string; vipType: number } }>(
          `/api/n163/qr/check?key=${encodeURIComponent(keyRef.current)}`
        )
        if (r.code === 801) setState('waiting')
        else if (r.code === 802) setState('confirming')
        else if (r.code === 803) {
          stopPolling()
          // 登录成功立即关闭弹窗，账号信息后台刷新
          void fetchNeAuth()
          setNeAuthOpen(false)
        } else if (r.code === 800) { stopPolling(); setState('expired') }
      } catch { /* 轮询失败下次再试 */ }
    }, 2000)
    return stopPolling
  }, [neAuthOpen, neAuth, tab])

  // 发送验证码 60s 冷却
  useEffect(() => {
    if (countdown <= 0) return
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [countdown])

  async function sendCode() {
    setSmsError('')
    if (!/^1\d{10}$/.test(phone)) { setSmsError('请输入正确的 11 位手机号'); return }
    setSmsSending(true)
    try {
      const r = await post<{ code: number; message?: string }>('/api/n163/sms', { phone })
      if (r.code !== 200) { setSmsError(r.message || '发送失败，请稍后再试'); return }
      setCountdown(60)
    } catch {
      setSmsError('发送失败，请检查网络后重试')
    } finally {
      setSmsSending(false)
    }
  }

  async function smsLogin() {
    setSmsError('')
    if (!/^\d{4,8}$/.test(captcha)) { setSmsError('请输入收到的验证码'); return }
    try {
      const r = await post<{ code: number; message?: string }>('/api/n163/sms/login', { phone, captcha })
      if (r.code !== 200) { setSmsError(r.message || '登录失败，请确认验证码'); return }
      // 登录成功立即关闭弹窗，账号信息后台刷新
      void fetchNeAuth()
      setNeAuthOpen(false)
    } catch {
      setSmsError('登录失败，请稍后重试')
    }
  }

  if (!neAuthOpen) return null

  return (
    <div className="modal-mask" onClick={() => setNeAuthOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span>网易云音乐登录</span>
          <button className="close" onClick={() => setNeAuthOpen(false)}>✕</button>
        </div>
        <div className="modal-body ne-auth-body">
          {neAuth ? (
            <>
              <p>已绑定网易云账号：<strong>{neAuth.nickname || '未知昵称'}</strong>{neAuth.vipType > 0 && <span className="ne-vip-badge">VIP</span>}</p>
              <p className="hint">取流已使用该账号，VIP 歌曲可完整播放。</p>
              <div className="modal-actions" style={{ padding: 0, justifyContent: 'center' }}>
                <button className="ghost-btn" onClick={() => void unbindNe()}>解除绑定</button>
                <button className="primary-btn" onClick={() => setNeAuthOpen(false)}>完成</button>
              </div>
            </>
          ) : (
            <>
              <div className="ne-tabs">
                <button className={`ne-tab${tab === 'qr' ? ' active' : ''}`} onClick={() => setTab('qr')}>扫码登录</button>
                <button className={`ne-tab${tab === 'sms' ? ' active' : ''}`} onClick={() => setTab('sms')}>短信登录</button>
              </div>
              {tab === 'qr' ? (
                <>
                  <div className="ne-qr-box">
                    {qr && state !== 'expired' ? <img src={qr} alt="网易云登录二维码" /> : <div className="ne-qr-placeholder">加载中…</div>}
                    {state === 'confirming' && <div className="ne-qr-mask">已扫码，请在手机上确认</div>}
                    {state === 'expired' && <div className="ne-qr-mask clickable" onClick={() => void loadQr()}>二维码已过期<br />点击刷新</div>}
                  </div>
                  {state === 'error' && <div className="error-text">{error}</div>}
                  <p className="hint">打开网易云音乐 App 扫码登录，即可畅听 VIP 歌曲。<br />不登录则继续使用免费试听资源。</p>
                </>
              ) : (
                <>
                  <div className="ne-sms-form">
                    <input
                      className="ne-input"
                      type="tel"
                      placeholder="手机号"
                      maxLength={11}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    />
                    <div className="ne-sms-row">
                      <input
                        className="ne-input"
                        type="text"
                        inputMode="numeric"
                        placeholder="验证码"
                        maxLength={8}
                        value={captcha}
                        onChange={(e) => setCaptcha(e.target.value.replace(/\D/g, ''))}
                      />
                      <button className="ghost-btn" disabled={smsSending || countdown > 0} onClick={() => void sendCode()}>
                        {countdown > 0 ? `${countdown}s` : '发送验证码'}
                      </button>
                    </div>
                    {smsError && <div className="error-text">{smsError}</div>}
                    <button className="primary-btn ne-sms-login" onClick={() => void smsLogin()}>登录</button>
                  </div>
                  <p className="hint">使用网易云音乐账号绑定的手机号接收验证码登录，<br />效果与扫码一致，扫码报异常时可用此方式。</p>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
