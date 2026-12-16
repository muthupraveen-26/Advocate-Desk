'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { dashboardAPI } from '@/lib/api';
import { formatPracticeDate, practiceDayMonth, PRACTICE_TIMEZONE } from '@/lib/datetime';
import { useAppStore } from '@/lib/store';
import { useTranslation } from '@/lib/translations';

const CASE_TYPES = ['O.S.', 'A.S.', 'I.A.', 'C.M.A.', 'C.C.', 'S.T.C.', 'M.C.', 'H.M.O.P.', 'Crl.O.P.', 'W.P.', 'Other'];

export default function DashboardPage() {
  const { language } = useAppStore();
  const { t } = useTranslation(language as 'en' | 'ta');
  const [stats, setStats] = useState<any>(null);
  const [upcomingHearings, setUpcomingHearings] = useState<any[]>([]);
  const [todayTasks, setTodayTasks] = useState<any[]>([]);
  const [recentCases, setRecentCases] = useState<any[]>([]);
  const [overdueTasks, setOverdueTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [todayDate, setTodayDate] = useState<Date | null>(null);

  useEffect(() => {
    setTodayDate(new Date());
    loadDashboard();
  }, []);

  const loadDashboard = async () => {
    try {
      const [s, uh, tt, rc, ot] = await Promise.allSettled([
        dashboardAPI.getStats(),
        dashboardAPI.getUpcomingHearings(),
        dashboardAPI.getTodayTasks(),
        dashboardAPI.getRecentCases(),
        dashboardAPI.getOverdueTasks(),
      ]);
      if (s.status === 'fulfilled') setStats(s.value);
      if (uh.status === 'fulfilled') setUpcomingHearings(uh.value || []);
      if (tt.status === 'fulfilled') setTodayTasks(tt.value || []);
      if (rc.status === 'fulfilled') setRecentCases(rc.value || []);
      if (ot.status === 'fulfilled') setOverdueTasks(ot.value || []);
    } catch {}
    setLoading(false);
  };

  const fmtDate = (d: string) => formatPracticeDate(d);

  const statCards = stats ? [
    { label: t.dashboard.totalCases, value: stats.totalCases, color: 'gold', icon: <CasesIcon /> },
    { label: t.dashboard.activeCases, value: stats.activeCases, color: 'success', icon: <ActiveIcon /> },
    { label: t.dashboard.pendingCases, value: stats.pendingCases, color: 'warning', icon: <PendingIcon /> },
    { label: t.dashboard.disposedCases, value: stats.disposedCases, color: '', icon: <DisposedIcon /> },
    { label: t.dashboard.totalClients, value: stats.totalClients, color: 'gold', icon: <ClientsIcon /> },
    { label: t.dashboard.todayHearings, value: stats.todayHearings, color: 'success', icon: <HearingIcon /> },
    { label: t.dashboard.tomorrowHearings, value: stats.tomorrowHearings, color: 'warning', icon: <TomorrowIcon /> },
    { label: t.dashboard.pendingTasks, value: stats.pendingTasks, color: 'warning', icon: <TaskIcon /> },
    { label: t.dashboard.overdueTasks, value: stats.overdueTasks, color: 'danger', icon: <OverdueIcon /> },
  ] : [];

  const quickActions = [
    { label: t.dashboard.addCase, href: '/dashboard/cases/new', icon: <CasesIcon /> },
    { label: t.dashboard.addClient, href: '/dashboard/clients/new', icon: <ClientsIcon /> },
    { label: t.dashboard.createDocument, href: '/dashboard/documents/new', icon: <DocIcon /> },
    { label: t.dashboard.addHearing, href: '/dashboard/hearings/new', icon: <HearingIcon /> },
    { label: t.dashboard.createTask, href: '/dashboard/tasks/new', icon: <TaskIcon /> },
    { label: t.dashboard.openCalendar, href: '/dashboard/calendar', icon: <CalIcon /> },
  ];

  if (loading) {
    return (
      <div className="loading-page">
        <div style={{ textAlign: 'center' }}>
          <div className="spinner" style={{ margin: '0 auto 12px', width: '28px', height: '28px' }} />
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.dashboard.title}</h1>
          <p className="page-subtitle">
            {todayDate ? todayDate.toLocaleDateString('en-IN', { timeZone: PRACTICE_TIMEZONE, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''}
          </p>
        </div>
      </div>

      {/* Stats Grid */}
      {stats && (
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}>
          {statCards.map((s, i) => (
            <div key={i} className="stat-card">
              <div className={`stat-card-icon ${s.color}`}>{s.icon}</div>
              <div className="stat-card-value" style={s.color === 'gold' ? { color: 'var(--gold-primary)' }
                : s.color === 'success' ? { color: 'var(--status-success)' }
                : s.color === 'warning' ? { color: 'var(--status-warning)' }
                : s.color === 'danger' ? { color: 'var(--status-danger)' }
                : {}}>
                {s.value ?? 0}
              </div>
              <div className="stat-card-label">{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Actions */}
      <div className="card mb-6">
        <div className="section-header">
          <h2>{t.dashboard.quickActions}</h2>
          <div className="section-header-line" />
        </div>
        <div className="quick-actions">
          {quickActions.map(action => (
            <Link key={action.href} href={action.href} className="quick-action-btn">
              <div className="quick-action-icon">{action.icon}</div>
              {action.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Main content grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        
        {/* Today's Tasks */}
        <div className="card">
          <div className="section-header">
            <h2>{t.dashboard.todayHearings} & Tasks</h2>
            <div className="section-header-line" />
            <Link href="/dashboard/tasks" style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', whiteSpace: 'nowrap' }}>
              View all →
            </Link>
          </div>
          {todayTasks.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 20px' }}>
              <div className="empty-state-icon"><TaskIcon /></div>
              <p>No tasks due today</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {todayTasks.slice(0, 6).map((task: any) => (
                <div key={task.id} style={{
                  display: 'flex', alignItems: 'center', gap: '10px',
                  padding: '10px 12px', background: 'var(--bg-secondary)',
                  borderRadius: 'var(--border-radius)', border: '1px solid var(--border-secondary)'
                }}>
                  <div className={`priority-dot priority-${task.priority?.toLowerCase()}`} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {task.title}
                    </div>
                    {task.case && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {task.case.caseNumber}
                      </div>
                    )}
                  </div>
                  <span className={`badge ${task.status === 'OVERDUE' ? 'badge-danger' : task.status === 'COMPLETED' ? 'badge-active' : 'badge-pending'}`}>
                    {task.status?.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Hearings */}
        <div className="card">
          <div className="section-header">
            <h2>{t.dashboard.upcomingHearings}</h2>
            <div className="section-header-line" />
            <Link href="/dashboard/hearings" style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', whiteSpace: 'nowrap' }}>
              View all →
            </Link>
          </div>
          {upcomingHearings.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 20px' }}>
              <div className="empty-state-icon"><HearingIcon /></div>
              <p>No upcoming hearings</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {upcomingHearings.slice(0, 6).map((h: any) => {
                const tile = practiceDayMonth(h.hearingDate || h.nextHearingDate);
                return (
                <Link key={h.id} href={`/dashboard/cases/${h.case?.id}`} style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '10px 12px', background: 'var(--bg-secondary)',
                  borderRadius: 'var(--border-radius)', border: '1px solid var(--border-secondary)',
                  textDecoration: 'none'
                }}>
                  <div style={{
                    background: 'rgba(197,161,91,0.12)', borderRadius: '8px',
                    padding: '6px 10px', textAlign: 'center', minWidth: '44px'
                  }}>
                    <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gold-primary)', lineHeight: 1 }}>
                      {tile.day}
                    </div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      {tile.month}
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {h.case?.caseTitle || h.caseTitle}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {h.case?.caseNumber} · {h.case?.court?.name || 'Court'}
                    </div>
                  </div>
                </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Cases */}
        <div className="card">
          <div className="section-header">
            <h2>{t.dashboard.recentCases}</h2>
            <div className="section-header-line" />
            <Link href="/dashboard/cases" style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', whiteSpace: 'nowrap' }}>
              View all →
            </Link>
          </div>
          {recentCases.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 20px' }}>
              <div className="empty-state-icon"><CasesIcon /></div>
              <p>No cases yet. <Link href="/dashboard/cases/new" style={{ color: 'var(--gold-primary)' }}>Add your first case</Link></p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {recentCases.slice(0, 5).map((c: any) => (
                <Link key={c.id} href={`/dashboard/cases/${c.id}`} style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '10px 12px', background: 'var(--bg-secondary)',
                  borderRadius: 'var(--border-radius)', border: '1px solid var(--border-secondary)',
                  textDecoration: 'none'
                }}>
                  <div style={{
                    width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0,
                    background: c.status === 'ACTIVE' ? 'var(--status-success)' :
                      c.status === 'PENDING' ? 'var(--status-warning)' : 'var(--text-muted)'
                  }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.caseTitle}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {c.caseNumber} · {c.caseType}
                    </div>
                  </div>
                  {c.nextHearingDate && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)', whiteSpace: 'nowrap' }}>
                      {fmtDate(c.nextHearingDate)}
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Overdue Tasks */}
        <div className="card">
          <div className="section-header">
            <h2 style={{ color: overdueTasks.length > 0 ? 'var(--status-danger)' : undefined }}>
              {t.dashboard.overdueTasks}
            </h2>
            <div className="section-header-line" />
            <Link href="/dashboard/tasks?filter=overdue" style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', whiteSpace: 'nowrap' }}>
              View all →
            </Link>
          </div>
          {overdueTasks.length === 0 ? (
            <div className="empty-state" style={{ padding: '30px 20px' }}>
              <div className="empty-state-icon" style={{ borderColor: 'rgba(76,175,80,0.3)', color: 'var(--status-success)' }}>
                <TickIcon />
              </div>
              <p style={{ color: 'var(--status-success)' }}>No overdue tasks! Well done.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {overdueTasks.slice(0, 5).map((task: any) => (
                <div key={task.id} style={{
                  display: 'flex', alignItems: 'center', gap: '10px',
                  padding: '10px 12px',
                  background: 'rgba(239,83,80,0.06)',
                  borderRadius: 'var(--border-radius)',
                  border: '1px solid rgba(239,83,80,0.15)'
                }}>
                  <div className="priority-dot" style={{ background: 'var(--status-danger)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {task.title}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--status-danger)' }}>
                      Due: {fmtDate(task.dueDate)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Icons
const Ic = (d: string | string[]) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {(Array.isArray(d) ? d : [d]).map((p, i) => <path key={i} d={p} />)}
  </svg>
);
const CasesIcon    = () => Ic("M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z");
const ActiveIcon   = () => Ic(["M22 11.08V12a10 10 0 1 1-5.93-9.14", "M22 4 12 14.01l-3-3"]);
const PendingIcon  = () => Ic("M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm0-6v2m0-8v4");
const DisposedIcon = () => Ic("M20 6 9 17l-5-5");
const ClientsIcon  = () => Ic(["M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", "M23 21v-2a4 4 0 0 0-3-3.87M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 3.13a4 4 0 0 1 0 7.75"]);
const HearingIcon  = () => Ic("M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01");
const TomorrowIcon = () => Ic(["M8 2v4M16 2v4M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"]);
const TaskIcon     = () => Ic(["M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"]);
const OverdueIcon  = () => Ic(["M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z", "M12 9v4M12 17h.01"]);
const DocIcon      = () => Ic(["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6"]);
const CalIcon      = () => Ic(["M8 2v4M16 2v4M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"]);
const TickIcon     = () => Ic("M20 6 9 17l-5-5");
