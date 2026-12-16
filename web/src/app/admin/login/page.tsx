'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminAuthAPI, ADMIN_TOKEN_KEY, ADMIN_REFRESH_KEY, ADMIN_USER_KEY, clearAdminSession } from '@/lib/api';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    // Reset links emailed by the API arrive as /admin/login?token=…
    const queryToken = new URLSearchParams(window.location.search).get('token');
    if (queryToken) {
      setResetToken(queryToken);
      setMode('reset');
      setNotice('Enter a new administrator password to complete the reset.');
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (!token) return;
    adminAuthAPI
      .me()
      .then(() => router.replace('/admin'))
      .catch(() => clearAdminSession());
  }, [router]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await adminAuthAPI.login({ email, password, ...(totp ? { totp } : {}) });
      localStorage.setItem(ADMIN_TOKEN_KEY, data.accessToken);
      localStorage.setItem(ADMIN_REFRESH_KEY, data.refreshToken);
      localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(data.user));
      router.replace('/admin');
    } catch (err: any) {
      const body = err?.response?.data;
      const message = typeof body?.message === 'string' ? body.message : body?.message?.[0];
      if (body?.mfaRequired) {
        setMfaRequired(true);
        setError('');
        setNotice('Enter the 6-digit code from your authenticator app.');
      } else {
        setError(message || 'Administrator sign-in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await adminAuthAPI.forgotPassword(email);
      setNotice(data?.message || 'If the account exists, a reset link has been issued.');
      if (data?.devToken) {
        setResetToken(data.devToken);
        setMode('reset');
        setNotice('Development reset token generated below. Set a new password.');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not start password recovery.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await adminAuthAPI.resetPassword(resetToken, newPassword);
      setMode('login');
      setNewPassword('');
      setNotice('Password updated. Sign in with your new password.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not reset the password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '24px',
        background:
          'radial-gradient(1200px 600px at 10% -10%, rgba(197,161,91,0.18), transparent 60%), var(--bg-primary)',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 440, padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{ margin: '0 auto 14px', width: 52, height: 52 }}
          >
            <img
              src="/brand/advocate-desk-mark.svg"
              alt="Advocate Desk"
              width={52}
              height={52}
              style={{ width: 52, height: 52, borderRadius: 13, display: 'block' }}
            />
          </div>
          <h1 style={{ fontSize: '1.35rem', letterSpacing: '0.06em' }}>ADVOCATE DESK</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: 4 }}>
            Administrator Portal · Restricted Access
          </p>
        </div>

        {error && (
          <div className="form-error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}
        {notice && (
          <div
            className="form-hint"
            style={{ marginBottom: 14, color: 'var(--status-success)' }}
          >
            {notice}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label required">Administrator email</label>
              <input
                className="form-input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label required">Password</label>
              <input
                className="form-input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            {mfaRequired && (
              <div className="form-group">
                <label className="form-label required">Authenticator code</label>
                <input
                  className="form-input"
                  inputMode="numeric"
                  maxLength={6}
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  required
                />
              </div>
            )}
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Verifying…' : 'Sign in securely'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                setMode('forgot');
                setError('');
                setNotice('');
              }}
            >
              Forgot password?
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot}>
            <p className="form-hint" style={{ marginBottom: 12 }}>
              Enter the administrator email. A one-time reset link is issued only if an administrator
              account exists.
            </p>
            <div className="form-group">
              <label className="form-label required">Administrator email</label>
              <input
                className="form-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Issuing…' : 'Request reset'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => setMode('login')}
            >
              Back to sign in
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset}>
            <div className="form-group">
              <label className="form-label required">Reset token</label>
              <input
                className="form-input"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label required">New password</label>
              <input
                className="form-input"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <div className="form-hint">
                Minimum 12 characters with upper case, lower case, a number and a symbol.
              </div>
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Updating…' : 'Set new password'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => setMode('login')}
            >
              Back to sign in
            </button>
          </form>
        )}

        <p style={{ marginTop: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.72rem' }}>
          Advocate accounts cannot access this portal. All sign-in attempts are audited.
        </p>
        <p style={{ marginTop: 8, textAlign: 'center' }}>
          <a href="/auth/login" style={{ color: 'var(--gold-primary)', fontSize: '0.76rem' }}>
            Advocate sign in
          </a>
        </p>
      </div>
    </div>
  );
}
