// 轻量全局通知：顶部自动浮现、定时隐去，不打断操作
import { create } from 'zustand'

export interface ToastItem { id: number; text: string; kind: 'info' | 'error' }

let seq = 0
const LIFETIME = 2400 // ms，与 app.css 中 toast-out 动画衔接

interface ToastState {
  toasts: ToastItem[]
  push: (text: string, kind?: ToastItem['kind']) => void
}

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (text, kind = 'info') => {
    const id = ++seq
    // 最多堆叠 3 条，新的挤掉最旧的
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), LIFETIME)
  },
}))

// 命令式调用：notify('已收藏') / notify('加载失败', 'error')
export const notify = (text: string, kind: ToastItem['kind'] = 'info') =>
  useToasts.getState().push(text, kind)
