// 网易云扫码登录弹窗：QR 展示 + 轮询 + 绑定/解绑
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../stores/appStore'
import { get, post } from '../services/api'

type QrState = 'loading' | 'waiting' | 'confirming' | 'expired' | 'success' | 'error'

export function NetEaseAuthModal() {
  const { neAuthOpen, setNeAuthOpen, neAuth, fetchNeAuth, unbindNe } = useApp()
  const [qr, setQr] = useState('')
  const [state, setState] = useState<QrState>('loading')
  const [error, setError] = useState('')
  const keyRef = useRef('')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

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
          setState('success')
          await fetchNeAuth()
          setTimeout(() => setNeAuthOpen(false), 1200)
        } else if (r.code === 800) { stopPolling(); setState('expired') }
      } catch { /* 轮询失败下次再试 */ }
    }, 2000)
    return stopPolling
  }, [neAuthOpen, neAuth])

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
              <div className="ne-qr-box">
                {qr && state !== 'expired' ? <img src={qr} alt="网易云登录二维码" /> : <div className="ne-qr-placeholder">加载中…</div>}
                {state === 'confirming' && <div className="ne-qr-mask">已扫码，请在手机上确认</div>}
                {state === 'expired' && <div className="ne-qr-mask clickable" onClick={() => void loadQr()}>二维码已过期<br />点击刷新</div>}
                {state === 'success' && <div className="ne-qr-mask">登录成功</div>}
              </div>
              {state === 'error' && <div className="error-text">{error}</div>}
              <p className="hint">打开网易云音乐 App 扫码登录，即可畅听 VIP 歌曲。<br />不扫码则继续使用免费试听资源。</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
