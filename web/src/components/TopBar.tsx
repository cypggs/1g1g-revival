import { useState } from 'react'
import { useApp } from '../stores/appStore'
import type { ThemeName } from '../types'

const SWATCHES: { name: ThemeName; className: string; label: string }[] = [
  { name: 'blue', className: 'swatch-blue', label: '淡蓝色' },
  { name: 'red', className: 'swatch-red', label: '红色' },
  { name: 'ocean', className: 'swatch-ocean', label: '蓝色' },
  { name: 'black', className: 'swatch-black', label: '黑色' },
  { name: 'google', className: 'swatch-google', label: 'Google 色' },
]

export function TopBar() {
  const { user, theme, setTheme, setAuthModal, logout, setSettingsOpen, neAuth, setNeAuthOpen } = useApp()
  const [helpOpen, setHelpOpen] = useState(false)

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo-mark"><img src="/logo.png" alt="亦歌" className="logo-img" /></span>
        <span className="logo-text">亦歌</span>
        <span className="beta">Beta</span>
      </div>
      <div className="user-zone">
        <button
          className={`link ne-login-btn${neAuth ? ' bound' : ''}`}
          title={neAuth ? `已绑定网易云：${neAuth.nickname}` : '扫码登录网易云音乐，畅听 VIP 歌曲'}
          onClick={() => setNeAuthOpen(true)}
        >
          {neAuth ? `🎵 ${neAuth.nickname}` : 'VIP'}
          {neAuth && neAuth.vipType > 0 && <span className="ne-vip-badge">黑胶</span>}
        </button>
        {user ? (
          <>
            <span className="welcome">欢迎你! {user.name}</span>
            <button className="link" onClick={() => setSettingsOpen(true)}>设置</button>
            <button className="link" onClick={() => void logout()}>退出</button>
          </>
        ) : (
          <>
            <button className="link" onClick={() => setAuthModal('register')}>注册</button>
            <button className="link" onClick={() => setAuthModal('login')}>登录</button>
          </>
        )}
        <a className="link" href="https://github.com/cypggs/1g1g-revival" target="_blank" rel="noreferrer">GitHub</a>
        <a className="link" href="https://tieba.baidu.com/f?kw=%E4%BA%A6%E6%AD%8C" target="_blank" rel="noreferrer">亦歌吧</a>
        <button className="link" onClick={() => setHelpOpen(true)}>帮助</button>
        <span className="swatches" title="配色方案">
          {SWATCHES.map((s) => (
            <button
              key={s.name}
              className={`${s.className}${theme === s.name ? ' active' : ''}`}
              title={s.label}
              onClick={() => setTheme(s.name)}
            />
          ))}
        </span>
      </div>
      {helpOpen && (
        <div className="modal-mask" onClick={() => setHelpOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <span>键盘快捷键</span>
              <button className="close" onClick={() => setHelpOpen(false)}>✕</button>
            </div>
            <div className="modal-body help-body">
              <div><kbd>T</kbd>热门榜单</div>
              <div><kbd>F</kbd>我的收藏</div>
              <div><kbd>H</kbd>刚刚听过</div>
              <div><kbd>P</kbd>播放 / 暂停</div>
              <div><kbd>N</kbd>下一首</div>
              <div><kbd>M</kbd>静音</div>
              <p className="help-tip">双击「下一首」按钮可更换当前歌曲的播放源。</p>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
