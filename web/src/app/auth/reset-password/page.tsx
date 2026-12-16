'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { authAPI } from '@/lib/api';

function ResetPasswordForm() {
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
      await authAPI.resetPassword(token, newPassword);
      setDone(true);
    } catch (err: any) {
      const message = err?.response?.data?.message;
      setError(Array.isArray(message) ? message[0] : message || 'Could not reset the password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card" style={{ width: '100%', maxWidth: 460, padding: 32 }}>
      <h1 style={{ fontSize: '1.3rem', marginBottom: 8 }}>Choose a new password</h1>
      {done ? (
        <>
          <p style={{ color: 'var(--status-success)', marginBottom: 16 }}>
            Your password has been updated. You can now sign in.
          </p>
          <Link href="/auth/login" className="btn btn-primary" style={{ width: '100%' }}>
            Sign in
          </Link>
        </>
      ) : (
        <>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20 }}>
            Minimum 12 characters with upper case, lower case, a number and a symbol. The link can
            be used once and expires after 30 minutes.
          </p>
          {error && <div className="form-error" style={{ marginBottom: 12 }}>{error}</div>}
          <form onSubmit={submit}>
            <div className="form-group">
              <label className="form-label required">Reset token</label>
              <input
                className="form-input"
                value={token}
                onChange={(event) => setToken(event.target.value)}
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
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label required">Confirm new password</label>
              <input
                className="form-input"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Updating…' : 'Set new password'}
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

export default function ResetPasswordPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Suspense fallback={<div className="card" style={{ padding: 32 }}>Loading…</div>}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}