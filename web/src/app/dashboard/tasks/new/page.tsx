'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, clientsAPI, tasksAPI } from '@/lib/api';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const STATUSES = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
];

export default function NewTaskPage() {
  return (
    <Suspense fallback={<div className="loading-page"><div className="spinner" /></div>}>
      <NewTaskForm />
    </Suspense>
  );
}

function NewTaskForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') || '';
  const initialClientId = searchParams.get('clientId') || '';
  const initialDate = searchParams.get('date') || '';

  const [form, setForm] = useState({
    title: '',
    clientId: initialClientId,
    caseId: initialCaseId,
    dueDate: initialDate,
    dueTime: '',
    reminderAt: '',
    priority: 'MEDIUM',
    status: 'PENDING',
    description: '',
  });
  const [cases, setCases] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const [c, cl] = await Promise.allSettled([
        casesAPI.list({ limit: 200 }),
        clientsAPI.list({ limit: 200 }),
      ]);
      if (c.status === 'fulfilled') setCases(c.value?.data || []);
      if (cl.status === 'fulfilled') setClients(cl.value?.data || []);
    };
    load();
  }, []);

  // When a case is pre-selected, derive its client so the two links match.
  useEffect(() => {
    if (!form.caseId) return;
    const linkedCase = cases.find(c => c.id === form.caseId);
    const clientId = linkedCase?.clientCases?.[0]?.clientId;
    if (clientId && clientId !== form.clientId) {
      setForm(p => ({ ...p, clientId }));
    }
  }, [cases, form.caseId]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  const filteredCases = useMemo(() => {
    if (!form.clientId) return cases;
    return cases.filter((c: any) =>
      (c.clientCases || []).some((cc: any) => cc.clientId === form.clientId),
    );
  }, [cases, form.clientId]);

  const changeClient = (clientId: string) => {
    setForm(p => {
      const stillValid = cases
        .find(c => c.id === p.caseId)
        ?.clientCases?.some((cc: any) => cc.clientId === clientId);
      return { ...p, clientId, caseId: stillValid ? p.caseId : '' };
    });
  };

  const changeCase = (caseId: string) => {
    if (!caseId) {
      setForm(p => ({ ...p, caseId: '' }));
      return;
    }
    const linkedCase = cases.find(c => c.id === caseId);
    const clientId = linkedCase?.clientCases?.[0]?.clientId || '';
    setForm(p => ({ ...p, caseId, clientId }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await tasksAPI.create({
        title: form.title,
        clientId: form.clientId || undefined,
        caseId: form.caseId || undefined,
        dueDate: form.dueDate || undefined,
        dueTime: form.dueTime || undefined,
        reminderAt: form.reminderAt || undefined,
        priority: form.priority,
        status: form.status,
        description: form.description || undefined,
      });
      router.push('/dashboard/tasks');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create task');
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '760px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">New Task</h1>
          <p className="page-subtitle">Link a client or case if needed — general tasks are fine too.</p>
        </div>
        <Link href="/dashboard/tasks" className="btn btn-secondary">← Back to Tasks</Link>
      </div>

      {error && (
        <div style={{
          background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)',
          borderRadius: 'var(--border-radius)', padding: '12px 16px', marginBottom: '20px',
          color: 'var(--status-danger)', fontSize: '0.875rem'
        }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="card mb-4">
          <div className="section-header"><h2>Task Details</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label required">Task Title</label>
              <input className="form-input" placeholder="e.g. Prepare written arguments"
                value={form.title} onChange={set('title')} required autoFocus />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Linked Client (optional)</label>
                <select className="form-select" value={form.clientId} onChange={e => changeClient(e.target.value)}>
                  <option value="">No Client</option>
                  {clients.map((c: any) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.phone}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Linked Case (optional)</label>
                <select className="form-select" value={form.caseId} onChange={e => changeCase(e.target.value)}>
                  <option value="">No Case</option>
                  {filteredCases.map((c: any) => (
                    <option key={c.id} value={c.id}>{c.caseNumber} — {c.caseTitle}</option>
                  ))}
                </select>
                <span className="form-hint">
                  {form.clientId
                    ? 'Only cases belonging to the selected client are listed.'
                    : 'Selecting a case automatically links its client.'}
                </span>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Due Date</label>
                <input type="date" className="form-input" value={form.dueDate} onChange={set('dueDate')} />
              </div>
              <div className="form-group">
                <label className="form-label">Due Time</label>
                <input type="time" className="form-input" value={form.dueTime} onChange={set('dueTime')} />
              </div>
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select className="form-select" value={form.priority} onChange={set('priority')}>
                  {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Reminder Date &amp; Time</label>
                <input type="datetime-local" className="form-input" value={form.reminderAt} onChange={set('reminderAt')} />
                <span className="form-hint">Processed by the server, even if no browser tab is open.</span>
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-select" value={form.status} onChange={set('status')}>
                  {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea className="form-textarea" rows={3} placeholder="Any details about this task..."
                value={form.description} onChange={set('description')} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href="/dashboard/tasks" className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Create Task'}
          </button>
        </div>
      </form>
    </div>
  );
}
