'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAppStore } from '@/lib/store';
import { useTranslation } from '@/lib/translations';
import { notificationsAPI, usersAPI } from '@/lib/api';

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { theme, language, toggleTheme, sidebarOpen, toggleSidebar, setSidebarOpen } = useAppStore();
  const { t } = useTranslation(language as 'en' | 'ta');
  const [user, setUser] = useState<any>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [browserPermission, setBrowserPermission] = useState<string>('default');
  const notifRef = useRef<HTMLDivElement | null>(null);
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const token = localStorage.getItem('ad_access_token');
    if (!token) { router.replace('/auth/login'); return; }
    const u = localStorage.getItem('ad_user');
    if (u) setUser(JSON.parse(u));
    document.documentElement.setAttribute('data-theme', theme);
    if (typeof Notification !== 'undefined') setBrowserPermission(Notification.permission);
    // Apply the account-level preference. This keeps a disabled setting in sync
    // across devices/browsers and never silently re-enables browser alerts.
    (async () => {
      try {
        const profile = await usersAPI.profile();
        const enabled = profile?.settings?.browserNotifications !== false;
        localStorage.setItem('ad_browser_notifications', enabled ? 'on' : 'off');
      } catch {}
    })();
    try {
      const seen = JSON.parse(localStorage.getItem('ad_seen_notifications') || '[]');
      seenRef.current = new Set(Array.isArray(seen) ? seen : []);
    } catch {
      seenRef.current = new Set();
    }
  }, [router, theme]);

  useEffect(() => {
    if (!localStorage.getItem('ad_access_token')) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await notificationsAPI.list();
        if (cancelled) return;
        const items = Array.isArray(data?.data) ? data.data : [];
        setNotifications(items);
        setUnread(Number(data?.meta?.unread ?? items.filter((n: any) => !n.isRead).length));

        const seen = seenRef.current;
        const unseen = items.filter((n: any) => !n.isRead && !seen.has(n.id));
        if (unseen.length > 0) {
          for (const item of unseen) seen.add(item.id);
          localStorage.setItem(
            'ad_seen_notifications',
            JSON.stringify(Array.from(seen).slice(-500)),
          );
          const enabled =
            localStorage.getItem('ad_browser_notifications') !== 'off' &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted';
          if (enabled) {
            // Neutral copy only: no client, case or legal details on a locked screen.
            const n = new Notification('Advocate Desk', {
              body: 'You have a new reminder. Open the app to view details.',
              tag: unseen[0].id,
            });
            n.onclick = () => {
              window.focus();
              const target = unseen[0]?.data?.taskId
                ? `/dashboard/tasks/${unseen[0].data.taskId}/edit`
                : unseen[0]?.data?.caseId
                  ? `/dashboard/cases/${unseen[0].data.caseId}`
                  : '/dashboard';
              router.push(target);
              n.close();
            };
          }
        }
      } catch {}
    };
    load();
    const timer = setInterval(load, 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [router]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const navItems = [
    { href: '/dashboard', icon: <DashIcon />, label: t.nav.dashboard },
    { href: '/dashboard/clients', icon: <ClientsIcon />, label: t.nav.clients },
    { href: '/dashboard/cases', icon: <CasesIcon />, label: t.nav.cases },
    { href: '/dashboard/templates', icon: <TemplatesIcon />, label: 'Templates' },
    { href: '/dashboard/templates/mine', icon: <MineIcon />, label: 'My Templates' },
    { href: '/dashboard/purchases', icon: <ReceiptIcon />, label: 'My Purchases' },
    { href: '/dashboard/library', icon: <LibraryIcon />, label: t.nav.library },
  ];

  const scheduleItems = [
    { href: '/dashboard/tasks', icon: <TasksIcon />, label: 'Tasks' },
    { href: '/dashboard/calendar', icon: <CalIcon />, label: 'Calendar' },
  ];

  const secondaryItems = [
    { href: '/dashboard/profile', icon: <PersonIcon />, label: 'Profile' },
    { href: '/dashboard/settings', icon: <SettingsIcon />, label: t.nav.settings },
  ];

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === href;
    if (href === '/dashboard/templates') {
      return pathname.startsWith('/dashboard/templates') && !pathname.startsWith('/dashboard/templates/mine');
    }
    return pathname.startsWith(href);
  };

  const handleLogout = () => {
    localStorage.clear();
    router.replace('/auth/login');
  };

  const getInitials = (name: string) =>
    name?.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2) || 'AD';

  return (
    <div className="app-layout">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="sidebar-overlay visible" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`app-sidebar ${mobileOpen ? 'open' : ''}`}>
        {/* Logo */}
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
              <p>Digital Law Office</p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          <div className="sidebar-section">
            <div className="sidebar-section-label">Main</div>
            {navItems.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-item ${isActive(item.href) ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                <span className="sidebar-item-icon">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </div>

          <div className="sidebar-section" style={{ marginTop: '8px' }}>
            <div className="sidebar-section-label">Tasks &amp; Calendar</div>
            {scheduleItems.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-item ${isActive(item.href) ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                <span className="sidebar-item-icon">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </div>

          <div className="sidebar-section" style={{ marginTop: '8px' }}>
            <div className="sidebar-section-label">Account</div>
            {secondaryItems.map(item => (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-item ${isActive(item.href) ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
              >
                <span className="sidebar-item-icon">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          </div>
        </nav>

        {/* User footer */}
        <div className="sidebar-footer">
          <div className="sidebar-user" onClick={handleLogout} title="Click to logout">
            <div className="sidebar-avatar">
              {getInitials(user?.advocateProfile?.name || user?.email || 'AD')}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">
                {user?.advocateProfile?.name || user?.email || 'Advocate'}
              </div>
              <div className="sidebar-user-role">
                {user?.role === 'ADVOCATE' ? 'Advocate' : user?.role === 'STAFF' ? 'Staff' : 'Admin'}
              </div>
            </div>
            <span style={{ color: 'var(--text-muted)', marginLeft: 'auto' }}>
              <LogoutIcon />
            </span>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="app-main">
        {/* Top bar */}
        <header className="app-topbar">
          {/* Mobile menu button */}
          <button
            className="topbar-icon-btn"
            onClick={() => setMobileOpen(p => !p)}
            style={{ display: 'none' }}
            id="mobile-menu-btn"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
          >
            <MenuIcon />
          </button>

          {/* Breadcrumb */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              {[...navItems, ...scheduleItems, ...secondaryItems].find(n => isActive(n.href))?.label || ''}
            </span>
          </div>

          {/* Topbar actions */}
          <div className="topbar-actions">
            {/* Search */}
            <Link href="/dashboard/search" className="topbar-icon-btn" title="Global Search">
              <SearchIcon />
            </Link>

            {/* Theme toggle */}
            <button
              className="topbar-icon-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} theme`}
            >
              {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            </button>

            {/* Notifications */}
            <div ref={notifRef} style={{ position: 'relative' }}>
              <button
                className="topbar-icon-btn"
                aria-label={unread ? `${unread} unread notifications` : 'Notifications'}
                title={unread ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'Notifications'}
                onClick={() => setNotifOpen(open => !open)}
              >
                <div style={{ position: 'relative' }}>
                  <BellIcon />
                  {unread > 0 && (
                    <span className="topbar-notif-badge">
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </div>
              </button>

              {notifOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '44px',
                    width: '340px',
                    maxWidth: 'calc(100vw - 32px)',
                    maxHeight: '440px',
                    overflowY: 'auto',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--border-radius)',
                    boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
                    zIndex: 60,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid var(--border-primary)' }}>
                    <strong style={{ fontSize: '0.85rem' }}>Notifications</strong>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={async () => {
                        await notificationsAPI.markAllRead().catch(() => null);
                        setUnread(0);
                        setNotifications(items => items.map(n => ({ ...n, isRead: true })));
                      }}
                      disabled={unread === 0}
                    >
                      Mark all read
                    </button>
                  </div>

                  {browserPermission !== 'granted' && (
                    <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-secondary)', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {browserPermission === 'denied' ? (
                        <>Browser notifications are blocked in this browser. In-app notifications continue to work.</>
                      ) : (
                        <>
                          Enable browser reminders?{' '}
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={async () => {
                              if (typeof Notification === 'undefined') return;
                              const result = await Notification.requestPermission();
                              setBrowserPermission(result);
                            }}
                          >
                            Enable
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {notifications.length === 0 ? (
                    <p style={{ padding: '22px 14px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.slice(0, 20).map((item: any) => {
                      const target = item.data?.taskId
                        ? `/dashboard/tasks/${item.data.taskId}/edit`
                        : item.data?.caseId
                          ? `/dashboard/cases/${item.data.caseId}`
                          : '/dashboard';
                      return (
                        <button
                          key={item.id}
                          onClick={async () => {
                            if (!item.isRead) {
                              await notificationsAPI.markRead(item.id).catch(() => null);
                              setUnread(count => Math.max(0, count - 1));
                              setNotifications(items => items.map(n => n.id === item.id ? { ...n, isRead: true } : n));
                            }
                            setNotifOpen(false);
                            router.push(target);
                          }}
                          style={{
                            display: 'block',
                            width: '100%',
                            textAlign: 'left',
                            padding: '11px 14px',
                            background: item.isRead ? 'transparent' : 'rgba(197,161,91,0.07)',
                            border: 'none',
                            borderBottom: '1px solid var(--border-secondary)',
                            cursor: 'pointer',
                            color: 'var(--text-primary)',
                            fontFamily: 'inherit',
                          }}
                        >
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            {!item.isRead && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--gold-primary)', flexShrink: 0 }} />}
                            <span style={{ fontSize: '0.8rem', fontWeight: item.isRead ? 500 : 700 }}>{item.title}</span>
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {item.message}
                          </div>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                            {new Date(item.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Language toggle */}
            <button
              className="topbar-icon-btn"
              style={{ fontSize: '0.7rem', fontWeight: 700, width: 'auto', padding: '6px 10px', borderRadius: '6px' }}
              onClick={() => useAppStore.getState().setLanguage(language === 'en' ? 'ta' : 'en')}
              title="Switch language"
            >
              {language === 'en' ? 'தமிழ்' : 'ENG'}
            </button>
          </div>
        </header>

        {/* Page content */}
        <div className="app-content">{children}</div>
      </main>

      <style jsx>{`
        @media (max-width: 1024px) {
          #mobile-menu-btn { display: flex !important; }
        }
      `}</style>
    </div>
  );
}

// ─── Icons ─────────────────────────────────────────────────
const I = (d: string, extra?: string) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
    {extra && <path d={extra} />}
  </svg>
);
const DashIcon   = () => I("M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M9 22V12h6v10");
const CasesIcon  = () => I("M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z");
const CourtsIcon = () => I("M3 21h18M6 21V7l6-4 6 4v14M9 21v-4a3 3 0 0 1 6 0v4");
const ClientsIcon= () => I("M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z");
const HearingsIcon=()=>I("M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01");
const DocsIcon   = () => I("M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6M16 13H8M16 17H8M10 9H8");
const ReceiptIcon= () => I("M4 2h16v20l-3-2-2 2-3-2-3 2-2-2-3 2z", "M8 7h8M8 11h8M8 15h5");
const TasksIcon  = () => I("M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11");
const CalIcon    = () => I("M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z");
const FinanceIcon= () => I("M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6");
const LibraryIcon= () => I("M4 19.5A2.5 2.5 0 0 1 6.5 17H20", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z");
const SearchIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
  </svg>
);
const SettingsIcon=() => I("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z");
const PersonIcon = () => I("M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z");
const LogoutIcon = () => I("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5M21 12H9");
const BellIcon   = () => I("M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0");
const SunIcon    = () => I("M12 17A5 5 0 1 0 12 7a5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42");
const MoonIcon   = () => I("M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z");
const MenuIcon   = () => I("M3 12h18M3 6h18M3 18h18");
const TemplatesIcon = () => I("M4 4h16v4H4z", "M4 10h7v10H4zM13 10h7v10h-7z");
const MineIcon   = () => I("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1");
