'use client'

import { useActionState, useState } from 'react'
import { requestPasswordLink, signIn, type LoginState, type ResetState } from './actions'

const initialState: LoginState = { error: null }
const initialReset: ResetState = { error: null, sent: false }

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(signIn, initialState)
  const [resetState, resetAction, resetPending] = useActionState(requestPasswordLink, initialReset)
  const [mode, setMode] = useState<'login' | 'reset'>('login')

  return (
    <main className="admin-auth">
      {mode === 'login' ? (
        <form className="admin-auth-card" action={formAction}>
          <h1>Kennko Admin</h1>
          <p className="admin-auth-sub">Sign in to manage orders and the menu.</p>

          <label className="admin-field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="username" required />
          </label>

          <label className="admin-field">
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>

          {state.error ? (
            <p className="admin-error" role="alert">
              {state.error}
            </p>
          ) : null}

          <button className="btn btn-primary" type="submit" disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setMode('reset')}
          >
            Set or reset password
          </button>
        </form>
      ) : (
        <form className="admin-auth-card" action={resetAction}>
          <h1>Set admin password</h1>
          <p className="admin-auth-sub">
            Signed up with Google or forgot your password? Enter your email and we&apos;ll send a link to set one.
          </p>

          <label className="admin-field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="username" required />
          </label>

          {resetState.error ? (
            <p className="admin-error" role="alert">
              {resetState.error}
            </p>
          ) : null}

          {resetState.sent ? (
            <p role="status" style={{ color: '#0f766e', fontWeight: 700, margin: 0 }}>
              If that email has an account, a set-password link has been sent. Check your inbox and open it to set your password.
            </p>
          ) : null}

          <button className="btn btn-primary" type="submit" disabled={resetPending}>
            {resetPending ? 'Sending…' : 'Send set-password link'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setMode('login')}
          >
            Back to sign in
          </button>
        </form>
      )}
    </main>
  )
}
