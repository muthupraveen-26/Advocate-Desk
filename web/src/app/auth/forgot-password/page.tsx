'use client';

import { useState } from 'react';
import Link from 'next/link';
import { authAPI } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const data = await authAPI.forgotPassword(email);
      setNotice(
        data?.message ||
          'If an account exists for that email, a password reset link has been sent.',
      );
    } catch (err: any) {
      const message = err?.response?.data?.message;
      setError(Array.isArray(message) ? message[0] : message || 'Could not request a password reset.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ width: '100%', maxWidth: 440, padding: 32 }}>
        <h1 style={{ fontSize: '1.3rem', marginBottom: 8 }}>Reset your password</h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20 }}>
          Enter the email address for your Advocate Desk account. If it exists, we will email a
          single-use reset link valid for 30 minutes.
        </p>
        {error && <div className="form-error" style={{ marginBottom: 12 }}>{error}</div>}
        {notice && (
          <div className="form-hint" style={{ marginBottom: 12, color: 'var(--status-success)' }}>
            {notice}
          </div>
        )}
        <form onSubmit={submit}>
          <div className="form-group">
            <label className="form-label required">Email address</label>
            <input
              className="form-input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
          <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
        <p style={{ marginTop: 16, textAlign: 'center', fontSize: '0.8rem' }}>
          <Link href="/auth/login" style={{ color: 'var(--gold-primary)' }}>
            Back to sign in
          </Link>
          <span style={{ color: 'var(--text-muted)' }}> · </span>
          <Link href="/auth/create-password" style={{ color: 'var(--gold-primary)' }}>
            Have an invitation link?
          </Link>
        </p>
      </div>
    </div>
  );
}