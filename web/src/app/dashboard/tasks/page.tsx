'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { tasksAPI } from '@/lib/api';

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'completed', label: 'Completed' },
];
const STATUSES = [
  { key: '', label: 'Any status' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'COMPLETED', label: 'Completed' },
];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const PRIORITY_COLOR: Record<string, string> = {
  LOW: 'var(--status-info)', MEDIUM: 'var(--gold-primary)', HIGH: 'var(--status-warning)', URGENT: 'var(--status-danger)',
};

const practiceDate = (value?: string | null) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
      })
    : '—';

const practiceDateTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      })
    : '—';

export default function TasksPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  // Deep links from dashboard tiles, e.g. /dashboard/tasks?filter=overdue&date=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialFilter = params.get('filter') || '';
    if (FILTERS.some(f => f.key === initialFilter)) setFilter(initialFilter);
    if (params.get('status')) setStatus(params.get('status') || '');
    if (params.get('priority')) setPriority(params.get('priority') || '');
    if (params.get('date')) setDate(params.get('date') || '');
    if (params.get('search')) setSearch(params.get('search') || '');
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [search, filter, status, priority, date]);

  const load = async () => {
    setLoading(true);
    try {
      const data = await tasksAPI.list({
        filter: filter || undefined,
        status: status || undefined,
        priority: priority || undefined,
        search: search || undefined,
        from: date || undefined,
        to: date || undefined,
        limit: 100,
      });
      setTasks(data.data || []);
      setMeta(data.meta || {});
    } catch {}
    setLoading(false);
  };

  const act = async (id: string, action: 'complete' | 'reopen' | 'delete') => {
    if (action === 'delete' && !confirm('Delete this task? Linked reminders are cancelled.')) return;
    setBusyId(id);
    try {
      if (action === 'complete') await tasksAPI.complete(id);
      if (action === 'reopen') await tasksAPI.reopen(id);
      if (action === 'delete') await tasksAPI.delete(id);
      await load();
    } catch {}
    setBusyId('');
  };

  const overdueCount = tasks.filter(t => t.effectiveStatus === 'OVERDUE').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tasks</h1>
          <p className="page-subtitle">
            {meta.total ?? tasks.length} matching · {overdueCount} overdue
          </p>
        </div>
        <div className="page-actions">
          <Link href="/dashboard/calendar" className="btn btn-secondary">Calendar</Link>
          <Link href="/dashboard/tasks/new" className="btn btn-primary">+ Add Task</Link>
        </div>
      </div>

      <div className="card mb-4">
        <div className="search-wrapper" style={{ marginBottom: '12px' }}>
          <span className="search-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
            </svg>
          </span>
          <input
            className="search-input"
            placeholder="Search tasks, case numbers or clients..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="tabs" style={{ flex: '1 1 auto' }}>
            {FILTERS.map(f => (
              <button key={f.key} className={`tab ${filter === f.key ? 'active' : ''}`} onClick={() => setFilter(f.key)}>
                {f.label}
                {f.key === 'overdue' && overdueCount > 0 && (
                  <span style={{ marginLeft: '6px', background: 'var(--status-danger)', color: '#fff', borderRadius: '10px', fontSize: '0.65rem', padding: '1px 6px' }}>
                    {overdueCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select className="form-select" style={{ width: 'auto' }} value={status} onChange={e => setStatus(e.target.value)}>
              {STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto' }} value={priority} onChange={e => setPriority(e.target.value)}>
              <option value="">Any priority</option>
              {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="date" className="form-input" style={{ width: 'auto' }} value={date} onChange={e => setDate(e.target.value)} title="Filter by due date" />
            {(search || status || priority || date || filter) && (
              <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setStatus(''); setPriority(''); setDate(''); setFilter(''); }}>
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : tasks.length === 0 ? (
        <div className="empty-state">
          <h3>No tasks found</h3>
          <p>Create a task, or clear the filters above.</p>
          <Link href="/dashboard/tasks/new" className="btn btn-primary" style={{ marginTop: '12px' }}>Create Task</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {tasks.map((task: any) => {
            const done = task.status === 'COMPLETED';
            return (
              <div key={task.id} style={{
                display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '12px 16px',
                background: 'var(--bg-card)', borderRadius: 'var(--border-radius)',
                border: `1px solid ${task.effectiveStatus === 'OVERDUE' ? 'rgba(239,83,80,0.25)' : done ? 'rgba(76,175,80,0.12)' : 'var(--border-primary)'}`,
                opacity: done ? 0.7 : 1,
              }}>
                <div style={{ width: '3px', alignSelf: 'stretch', borderRadius: '2px', background: PRIORITY_COLOR[task.priority] || 'var(--text-muted)', flexShrink: 0 }} />

                <button
                  onClick={() => act(task.id, done ? 'reopen' : 'complete')}
                  disabled={busyId === task.id}
                  title={done ? 'Reopen task' : 'Mark complete'}
                  style={{
                    width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0, marginTop: '2px',
                    border: `2px solid ${done ? 'var(--status-success)' : 'var(--border-primary)'}`,
                    background: done ? 'var(--status-success)' : 'transparent',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#fff', fontSize: '0.65rem',
                  }}
                >
                  {done ? '↺' : ''}
                </button>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', textDecoration: done ? 'line-through' : 'none' }}>
                    {task.title}
                  </div>
                  {task.description && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>{task.description}</div>
                  )}
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '5px' }}>
                    <span style={{ fontSize: '0.72rem', color: task.effectiveStatus === 'OVERDUE' ? 'var(--status-danger)' : 'var(--text-muted)' }}>
                      {task.effectiveStatus === 'OVERDUE' ? '⚠ ' : ''}Due {practiceDate(task.dueDate)}{task.dueTime ? ` ${task.dueTime}` : ''}
                    </span>
                    {task.reminderAt && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Reminder {practiceDateTime(task.reminderAt)}</span>
                    )}
                    {task.client && (
                      <Link href={`/dashboard/clients/${task.client.id}`} style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>
                        {task.client.name}
                      </Link>
                    )}
                    {task.case && (
                      <Link href={`/dashboard/cases/${task.case.id}`} style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>
                        {task.case.caseNumber}
                      </Link>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <span className={`badge ${done ? 'badge-active' : task.effectiveStatus === 'OVERDUE' ? 'badge-danger' : task.status === 'IN_PROGRESS' ? 'badge-pending' : 'badge-info'}`} style={{ fontSize: '0.65rem' }}>
                    {(task.effectiveStatus || task.status)?.replace(/_/g, ' ')}
                  </span>
                  <span style={{ fontSize: '0.66rem', fontWeight: 700, color: PRIORITY_COLOR[task.priority], textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {task.priority}
                  </span>
                  <Link href={`/dashboard/tasks/${task.id}/edit`} className="btn btn-ghost btn-sm" title="Edit task">Edit</Link>
                  <button className="btn btn-ghost btn-sm" title="Delete task" onClick={() => act(task.id, 'delete')} disabled={busyId === task.id}>✕</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
