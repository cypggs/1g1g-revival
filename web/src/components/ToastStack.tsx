// 全局通知浮层：顶部居中，自动浮现/隐去
import { useToasts } from '../stores/toastStore'

export function ToastStack() {
  const toasts = useToasts((s) => s.toasts)
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`app-toast${t.kind === 'error' ? ' error' : ''}`}>{t.text}</div>
      ))}
    </div>
  )
}
