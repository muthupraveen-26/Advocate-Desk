'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, clientsAPI, tasksAPI } from '@/lib/api';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const STATUSES = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
];

/** Convert a UTC timestamp into an Asia/Kolkata wall-clock value for inputs. */
const istLocal = (value?: string | null, withTime = false) => {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return withTime ? `${date}T${get('hour')}:${get('minute')}` : date;
};

export default function EditTaskPage() {
  const { id } = useParams();
  const router = useRouter();
  const [form, setForm] = useState({
    title: '', clientId: '', caseId: '', dueDate: '', dueTime: '',
    reminderAt: '', priority: 'MEDIUM', status: 'PENDING', description: '',
  });
  const [cases, setCases] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [t, c, cl] = await Promise.allSettled([
        tasksAPI.get(id as string),
        casesAPI.list({ limit: 200 }),
        clientsAPI.list({ limit: 200 }),
      ]);
      if (t.status === 'fulfilled' && t.value) {
        const task = t.value;
        setForm({
          title: task.title || '',
          clientId: task.clientId || '',
          caseId: task.caseId || '',
          dueDate: istLocal(task.dueDate),
          dueTime: task.dueTime || '',
          reminderAt: istLocal(task.reminderAt, true),
          priority: task.priority || 'MEDIUM',
          status: task.status || 'PENDING',
          description: task.description || '',
        });
      } else {
        setError('Task not found');
      }
      if (c.status === 'fulfilled') setCases(c.value?.data || []);
      if (cl.status === 'fulfilled') setClients(cl.value?.data || []);
      setLoading(false);
    };
    load();
  }, [id]);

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
      await tasksAPI.update(id as string, {
        title: form.title,
        clientId: form.clientId || null,
        caseId: form.caseId || null,
        dueDate: form.dueDate || null,
        dueTime: form.dueTime || null,
        reminderAt: form.reminderAt || null,
        priority: form.priority,
        status: form.status,
        description: form.description || null,
      });
      router.push('/dashboard/tasks');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update task');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm('Delete this task? Linked reminders are cancelled.')) return;
    try {
      await tasksAPI.delete(id as string);
      router.push('/dashboard/tasks');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not delete the task');
    }
  };

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;

  return (
    <div style={{ maxWidth: '760px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Edit Task</h1>
          <p className="page-subtitle">Rescheduling updates the calendar and the server reminder.</p>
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
              <input className="form-input" value={form.title} onChange={set('title')} required />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Linked Client (optional)</label>
                <select className="form-select" value={form.clientId} onChange={e => changeClient(e.target.value)}>
                  <option value="">No Client</option>
                  {clients.map((c: any) => <option key={c.id} value={c.id}>{c.name} — {c.phone}</option>)}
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
                <span className="form-hint">Shown in Asia/Kolkata. Clearing it cancels the pending reminder.</span>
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
              <textarea className="form-textarea" rows={3} value={form.description} onChange={set('description')} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'space-between' }}>
          <button type="button" className="btn btn-ghost" onClick={remove} style={{ color: 'var(--status-danger)' }}>
            Delete Task
          </button>
          <div style={{ display: 'flex', gap: '12px' }}>
            <Link href="/dashboard/tasks" className="btn btn-secondary">Cancel</Link>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
