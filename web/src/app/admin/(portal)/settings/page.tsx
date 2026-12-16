'use client';

import { useEffect, useState } from 'react';
import { adminAuthAPI, adminPortalAPI } from '@/lib/api';

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<any>(null);
  const [form, setForm] = useState({
    defaultPriceRupees: '',
    advocateFeeRupees: '',
    moderationEnabled: false,
    purchaseAccessDays: '0',
    adminNotificationEmail: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [mfa, setMfa] = useState<any>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '' });

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminPortalAPI.settings();
      setSettings(data);
      setForm({
        defaultPriceRupees: (Number(data.defaultTemplatePrice || 0) / 100).toFixed(2),
        advocateFeeRupees: (Number(data.advocateTemplateFee || 0) / 100).toFixed(2),
        moderationEnabled: Boolean(data.moderationEnabled),
        purchaseAccessDays: String(data.purchaseAccessDays ?? 0),
        adminNotificationEmail: data.adminNotificationEmail || '',
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await adminPortalAPI.updateSettings({
        defaultTemplatePrice: Math.round(Number(form.defaultPriceRupees || 0) * 100),
        advocateTemplateFee: Math.round(Number(form.advocateFeeRupees || 0) * 100),
        moderationEnabled: form.moderationEnabled,
        purchaseAccessDays: Number(form.purchaseAccessDays || 0),
        adminNotificationEmail: form.adminNotificationEmail.trim(),
      });
      setSettings(updated);
      setNotice('Platform pricing updated. The new fee applies to all new downloads immediately.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const startMfa = async () => {
    setError('');
    try {
      const data = await adminAuthAPI.setupMfa();
      setMfa(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not start MFA setup');
    }
  };

  const enableMfa = async () => {
    try {
      await adminAuthAPI.enableMfa(mfaCode);
      setMfa(null);
      setMfaCode('');
      setNotice('Multi-factor authentication enabled.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not enable MFA');
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await adminAuthAPI.changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      localStorage.clear();
      window.location.href = '/admin/login';
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not change the password');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Admin Settings</h1>
          <p>Platform-wide pricing, security and access configuration. All amounts are collected by Advocate Desk.</p>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: '1rem', marginBottom: 4 }}>Platform pricing</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginBottom: 16 }}>
            No prices are hardcoded in the app. These values are applied by the backend when an order is created.
          </p>
          <div className="form-group">
            <label className="form-label">Admin Template Price (₹)</label>
            <input className="form-input" type="number" min="0" step="0.01" value={form.defaultPriceRupees} onChange={(e) => setForm({ ...form, defaultPriceRupees: e.target.value })} />
            <div className="form-hint">Charged for working copies of admin/global templates unless a template has its own price.</div>
          </div>
          <div className="form-group">
            <label className="form-label">Custom Template Service Fee (₹)</label>
            <input className="form-input" type="number" min="0" step="0.01" value={form.advocateFeeRupees} onChange={(e) => setForm({ ...form, advocateFeeRupees: e.target.value })} />
            <div className="form-hint">Charged when using an advocate-uploaded custom template. 100% platform revenue; no payouts are created.</div>
          </div>
          <div className="form-group">
            <label className="form-label">Paid download access period (days)</label>
            <input className="form-input" type="number" min="0" max="3650" value={form.purchaseAccessDays} onChange={(e) => setForm({ ...form, purchaseAccessDays: e.target.value })} />
            <div className="form-hint">0 = lifetime access after a verified payment.</div>
          </div>
          <div className="form-group">
            <label className="form-label">Admin notification email for refund requests</label>
            <input className="form-input" type="email" placeholder="admin@yourfirm.com" value={form.adminNotificationEmail} onChange={(e) => setForm({ ...form, adminNotificationEmail: e.target.value })} />
            <div className="form-hint">Falls back to the ADMIN_EMAILS operational-notification list when empty. ADMIN_EMAILS is never an authorization source.</div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
            <input type="checkbox" checked={form.moderationEnabled} onChange={(e) => setForm({ ...form, moderationEnabled: e.target.checked })} />
            Require admin review before advocate templates are listed
          </label>
          <button className="btn btn-primary" onClick={save} disabled={saving || loading}>
            {saving ? 'Saving…' : 'Save pricing'}
          </button>
        </div>

        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: '1rem', marginBottom: 4 }}>Multi-factor authentication</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginBottom: 16 }}>
            Protect the administrator account with a TOTP authenticator app (Google Authenticator, Microsoft Authenticator, 1Password).
          </p>
          {!mfa ? (
            <button className="btn btn-secondary" onClick={startMfa}>Set up MFA</button>
          ) : (
            <div>
              <p style={{ fontSize: '0.82rem' }}>Secret:</p>
              <code style={{ display: 'block', padding: 10, background: 'var(--bg-secondary)', borderRadius: 6, wordBreak: 'break-all', marginBottom: 10 }}>
                {mfa.secret}
              </code>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 10 }}>{mfa.instructions}</p>
              <div className="form-group">
                <label className="form-label">6-digit code from the authenticator</label>
                <input className="form-input" inputMode="numeric" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} />
              </div>
              <button className="btn btn-primary" onClick={enableMfa} disabled={mfaCode.length !== 6}>Enable MFA</button>
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: '1rem', marginBottom: 4 }}>Change password</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginBottom: 16 }}>
            Minimum 12 characters with upper case, lower case, a number and a symbol. You will be signed out of all sessions.
          </p>
          <form onSubmit={changePassword}>
            <div className="form-group">
              <label className="form-label">Current password</label>
              <input className="form-input" type="password" value={passwordForm.currentPassword} onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label">New password</label>
              <input className="form-input" type="password" value={passwordForm.newPassword} onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })} required />
            </div>
            <button className="btn btn-primary">Update password</button>
          </form>
        </div>

        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: '1rem', marginBottom: 4 }}>Razorpay configuration</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
            Credentials are server-side environment variables only — never exposed to the browser.
          </p>
          <ul style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.8, marginTop: 10 }}>
            <li>RAZORPAY_KEY_ID</li>
            <li>RAZORPAY_KEY_SECRET (server only)</li>
            <li>RAZORPAY_WEBHOOK_SECRET (server only)</li>
            <li>RAZORPAY_MODE = test | live</li>
          </ul>
          <p style={{ fontSize: '0.78rem', marginTop: 10 }}>
            Webhook endpoint: <code>/api/v1/document-payments/webhook</code>
          </p>
        </div>
      </div>
    </div>
  );
}
