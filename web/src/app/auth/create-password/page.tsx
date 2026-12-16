'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { authAPI } from '@/lib/api';

const POLICY = 'At least 12 characters with upper case, lower case, a number and a symbol.';

function CreatePasswordForm() {
  const params = useSearchParams();
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    setToken(params.get('token') || '');
  }, [params]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await authAPI.createPassword(token, newPassword, confirmPassword);
      setDone(true);
    } catch (err: any) {
      const message = err?.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message[0]
          : message || 'This invitation or reset link is invalid or has expired.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card" style={{ width: '100%', maxWidth: 460, padding: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <img
          src="/brand/advocate-desk-mark.svg"
          alt="Advocate Desk"
          width={44}
          height={44}
          style={{ borderRadius: 10 }}
        />
        <div>
          <h1 style={{ fontSize: '1.15rem', letterSpacing: '0.06em' }}>ADVOCATE DESK</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Create your password</p>
        </div>
      </div>
      {done ? (
        <>
          <p style={{ color: 'var(--status-success)', marginBottom: 16 }}>
            Your password has been created. Sign in with your email address and new password.
          </p>
          <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%' }}>
            Sign in
          </Link>
        </>
      ) : (
        <>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20 }}>
            {POLICY} This invitation link can be used once and expires after 30 minutes.
          </p>
          {error && <div className="form-error" style={{ marginBottom: 12 }}>{error}</div>}
          <form onSubmit={submit}>
            <div className="form-group">
              <label className="form-label required">Invitation or reset token</label>
              <input
                className="form-input"
                value={token}
                onChange={(event) => setToken(event.target.value)}
                autoComplete="off"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label required">New password</label>
              <input
                className="form-input"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
              <div className="form-hint">{POLICY}</div>
            </div>
            <div className="form-group">
              <label className="form-label required">Confirm new password</label>
              <input
                className="form-input"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Creating…' : 'Create password'}
            </button>
          </form>
          <p style={{ marginTop: 16, textAlign: 'center', fontSize: '0.8rem' }}>
            <Link href="/auth/login" style={{ color: 'var(--gold-primary)' }}>
              Back to sign in
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

export default function CreatePasswordPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Suspense fallback={<div className="card" style={{ padding: 32 }}>Loading…</div>}>
        <CreatePasswordForm />
      </Suspense>
    </div>
  );
}
