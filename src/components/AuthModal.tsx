import { useEffect, useState } from 'react'
import { Lock, X } from 'lucide-react'
import { getBackendConfig, signInWithAmplify, signUpWithAmplify } from '../lib/amplifyBackend'
import type { AuthUser } from '../types/lab'

interface AuthModalProps {
  onAuthenticated: (user: AuthUser) => void
  onClose: () => void
}

export function AuthModal({ onAuthenticated, onClose }: AuthModalProps) {
  const { configured } = getBackendConfig()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSubmitting(true)
    try {
      const res =
        mode === 'signup'
          ? await signUpWithAmplify({ email: email.trim(), password, name: name.trim() || 'Builder' })
          : await signInWithAmplify({ email: email.trim(), password })

      if (res.error) {
        setErrorMsg(res.error)
      } else if (res.user) {
        onAuthenticated(res.user)
        onClose()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Amplify Gen 3 Authentication" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Lock size={17} color="var(--accent)" />
            <h3 className="modal-title">
              {mode === 'signin' ? 'Sign In to Amplify Gen 3 Cloud Sync' : 'Create Builder Account'}
            </h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {!configured ? (
          <div className="warning-card info" style={{ marginTop: 0 }}>
            <div className="warning-title">Running in Local Sandbox Mode</div>
            <p style={{ margin: '0.35rem 0' }}>
              <code>AMPLIFY_BACKEND_URL</code> is not injected in this standalone dev preview. All labs and
              teardown logs are saved locally in your browser so you can test every feature immediately.
            </p>
            <p style={{ margin: '0.35rem 0 0' }}>
              Once deployed via <code>aws amplifygen3 deploy</code>, Amplify automatically injects the managed
              PostgreSQL 17 backend URL and publishable key to activate per-user Row Level Security sync.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem' }}>
            {mode === 'signup' && (
              <div className="field">
                <label htmlFor="auth-name">Name</label>
                <input
                  id="auth-name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Arda Aras"
                  required
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">Email</label>
              <input
                id="auth-email"
                type="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="builder@university.edu"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            {errorMsg && (
              <div className="warning-card critical" style={{ marginTop: 0 }}>
                {errorMsg}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? 'Authenticating...'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account & Sync Workspace'}
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => {
                setErrorMsg(null)
                setMode(mode === 'signin' ? 'signup' : 'signin')
              }}
            >
              {mode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
