'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', confirmPassword: '', language: 'en'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPass, setShowPass] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          password: form.password,
          language: form.language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Registration failed');

      localStorage.setItem('ad_access_token', data.accessToken);
      localStorage.setItem('ad_refresh_token', data.refreshToken);
      localStorage.setItem('ad_user', JSON.stringify(data.user));

      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm(p => ({ ...p, [key]: e.target.value }));

  return (
    <div className="auth-page">
      <div className="auth-background"><div className="auth-bg-pattern" /></div>

      <div className="auth-left">
        <div className="auth-brand">
          <div className="auth-logo">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="1.5">
              <path d="M12 2L2 7l10 5 10-5-10-5z"/>
              <path d="M2 17l10 5 10-5"/>
              <path d="M2 12l10 5 10-5"/>
            </svg>
          </div>
          <div className="auth-brand-text">
            <h1>ADVOCATE DESK</h1>
            <p>Your Complete Digital Law Office</p>
          </div>
        </div>
        <div className="auth-tagline">
          <blockquote>
            "Join thousands of advocates who have transformed their legal practice with Advocate Desk."
          </blockquote>
        </div>
        <div className="auth-features">
          {[
            'Free to start — no credit card required',
            'Secure & private — your data stays yours',
            'Works on Web, Android & iOS',
            'Full Tamil & English bilingual support',
            'Professional document editor included',
          ].map(f => (
            <div key={f} className="auth-feature-item">
              <div className="auth-feature-dot" />
              <span>{f}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="auth-right" style={{ alignItems: 'flex-start', overflowY: 'auto', paddingTop: '40px', paddingBottom: '40px' }}>
        <div className="auth-card">
          <div className="auth-card-header">
            <h2>Create Your Account</h2>
            <p>Set up your Advocate Desk workspace</p>
          </div>

          {error && (
            <div className="auth-error">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label className="form-label required">Full Name</label>
              <input id="reg-name" type="text" className="form-input" placeholder="Adv. Your Name"
                value={form.name} onChange={set('name')} required />
            </div>

            <div className="form-group">
              <label className="form-label required">Email Address</label>
              <input id="reg-email" type="email" className="form-input" placeholder="your@email.com"
                value={form.email} onChange={set('email')} required autoComplete="email" />
            </div>

            <div className="form-group">
              <label className="form-label required">Mobile Number</label>
              <input id="reg-phone" type="tel" className="form-input" placeholder="+91 98765 43210"
                value={form.phone} onChange={set('phone')} required />
            </div>

            <div className="form-group">
              <label className="form-label">Preferred Language</label>
              <select id="reg-language" className="form-select" value={form.language} onChange={set('language')}>
                <option value="en">English</option>
                <option value="ta">தமிழ் (Tamil)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label required">Password</label>
              <div className="input-with-icon">
                <input id="reg-password" type={showPass ? 'text' : 'password'} className="form-input"
                  placeholder="Minimum 8 characters"
                  value={form.password} onChange={set('password')} required
                  style={{ paddingRight: '44px' }} />
                <button type="button" className="input-icon-right" onClick={() => setShowPass(p => !p)} tabIndex={-1}>
                  {showPass
                    ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label required">Confirm Password</label>
              <input id="reg-confirm-password" type="password" className="form-input"
                placeholder="Re-enter your password"
                value={form.confirmPassword} onChange={set('confirmPassword')} required />
            </div>

            <button id="reg-submit" type="submit" className="btn btn-primary w-full"
              style={{ marginTop: '8px', padding: '13px' }} disabled={loading}>
              {loading
                ? <><div className="spinner" style={{ width: '16px', height: '16px' }} />Creating Account...</>
                : 'Create My Advocate Account'
              }
            </button>
          </form>

          <div className="auth-divider">
            <span>Already have an account?</span>
          </div>

          <Link href="/auth/login" className="btn btn-secondary w-full" style={{ textAlign: 'center', display: 'block' }}>
            Sign In
          </Link>

          <p className="auth-terms">
            By creating an account, you agree to our{' '}
            <a href="#">Terms of Service</a> and <a href="#">Privacy Policy</a>.
            Your data is encrypted and private.
          </p>
        </div>
      </div>

      <style jsx>{`
        .auth-page { min-height: 100vh; display: flex; background: #111111; position: relative; overflow: hidden; }
        .auth-background { position: absolute; inset: 0; pointer-events: none; }
        .auth-bg-pattern {
          position: absolute; inset: 0;
          background-image: radial-gradient(circle at 20% 50%, rgba(197,161,91,0.06) 0%, transparent 50%),
            radial-gradient(circle at 80% 20%, rgba(197,161,91,0.04) 0%, transparent 40%),
            repeating-linear-gradient(45deg, transparent, transparent 40px, rgba(197,161,91,0.015) 40px, rgba(197,161,91,0.015) 41px);
        }
        .auth-left { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 60px; gap: 40px; position: relative; z-index: 1; }
        .auth-brand { display: flex; align-items: center; gap: 16px; }
        .auth-logo { width: 56px; height: 56px; background: linear-gradient(135deg, #C5A15B, #D8BD82); border-radius: 14px; display: flex; align-items: center; justify-content: center; box-shadow: 0 8px 24px rgba(197,161,91,0.3); flex-shrink: 0; }
        .auth-brand-text h1 { font-size: 1.1rem; font-weight: 800; color: #F7F5EF; letter-spacing: 0.15em; text-transform: uppercase; line-height: 1.1; }
        .auth-brand-text p { font-size: 0.72rem; color: #C5A15B; text-transform: uppercase; letter-spacing: 0.12em; margin-top: 4px; }
        .auth-tagline blockquote { font-size: 1.05rem; color: #B8B4AC; line-height: 1.7; font-weight: 300; font-style: italic; border-left: 3px solid #C5A15B; padding-left: 20px; max-width: 420px; }
        .auth-features { display: flex; flex-direction: column; gap: 10px; }
        .auth-feature-item { display: flex; align-items: center; gap: 12px; color: #B8B4AC; font-size: 0.875rem; }
        .auth-feature-dot { width: 6px; height: 6px; border-radius: 50%; background: #C5A15B; flex-shrink: 0; }
        .auth-right { width: 480px; display: flex; align-items: flex-start; justify-content: center; padding: 40px; position: relative; z-index: 1; }
        .auth-card { width: 100%; background: #1A1A1A; border: 1px solid #2E2E2E; border-radius: 20px; padding: 32px; box-shadow: 0 24px 64px rgba(0,0,0,0.6); display: flex; flex-direction: column; gap: 14px; }
        .auth-card-header { text-align: center; margin-bottom: 4px; }
        .auth-card-header h2 { font-size: 1.3rem; font-weight: 700; color: #F7F5EF; margin-bottom: 6px; }
        .auth-card-header p { font-size: 0.875rem; color: #6B6660; }
        .auth-error { display: flex; align-items: center; gap: 8px; background: rgba(239,83,80,0.1); border: 1px solid rgba(239,83,80,0.25); border-radius: 8px; padding: 10px 14px; color: #EF5350; font-size: 0.85rem; }
        .auth-form { display: flex; flex-direction: column; gap: 12px; }
        .input-with-icon { position: relative; }
        .input-icon-right { position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: none; border: none; color: #6B6660; cursor: pointer; display: flex; align-items: center; padding: 4px; }
        .input-icon-right:hover { color: #B8B4AC; }
        .auth-divider { display: flex; align-items: center; gap: 12px; margin: 2px 0; }
        .auth-divider::before, .auth-divider::after { content: ''; flex: 1; height: 1px; background: #2E2E2E; }
        .auth-divider span { font-size: 0.78rem; color: #6B6660; white-space: nowrap; }
        .auth-terms { font-size: 0.72rem; color: #4A4844; text-align: center; line-height: 1.6; }
        .auth-terms a { color: #C5A15B; }
        @media (max-width: 900px) { .auth-left { display: none; } .auth-right { width: 100%; padding: 20px 16px; } }
      `}</style>
    </div>
  );
}
