'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  adminAuthAPI,
  ADMIN_TOKEN_KEY,
  ADMIN_USER_KEY,
  clearAdminSession,
} from '@/lib/api';

type NavItem = {
  href: string;
  label: string;
  section: string;
  permission: string;
};

const NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', section: 'Overview', permission: 'dashboard.view' },
  { href: '/admin/templates', label: 'Template Management', section: 'Templates', permission: 'templates.view' },
  { href: '/admin/advocate-templates', label: 'Advocate Uploaded Templates', section: 'Templates', permission: 'templates.view' },
  { href: '/admin/documents', label: 'Document Administration', section: 'Documents', permission: 'documents.view' },
  { href: '/admin/payments', label: 'Payment Management', section: 'Finance', permission: 'payments.view' },
  { href: '/admin/refunds', label: 'Refund Management', section: 'Finance', permission: 'refunds.view' },
  { href: '/admin/revenue', label: 'Revenue & Reports', section: 'Finance', permission: 'revenue.view' },
  { href: '/admin/advocates', label: 'Advocate Management', section: 'People', permission: 'advocates.view' },
  { href: '/admin/admins', label: 'Administrator Accounts', section: 'People', permission: 'admins.manage' },
  { href: '/admin/settings', label: 'Admin Settings', section: 'Administration', permission: 'settings.view' },
  { href: '/admin/system', label: 'System Health', section: 'Administration', permission: 'system.view' },
  { href: '/admin/security', label: 'Security & Audit Logs', section: 'Administration', permission: 'security.view' },
];

export default function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authError, setAuthError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (!token) {
      // A signed-in advocate who opens an Admin URL must see a clean denial,
      // not be pushed into an administrator page or silently signed in.
      if (localStorage.getItem('ad_access_token')) {
        setAccessDenied(true);
        setChecking(false);
        return;
      }
      router.replace('/admin/login');
      return;
    }
    adminAuthAPI
      .me()
      .then((me) => {
        if (cancelled) return;
        setUser(me);
        localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(me));
        setChecking(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.response?.status === 403) {
          // Authenticated but not an administrator (or permissions revoked).
          // Show a clean denial instead of redirecting into the portal.
          setAccessDenied(true);
          setChecking(false);
          return;
        }
        setAuthError('Administrator session expired. Please sign in again.');
        clearAdminSession();
        router.replace('/admin/login');
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const logout = async () => {
    try {
      await adminAuthAPI.logout();
    } catch {
      // Session may already be invalid.
    }
    clearAdminSession();
    router.replace('/admin/login');
  };

  const isActive = (href: string) =>
    href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);

  if (checking) {
    return (
      <div className="loading-page">
        <div className="spinner" />
        <p style={{ color: 'var(--text-muted)' }}>Verifying administrator session…</p>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="loading-page" style={{ flexDirection: 'column', textAlign: 'center', padding: 24 }}>
        <h1 style={{ marginBottom: 8 }}>Access denied</h1>
        <p style={{ maxWidth: 460, color: 'var(--text-muted)', marginBottom: 20 }}>
          This account does not have administrator access. If you are an advocate,
          return to the advocate portal. If your administrator permissions were
          changed, contact a super administrator.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link href="/dashboard" className="btn btn-secondary">Go to advocate portal</Link>
          <button className="btn btn-primary" onClick={logout}>Sign in as administrator</button>
        </div>
      </div>
    );
  }

  const granted: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
  const visibleNav = user?.isSuperAdmin
    ? NAV
    : NAV.filter((item) => granted.includes(item.permission));

  // Direct URL navigation must not render a module the account cannot use.
  // This is a UX guard only — every API still enforces the permission
  // server-side in AdminGuard.
  const activeNavItem = NAV.find((item) =>
    item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href),
  );
  const routeDenied = Boolean(
    activeNavItem && !user?.isSuperAdmin && !granted.includes(activeNavItem.permission),
  );

  if (routeDenied) {
    return (
      <div className="loading-page" style={{ flexDirection: 'column', textAlign: 'center', padding: 24 }}>
        <h1 style={{ marginBottom: 8 }}>Access denied</h1>
        <p style={{ maxWidth: 460, color: 'var(--text-muted)', marginBottom: 20 }}>
          Your administrator account does not have permission to open this module.
          If you believe this is a mistake, ask a super administrator to review
          your permissions.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link href="/admin" className="btn btn-secondary">Back to dashboard</Link>
          <button className="btn btn-primary" onClick={logout}>Sign out</button>
        </div>
      </div>
    );
  }

  if (!visibleNav.length) {
    return (
      <div className="loading-page" style={{ flexDirection: 'column', textAlign: 'center', padding: 24 }}>
        <h1 style={{ marginBottom: 8 }}>No administrator permissions</h1>
        <p style={{ maxWidth: 460, color: 'var(--text-muted)', marginBottom: 20 }}>
          Your administrator account is active but no administrative functions have
          been granted. Ask a super administrator to assign permissions.
        </p>
        <button className="btn btn-secondary" onClick={logout}>Sign out</button>
      </div>
    );
  }

  const sections = Array.from(new Set(visibleNav.map((item) => item.section)));

  return (
    <div className="app-layout">
      {mobileOpen && <div className="sidebar-overlay visible" onClick={() => setMobileOpen(false)} />}
      <aside className={`app-sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-logo">
          <div className="sidebar-logo-mark">
            <img
              src="/brand/advocate-desk-mark.svg"
              alt=""
              width={36}
              height={36}
              style={{ borderRadius: 8, flexShrink: 0 }}
            />
            <div className="sidebar-logo-text">
              <h1>ADVOCATE DESK</h1>
              <p>Administrator Portal</p>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {sections.map((section) => (
            <div className="sidebar-section" key={section}>
              <div className="sidebar-section-label">{section}</div>
              {visibleNav.filter((item) => item.section === section).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`sidebar-item ${isActive(item.href) ? 'active' : ''}`}
                  onClick={() => setMobileOpen(false)}
                >
                  <span className="sidebar-item-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="3" width="7" height="7" rx="1.5" />
                      <rect x="14" y="3" width="7" height="7" rx="1.5" />
                      <rect x="3" y="14" width="7" height="7" rx="1.5" />
                      <rect x="14" y="14" width="7" height="7" rx="1.5" />
                    </svg>
                  </span>
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" onClick={logout} title="Sign out">
            <div className="sidebar-avatar">
              {(user?.email || 'AD').slice(0, 2).toUpperCase()}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{user?.email}</div>
              <div className="sidebar-user-role">
                {user?.isSuperAdmin ? 'Super Administrator' : 'Administrator'}
              </div>
            </div>
            <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </span>
          </div>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-topbar">
          <button
            className="topbar-icon-btn"
            onClick={() => setMobileOpen((open) => !open)}
            style={{ display: 'none' }}
            id="admin-mobile-menu-btn"
            aria-label="Open administration menu"
          >
            Menu
          </button>
          <div style={{ flex: 1 }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {visibleNav.find((item) => isActive(item.href))?.label || 'Administration'}
            </span>
          </div>
          <div className="topbar-actions">
            <span className="badge badge-gold">Secure admin session</span>
            <Link href="/dashboard" className="btn btn-ghost btn-sm">
              Advocate app
            </Link>
            <button className="btn btn-secondary btn-sm" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>
        <div className="app-content">
          {authError && <div className="form-error">{authError}</div>}
          {children}
        </div>
      </main>

      <style jsx>{`
        @media (max-width: 1024px) {
          #admin-mobile-menu-btn { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
