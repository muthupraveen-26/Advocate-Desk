'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPass, setShowPass] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Login failed');
      }

      localStorage.setItem('ad_access_token', data.accessToken);
      localStorage.setItem('ad_refresh_token', data.refreshToken);
      localStorage.setItem('ad_user', JSON.stringify(data.user));
      if (data.settings?.theme) {
        document.documentElement.setAttribute('data-theme', data.settings.theme);
      }

      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-background">
        <div className="auth-bg-pattern" />
      </div>

      <div className="auth-left">
        <div className="auth-brand">
          <div className="auth-logo">
            <img
              src="/brand/advocate-desk-mark.svg"
              alt="Advocate Desk"
              width={56}
              height={56}
              style={{ width: 56, height: 56, borderRadius: 14, display: 'block' }}
            />
          </div>
          <div className="auth-brand-text">
            <h1>ADVOCATE DESK</h1>
            <p>Your Complete Digital Law Office</p>
          </div>
        </div>

        <div className="auth-tagline">
          <blockquote>
            "Manage your entire legal practice from one elegant, secure and reliable platform."
          </blockquote>
        </div>

        <div className="auth-features">
          {[
            'Court-wise Case Management',
            'Smart Hearing Reminders',
            'Professional Document Editor',
            'Tamil & English Support',
            'Secure Cloud Synchronization',
          ].map((f) => (
            <div key={f} className="auth-feature-item">
              <div className="auth-feature-dot" />
              <span>{f}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="auth-right">
        <div className="auth-card">
          <div className="auth-card-header">
            <h2>Welcome Back</h2>
            <p>Sign in to your Advocate Desk account</p>
          </div>

          {error && (
            <div className="auth-error">
              <ErrorIcon />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label className="form-label required">Email Address</label>
              <div className="input-with-icon">
                <span className="input-icon"><MailIcon /></span>
                <input
                  id="login-email"
                  type="email"
                  className="form-input"
                  placeholder="your@email.com"
                  value={form.email}
                  onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                  required
                  autoComplete="email"
                  autoFocus
                />
              </div>
            </div>

            <div className="form-group">
              <div className="flex justify-between items-center">
                <label className="form-label required">Password</label>
                <Link href="/auth/forgot-password" className="auth-forgot">
                  Forgot password?
                </Link>
              </div>
              <div className="input-with-icon">
                <span className="input-icon"><LockIcon /></span>
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Enter your password"
                  value={form.password}
                  onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                  required
                  autoComplete="current-password"
                  style={{ paddingRight: '44px' }}
                />
                <button
                  type="button"
                  className="input-icon-right"
                  onClick={() => setShowPass(p => !p)}
                  tabIndex={-1}
                >
                  {showPass ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <button
              id="login-submit"
              type="submit"
              className="btn btn-primary w-full"
              style={{ marginTop: '8px', padding: '13px' }}
              disabled={loading}
            >
              {loading ? (
                <><div className="spinner" style={{ width: '16px', height: '16px' }} />Signing in...</>
              ) : (
                'Sign In to Advocate Desk'
              )}
            </button>
          </form>

          <div className="auth-divider">
            <span>New to Advocate Desk?</span>
          </div>

          <Link href="/auth/register" className="btn btn-secondary w-full" style={{ textAlign: 'center', display: 'block' }}>
            Create Advocate Account
          </Link>

          <p className="auth-terms">
            By signing in, you agree to the Advocate Desk terms of service and privacy policy.
          </p>
        </div>
      </div>

      <style jsx>{authStyles}</style>
    </div>
  );
}

// ─── Icons ─────────────────────────────────────────────────
const MailIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="2" y="4" width="20" height="16" rx="2"/>
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
  </svg>
);
const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="11" width="18" height="11" rx="2"/>
    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
  </svg>
);
const EyeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
);
const EyeOffIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
    <line x1="1" y1="1" x2="23" y2="23"/>
  </svg>
);
const ErrorIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="12" cy="12" r="10"/>
    <line x1="12" y1="8" x2="12" y2="12"/>
    <line x1="12" y1="16" x2="12.01" y2="16"/>
  </svg>
);

// ─── Styles ─────────────────────────────────────────────────
const authStyles = `
  .auth-page {
    min-height: 100vh;
    display: flex;
    background: #111111;
    position: relative;
    overflow: hidden;
  }

  .auth-background {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .auth-bg-pattern {
    position: absolute;
    inset: 0;
    background-image:
      radial-gradient(circle at 20% 50%, rgba(197,161,91,0.06) 0%, transparent 50%),
      radial-gradient(circle at 80% 20%, rgba(197,161,91,0.04) 0%, transparent 40%),
      repeating-linear-gradient(
        45deg,
        transparent,
        transparent 40px,
        rgba(197,161,91,0.015) 40px,
        rgba(197,161,91,0.015) 41px
      );
  }

  .auth-left {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 60px;
    gap: 40px;
    position: relative;
    z-index: 1;
  }

  .auth-brand {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .auth-logo {
    width: 56px;
    height: 56px;
    background: linear-gradient(135deg, #C5A15B, #D8BD82);
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 8px 24px rgba(197,161,91,0.3);
    flex-shrink: 0;
  }

  .auth-brand-text h1 {
    font-size: 1.1rem;
    font-weight: 800;
    color: #F7F5EF;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    line-height: 1.1;
  }

  .auth-brand-text p {
    font-size: 0.72rem;
    color: #C5A15B;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    margin-top: 4px;
  }

  .auth-tagline blockquote {
    font-size: 1.1rem;
    color: #B8B4AC;
    line-height: 1.7;
    font-weight: 300;
    font-style: italic;
    border-left: 3px solid #C5A15B;
    padding-left: 20px;
    max-width: 420px;
  }

  .auth-features {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .auth-feature-item {
    display: flex;
    align-items: center;
    gap: 12px;
    color: #B8B4AC;
    font-size: 0.875rem;
  }

  .auth-feature-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #C5A15B;
    flex-shrink: 0;
  }

  .auth-right {
    width: 460px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 40px;
    position: relative;
    z-index: 1;
  }

  .auth-card {
    width: 100%;
    background: #1A1A1A;
    border: 1px solid #2E2E2E;
    border-radius: 20px;
    padding: 36px;
    box-shadow: 0 24px 64px rgba(0,0,0,0.6);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .auth-card-header {
    text-align: center;
    margin-bottom: 8px;
  }

  .auth-card-header h2 {
    font-size: 1.4rem;
    font-weight: 700;
    color: #F7F5EF;
    margin-bottom: 6px;
  }

  .auth-card-header p {
    font-size: 0.875rem;
    color: #6B6660;
  }

  .auth-error {
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(239,83,80,0.1);
    border: 1px solid rgba(239,83,80,0.25);
    border-radius: 8px;
    padding: 10px 14px;
    color: #EF5350;
    font-size: 0.85rem;
  }

  .auth-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .input-with-icon {
    position: relative;
  }

  .input-icon {
    position: absolute;
    left: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: #6B6660;
    pointer-events: none;
    display: flex;
    align-items: center;
  }

  .input-icon-right {
    position: absolute;
    right: 10px;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    color: #6B6660;
    cursor: pointer;
    display: flex;
    align-items: center;
    padding: 4px;
  }

  .input-icon-right:hover { color: #B8B4AC; }

  .input-with-icon .form-input {
    padding-left: 38px;
  }

  .auth-forgot {
    font-size: 0.78rem;
    color: #C5A15B;
    text-decoration: none;
  }

  .auth-forgot:hover { color: #D8BD82; }

  .auth-divider {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 4px 0;
  }

  .auth-divider::before, .auth-divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #2E2E2E;
  }

  .auth-divider span {
    font-size: 0.78rem;
    color: #6B6660;
    white-space: nowrap;
  }

  .auth-terms {
    font-size: 0.72rem;
    color: #4A4844;
    text-align: center;
    line-height: 1.6;
  }

  .auth-terms a { color: #C5A15B; }
  .auth-terms a:hover { color: #D8BD82; }

  @media (max-width: 900px) {
    .auth-left { display: none; }
    .auth-right { width: 100%; padding: 24px 16px; }
    .auth-card { border-radius: 16px; padding: 28px 22px; }
  }
`;
