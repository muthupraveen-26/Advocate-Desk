'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authAPI, usersAPI } from '@/lib/api';
import { useAppStore } from '@/lib/store';

const PRACTICE_AREAS = ['Civil', 'Criminal', 'Family', 'Labour', 'Revenue', 'Motor Accident', 'Consumer', 'Corporate', 'Tax', 'Constitutional', 'Service', 'Other'];

export default function SettingsPage() {
  const router = useRouter();
  const { theme, toggleTheme, language, setLanguage } = useAppStore();
  const [tab, setTab] = useState<'profile' | 'security' | 'preferences'>('profile');
  const [profile, setProfile] = useState<any>({ name: '', phone: '', barCouncilNumber: '', enrollmentNumber: '', officeAddress: '', bio: '', website: '', practiceAreas: [], advocateCode: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [prefs, setPrefs] = useState({
    browserNotifications: true,
    inAppNotifications: true,
    emailNotifications: true,
    pushNotifications: true,
  });
  const [browserPermission, setBrowserPermission] = useState<string>('default');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [verification, setVerification] = useState<any>(null);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [devVerifyUrl, setDevVerifyUrl] = useState('');

  useEffect(() => {
    loadProfile();
    loadVerification();
    if (typeof Notification !== 'undefined') setBrowserPermission(Notification.permission);
  }, []);

  const loadVerification = async () => {
    try {
      setVerification(await authAPI.emailVerificationStatus());
    } catch {
      setVerification(null);
    }
  };

  const requestVerification = async () => {
    setVerificationBusy(true);
    setMsg(null);
    setDevVerifyUrl('');
    try {
      const data = await authAPI.requestEmailVerification();
      if (data?.devToken) {
        setDevVerifyUrl(`/auth/verify-email?token=${encodeURIComponent(data.devToken)}`);
      }
      setMsg({
        type: data?.emailConfigured === false ? 'error' : 'success',
        text:
          data?.message ||
          'If your email needs verification, a verification link has been sent.',
      });
      await loadVerification();
    } catch (err: any) {
      const raw = err?.response?.data?.message;
      setMsg({
        type: 'error',
        text: Array.isArray(raw) ? raw[0] : raw || 'Could not send a verification email.',
      });
    } finally {
      setVerificationBusy(false);
    }
  };

  const loadProfile = async () => {
    try {
      const data = await usersAPI.profile();
      const ap = data.advocateProfile;
      if (ap) setProfile({
        name: ap.name || '', phone: ap.phone || ap.officeMobile || '',
        barCouncilNumber: ap.barCouncilNumber || '', enrollmentNumber: ap.enrollmentNumber || '',
        officeAddress: ap.officeAddress || '', bio: ap.bio || '', website: ap.officeWebsite || '',
        practiceAreas: ap.practiceAreas || [], advocateCode: ap.advocateCode || '',
      });
      if (data.settings) {
        setPrefs({
          browserNotifications: data.settings.browserNotifications !== false,
          inAppNotifications: data.settings.inAppNotifications !== false,
          emailNotifications: data.settings.emailNotifications !== false,
          pushNotifications: data.settings.pushNotifications !== false,
        });
        // Keep the dashboard bell's local preference in step with the server.
        localStorage.setItem(
          'ad_browser_notifications',
          data.settings.browserNotifications !== false ? 'on' : 'off',
        );
      }
    } catch {}
  };

  const savePreference = async (key: keyof typeof prefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    if (key === 'browserNotifications') {
      localStorage.setItem('ad_browser_notifications', value ? 'on' : 'off');
    }
    try {
      await usersAPI.updateSettings({ [key]: value });
      setMsg({ type: 'success', text: 'Notification preference saved' });
    } catch {
      setPrefs(prefs);
      if (key === 'browserNotifications') {
        localStorage.setItem('ad_browser_notifications', prefs.browserNotifications ? 'on' : 'off');
      }
      setMsg({ type: 'error', text: 'Could not save the preference' });
    }
  };

  const requestBrowserPermission = async () => {
    if (typeof Notification === 'undefined') {
      setMsg({ type: 'error', text: 'This browser does not support notifications' });
      return;
    }
    const result = await Notification.requestPermission();
    setBrowserPermission(result);
    if (result === 'granted') {
      setMsg({ type: 'success', text: 'Browser notifications enabled. In-app notifications continue to work too.' });
      await savePreference('browserNotifications', true);
    } else if (result === 'denied') {
      setMsg({ type: 'error', text: 'Browser notifications are blocked. In-app notifications will still appear.' });
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await usersAPI.updateProfile(profile);
      setMsg({ type: 'success', text: 'Profile updated successfully' });
      const u = JSON.parse(localStorage.getItem('ad_user') || '{}');
      u.advocateProfile = { ...u.advocateProfile, ...profile };
      localStorage.setItem('ad_user', JSON.stringify(u));
    } catch {
      setMsg({ type: 'error', text: 'Failed to update profile' });
    }
    setSaving(false);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwords.newPassword !== passwords.confirmPassword) {
      setMsg({ type: 'error', text: 'Passwords do not match' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const data = await usersAPI.changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
        confirmPassword: passwords.confirmPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setMsg({
        type: 'success',
        text:
          data?.message ||
          'Password changed successfully. Please sign in again with your new password.',
      });
      // Other sessions are revoked by the server; this client must sign in again too.
      localStorage.removeItem('ad_access_token');
      localStorage.removeItem('ad_refresh_token');
      localStorage.removeItem('ad_user');
      window.setTimeout(() => router.replace('/auth/login'), 1800);
    } catch (err: any) {
      const raw = err?.response?.data?.message;
      setMsg({
        type: 'error',
        text: Array.isArray(raw) ? raw[0] : raw || 'Current password is incorrect',
      });
    }
    setSaving(false);
  };

  const toggleArea = (area: string) =>
    setProfile((p: any) => ({
      ...p,
      practiceAreas: p.practiceAreas.includes(area)
        ? p.practiceAreas.filter((a: string) => a !== area)
        : [...p.practiceAreas, area]
    }));

  const setp = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setProfile((p: any) => ({ ...p, [k]: e.target.value }));
  const setpw = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setPasswords(p => ({ ...p, [k]: e.target.value }));

  return (
    <div style={{ maxWidth: '760px' }}>
      <div className="page-header">
        <div><h1 className="page-title">Settings</h1><p className="page-subtitle">Manage your profile, security, and preferences</p></div>
      </div>

      <div className="tabs" style={{ marginBottom: '24px' }}>
        {(['profile', 'preferences', 'security'] as const).map(t => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => { setTab(t); setMsg(null); }}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: 'var(--border-radius)', marginBottom: '20px', fontSize: '0.875rem',
          background: msg.type === 'success' ? 'rgba(76,175,80,0.1)' : 'rgba(239,83,80,0.1)',
          border: `1px solid ${msg.type === 'success' ? 'rgba(76,175,80,0.25)' : 'rgba(239,83,80,0.25)'}`,
          color: msg.type === 'success' ? 'var(--status-success)' : 'var(--status-danger)'
        }}>{msg.text}</div>
      )}

      {/* Profile Tab */}
      {tab === 'profile' && (
        <form onSubmit={handleProfileSave}>
          <div className="card mb-4">
            <div className="section-header"><h2>Personal Information</h2><div className="section-header-line" /></div>
            <div style={{ display: 'grid', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label">Permanent Advocate ID</label>
                <input className="form-input" value={profile.advocateCode || 'Assigned automatically'} readOnly disabled />
                <div className="form-hint">This permanent ID never changes. Bar Council / Enrollment numbers are optional and separate.</div>
              </div>
              <div className="form-group"><label className="form-label required">Full Name</label><input className="form-input" value={profile.name} onChange={setp('name')} required placeholder="Adv. Your Name" /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Mobile</label><input className="form-input" value={profile.phone} onChange={setp('phone')} /></div>
                <div className="form-group"><label className="form-label">Website</label><input className="form-input" value={profile.website} onChange={setp('website')} placeholder="https://..." /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Bar Council Number</label><input className="form-input" value={profile.barCouncilNumber} onChange={setp('barCouncilNumber')} /></div>
                <div className="form-group"><label className="form-label">Enrollment Number</label><input className="form-input" value={profile.enrollmentNumber} onChange={setp('enrollmentNumber')} /></div>
              </div>
              <div className="form-group"><label className="form-label">Office Address</label><textarea className="form-textarea" rows={2} value={profile.officeAddress} onChange={setp('officeAddress')} /></div>
              <div className="form-group"><label className="form-label">Bio / About</label><textarea className="form-textarea" rows={3} value={profile.bio} onChange={setp('bio')} placeholder="Brief professional bio" /></div>
            </div>
          </div>

          <div className="card mb-4">
            <div className="section-header"><h2>Practice Areas</h2><div className="section-header-line" /></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {PRACTICE_AREAS.map(area => (
                <button key={area} type="button" onClick={() => toggleArea(area)}
                  style={{
                    padding: '6px 14px', borderRadius: '20px', border: `1px solid ${profile.practiceAreas.includes(area) ? 'var(--gold-primary)' : 'var(--border-primary)'}`,
                    background: profile.practiceAreas.includes(area) ? 'rgba(197,161,91,0.12)' : 'var(--bg-input)',
                    color: profile.practiceAreas.includes(area) ? 'var(--gold-primary)' : 'var(--text-secondary)',
                    fontSize: '0.82rem', cursor: 'pointer', transition: 'var(--transition)', fontFamily: 'inherit'
                  }}>
                  {area}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Preferences Tab */}
      {tab === 'preferences' && (
        <div className="card">
          <div className="section-header"><h2>App Preferences</h2><div className="section-header-line" /></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)' }}>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>App Theme</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Currently: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</div>
              </div>
              <button className="btn btn-secondary" onClick={toggleTheme}>
                {theme === 'dark' ? '☀ Light Mode' : '🌙 Dark Mode'}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)' }}>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Interface Language</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Currently: {language === 'en' ? 'English' : 'தமிழ் (Tamil)'}</div>
              </div>
              <button className="btn btn-secondary" onClick={() => setLanguage(language === 'en' ? 'ta' : 'en')}>
                {language === 'en' ? 'Switch to தமிழ்' : 'Switch to English'}
              </button>
            </div>

            <div style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>In-app notifications</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    Task reminders, due/overdue tasks and hearing alerts appear in the notification bell.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.inAppNotifications}
                  onChange={e => savePreference('inAppNotifications', e.target.checked)}
                  style={{ width: 20, height: 20, accentColor: 'var(--gold-primary)' }}
                />
              </div>
            </div>

            <div style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Browser notifications</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {browserPermission === 'granted'
                      ? 'Permission granted. Reminders can appear on your desktop with neutral text.'
                      : browserPermission === 'denied'
                        ? 'Blocked by this browser. In-app notifications still work; re-enable permission in browser settings.'
                        : 'Permission not requested yet. You may enable reminders now.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
                  {browserPermission === 'granted' ? (
                    <input
                      type="checkbox"
                      checked={prefs.browserNotifications}
                      onChange={e => savePreference('browserNotifications', e.target.checked)}
                      style={{ width: 20, height: 20, accentColor: 'var(--gold-primary)' }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={requestBrowserPermission}
                      disabled={browserPermission === 'denied' || typeof Notification === 'undefined'}
                    >
                      {browserPermission === 'denied' ? 'Blocked' : 'Enable'}
                    </button>
                  )}
                </div>
              </div>
              <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                Desktop alerts never include client names or case details.
              </p>
            </div>

            <div style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)' }}>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Timezone</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Asia/Kolkata (IST, UTC+05:30) — all dates, reminders and calendar events are shown in Indian Standard Time.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Security Tab */}
      {tab === 'security' && (
        <div>
          <div className="card mb-4">
            <div className="section-header"><h2>Email Verification</h2><div className="section-header-line" /></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                  {verification?.isEmailVerified ? 'Verified' : 'Not verified'}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {verification?.email || 'Loading account email…'}
                  {verification?.isEmailVerified && verification?.emailVerifiedAt
                    ? ` — verified ${new Date(verification.emailVerifiedAt).toLocaleDateString('en-IN')}`
                    : ''}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 6, maxWidth: 460 }}>
                  {verification?.message || 'Check whether this email address has been verified.'}
                  {verification && verification.emailConfigured === false
                    ? ' SMTP is not configured on this server, so no verification email can be delivered.'
                    : ''}
                </div>
              </div>
              {!verification?.isEmailVerified && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={requestVerification}
                  disabled={verificationBusy}
                >
                  {verificationBusy ? 'Sending…' : 'Send verification email'}
                </button>
              )}
            </div>
            {devVerifyUrl && (
              <p style={{ fontSize: '0.78rem', marginTop: 12 }}>
                Development only (SMTP not configured):{' '}
                <Link href={devVerifyUrl} style={{ color: 'var(--gold-primary)' }}>
                  open the verification link
                </Link>
              </p>
            )}
          </div>

          <form onSubmit={handlePasswordChange}>
            <div className="card">
              <div className="section-header"><h2>Change Password</h2><div className="section-header-line" /></div>
              <div style={{ display: 'grid', gap: '14px' }}>
                <div className="form-group"><label className="form-label required">Current Password</label><input type="password" className="form-input" autoComplete="current-password" value={passwords.currentPassword} onChange={setpw('currentPassword')} required /></div>
                <div className="form-group">
                  <label className="form-label required">New Password</label>
                  <input type="password" className="form-input" autoComplete="new-password" value={passwords.newPassword} onChange={setpw('newPassword')} required minLength={12} placeholder="Minimum 12 characters" />
                  <div className="form-hint">At least 12 characters with upper case, lower case, a number and a symbol. It must differ from your current password.</div>
                </div>
                <div className="form-group"><label className="form-label required">Confirm New Password</label><input type="password" className="form-input" autoComplete="new-password" value={passwords.confirmPassword} onChange={setpw('confirmPassword')} required minLength={12} /></div>
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 12 }}>
                Changing your password signs out every other active session. You will be asked to sign in again.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Changing...' : 'Change Password'}</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
