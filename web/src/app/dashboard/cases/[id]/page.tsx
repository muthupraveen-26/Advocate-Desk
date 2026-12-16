'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, hearingsAPI, documentsAPI, tasksAPI } from '@/lib/api';
import { formatPracticeDate } from '@/lib/datetime';

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: 'badge-active', PENDING: 'badge-pending', DISPOSED: 'badge-disposed',
  CLOSED: 'badge-closed', ON_HOLD: 'badge-pending', TRANSFERRED: 'badge-info', STAYED: 'badge-stayed', ARCHIVED: 'badge-disposed',
};

export default function CaseDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [cas, setCas] = useState<any>(null);
  const [hearings, setHearings] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [savingFee, setSavingFee] = useState(false);
  const [feeError, setFeeError] = useState('');
  const [showAddHearing, setShowAddHearing] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);

  useEffect(() => { loadCase(); }, [id]);

  const loadCase = async () => {
    try {
      const [c, h, d, t] = await Promise.allSettled([
        casesAPI.get(id as string),
        hearingsAPI.listByCase(id as string),
        documentsAPI.list({ caseId: id }),
        tasksAPI.list({ caseId: id }),
      ]);
      if (c.status === 'fulfilled') setCas(c.value);
      if (h.status === 'fulfilled') setHearings(h.value || []);
      if (d.status === 'fulfilled') setDocuments(d.value?.data || []);
      if (t.status === 'fulfilled') setTasks(t.value?.data || []);
    } catch {}
    setLoading(false);
  };

  const setFee = async (received: boolean) => {
    setSavingFee(true);
    setFeeError('');
    try {
      const updated = await casesAPI.update(id as string, {
        feeStatus: received ? 'RECEIVED' : 'PENDING',
      });
      setCas((prev: any) => ({ ...prev, feeStatus: updated.feeStatus }));
    } catch (err: any) {
      setFeeError(err.response?.data?.message || 'Could not update fee status');
    }
    setSavingFee(false);
  };

  const fmt = (d: string) => formatPracticeDate(d);

  const downloadDoc = async (doc: any) => {
    try {
      const blob = await documentsAPI.download(doc.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalName || doc.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {}
  };

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;
  if (!cas) return (
    <div className="empty-state">
      <h3>Case not found</h3>
      <Link href="/dashboard/cases" className="btn btn-primary">Back to Cases</Link>
    </div>
  );

  const activeTasks = tasks.filter((t: any) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED');

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <Link href="/dashboard/cases" style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>← Cases</Link>
            <span style={{ color: 'var(--border-primary)' }}>/</span>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{cas.caseNumber}</span>
          </div>
          <h1 className="page-title" style={{ fontSize: '1.25rem' }}>{cas.caseTitle}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', flexWrap: 'wrap' }}>
            <span className={`badge ${STATUS_BADGE[cas.status] || 'badge-info'}`}>{cas.status}</span>
            <span className="badge badge-gold">{cas.caseType}</span>
            {cas.court?.category && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{cas.court.category.name}</span>}
            {cas.court?.name && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>· {cas.court.name}</span>}
          </div>
        </div>
        <div className="page-actions">
          <Link href={`/dashboard/cases/${id}/edit`} className="btn btn-secondary">Edit Case</Link>
          <button className="btn btn-primary" onClick={() => setShowAddHearing(true)}>+ Add Hearing</button>
        </div>
      </div>

      {/* Quick Stats */}
      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: '20px' }}>
        <div className="stat-card">
          <div className="stat-card-label">Case Number</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gold-primary)' }}>{cas.caseNumber}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Next Hearing</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: cas.nextHearingDate ? 'var(--status-success)' : 'var(--text-muted)' }}>
            {fmt(cas.nextHearingDate)}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Total Hearings</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{hearings.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Fee Status</div>
          <div className={`stat-card-value ${cas.feeStatus === 'RECEIVED' ? 'success' : 'danger'}`} style={{ fontSize: '1.15rem' }}>
            {cas.feeStatus === 'RECEIVED' ? 'Received' : 'Pending'}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', fontSize: '0.75rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={cas.feeStatus === 'RECEIVED'}
              disabled={savingFee}
              onChange={e => setFee(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--gold-primary)' }}
            />
            Fee Received
          </label>
        </div>
      </div>

      {feeError && (
        <div style={{ background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)', borderRadius: 'var(--border-radius)', padding: '10px 14px', marginBottom: '16px', color: 'var(--status-danger)', fontSize: '0.82rem' }}>
          {feeError}
        </div>
      )}

      {/* Tabs */}
      <div className="tabs mb-4" style={{ marginBottom: '20px' }}>
        {['overview', 'hearings', 'documents', 'tasks'].map(t => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
            {t === 'hearings' && hearings.length > 0 && <span className="sidebar-badge" style={{ marginLeft: '6px' }}>{hearings.length}</span>}
            {t === 'tasks' && tasks.filter((tk: any) => tk.status !== 'COMPLETED').length > 0 &&
              <span className="sidebar-badge" style={{ marginLeft: '6px', background: 'var(--status-warning)', color: '#111' }}>
                {tasks.filter((tk: any) => tk.status !== 'COMPLETED').length}
              </span>}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="two-col" style={{ gap: '20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Case Details */}
            <div className="card">
              <div className="section-header"><h2>Case Details</h2><div className="section-header-line" /></div>
              <div style={{ display: 'grid', gap: '12px' }}>
                <InfoRow label="Case Number" value={cas.caseNumber} />
                <InfoRow label="Case Type" value={cas.caseType} />
                {cas.cnrNumber && <InfoRow label="CNR Number" value={cas.cnrNumber} />}
                {cas.filingNumber && <InfoRow label="Filing Number" value={cas.filingNumber} />}
                {cas.filingDate && <InfoRow label="Filing Date" value={fmt(cas.filingDate)} />}
                <InfoRow label="Priority" value={cas.priority} />
                <InfoRow label="Status" value={cas.status} />
              </div>
            </div>

            {/* Parties */}
            <div className="card">
              <div className="section-header"><h2>Parties</h2><div className="section-header-line" /></div>
              <div style={{ display: 'grid', gap: '12px' }}>
                <InfoRow label="Petitioner" value={cas.petitionerName} />
                <InfoRow label="Respondent" value={cas.respondentName} />
                {cas.oppositePartyAdvocate && <InfoRow label="Opp. Advocate" value={cas.oppositePartyAdvocate} />}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Clients */}
            <div className="card">
              <div className="section-header"><h2>Clients</h2><div className="section-header-line" /></div>
              {cas.clientCases?.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>No clients linked</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {cas.clientCases?.map((cc: any) => (
                    <Link key={cc.client?.id} href={`/dashboard/clients/${cc.client?.id}`} style={{
                      display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px',
                      background: 'var(--bg-secondary)', borderRadius: 'var(--border-radius)',
                      border: '1px solid var(--border-secondary)', textDecoration: 'none'
                    }}>
                      <div style={{
                        width: '32px', height: '32px', borderRadius: '50%', background: 'rgba(197,161,91,0.15)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '0.8rem', fontWeight: 700, color: 'var(--gold-primary)'
                      }}>
                        {cc.client?.name?.charAt(0)}
                      </div>
                      <div>
                        <div style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--text-primary)' }}>{cc.client?.name}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{cc.client?.phone}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Notes */}
            {(cas.description || cas.notes) && (
              <div className="card">
                <div className="section-header"><h2>Notes</h2><div className="section-header-line" /></div>
                {cas.description && <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '10px' }}>{cas.description}</p>}
                {cas.notes && (
                  <div style={{ background: 'rgba(197,161,91,0.05)', border: '1px solid var(--gold-border)', borderRadius: 'var(--border-radius)', padding: '12px' }}>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>{cas.notes}</p>
                  </div>
                )}
              </div>
            )}

            {/* Upcoming tasks */}
            <div className="card">
              <div className="section-header">
                <h2>Tasks ({tasks.filter((t: any) => t.status !== 'COMPLETED').length} active)</h2>
                <div className="section-header-line" />
                <button className="btn btn-ghost btn-sm" onClick={() => setShowAddTask(true)}>+ Add</button>
              </div>
              {tasks.slice(0, 4).map((task: any) => (
                <div key={task.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0', borderBottom: '1px solid var(--border-secondary)' }}>
                  <div className={`priority-dot priority-${task.priority?.toLowerCase()}`} />
                  <span style={{ flex: 1, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{task.title}</span>
                  <span className={`badge ${task.effectiveStatus === 'COMPLETED' ? 'badge-active' : task.effectiveStatus === 'OVERDUE' ? 'badge-danger' : 'badge-pending'}`} style={{ fontSize: '0.65rem' }}>
                    {(task.effectiveStatus || task.status)?.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Hearings Tab */}
      {tab === 'hearings' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
            <button className="btn btn-primary" onClick={() => setShowAddHearing(true)}>+ Add Hearing</button>
          </div>
          {hearings.length === 0 ? (
            <div className="empty-state">
              <h3>No hearings recorded</h3>
              <p>Add the first hearing for this case</p>
              <button className="btn btn-primary" style={{ marginTop: '12px' }} onClick={() => setShowAddHearing(true)}>Add First Hearing</button>
            </div>
          ) : (
            <div className="timeline">
              {hearings.map((h: any, i: number) => (
                <div key={h.id} className="timeline-item">
                  <div className="timeline-marker">
                    <div className={`timeline-dot ${i === 0 ? '' : 'upcoming'}`} />
                    {i < hearings.length - 1 && <div className="timeline-line" />}
                  </div>
                  <div className="timeline-content">
                    <div className="timeline-date">{fmt(h.hearingDate)}</div>
                    <div className="card card-gold" style={{ padding: '16px' }}>
                      {h.hearingType && <span className="badge badge-gold" style={{ marginBottom: '8px' }}>{h.hearingType.replace(/_/g, ' ')}</span>}
                      {h.purpose && <p style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '8px' }}>{h.purpose}</p>}
                      {h.proceedings && <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>{h.proceedings}</p>}
                      {h.ordersPassedOn && <p style={{ fontSize: '0.82rem', color: 'var(--status-info)' }}>📋 Orders: {h.ordersPassedOn}</p>}
                      {h.nextHearingDate && (
                        <div style={{ marginTop: '10px', padding: '8px 12px', background: 'rgba(197,161,91,0.08)', borderRadius: '6px', border: '1px solid var(--gold-border)' }}>
                          <span style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', fontWeight: 600 }}>
                            Next Hearing: {fmt(h.nextHearingDate)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Documents Tab */}
      {tab === 'documents' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginBottom: '16px' }}>
            <Link href={`/dashboard/documents/new?caseId=${id}`} className="btn btn-secondary">Upload Document</Link>
            <Link href={`/dashboard/documents/new?caseId=${id}&create=true`} className="btn btn-primary">Create Document</Link>
          </div>
          {documents.length === 0 ? (
            <div className="empty-state"><h3>No documents yet</h3></div>
          ) : (
            <div className="cards-grid">
              {documents.map((doc: any) => (
                <div key={doc.id} className="card" style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
                  <div style={{ width: '40px', height: '40px', background: 'rgba(197,161,91,0.1)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.2rem', flexShrink: 0 }}>
                    {doc.mimeType?.includes('pdf') ? '📄' : doc.mimeType?.includes('image') ? '🖼' : '📎'}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.name}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{doc.type} · {(doc.fileSize / 1024).toFixed(1)} KB</div>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                      <button className="btn btn-secondary btn-sm" onClick={() => downloadDoc(doc)}>Download</button>
                      <Link href={`/dashboard/documents/${doc.id}`} className="btn btn-ghost btn-sm">Open</Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tasks Tab */}
      {tab === 'tasks' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
            <button className="btn btn-primary" onClick={() => setShowAddTask(true)}>+ Add Task</button>
          </div>
          {tasks.length === 0 ? (
            <div className="empty-state"><h3>No tasks for this case</h3></div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {tasks.map((task: any) => (
                <div key={task.id} style={{
                  display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 16px',
                  background: 'var(--bg-card)', borderRadius: 'var(--border-radius)',
                  border: `1px solid ${task.effectiveStatus === 'OVERDUE' ? 'rgba(239,83,80,0.2)' : 'var(--border-primary)'}`,
                }}>
                  <div className={`priority-dot priority-${task.priority?.toLowerCase()}`} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{task.title}</div>
                    {task.dueDate && <div style={{ fontSize: '0.75rem', color: task.effectiveStatus === 'OVERDUE' ? 'var(--status-danger)' : 'var(--text-muted)', marginTop: '2px' }}>
                      Due: {fmt(task.dueDate)}{task.dueTime ? ` ${task.dueTime}` : ''}
                      {task.reminderAt ? ` · Reminder ${new Date(task.reminderAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                    </div>}
                  </div>
                  <span className={`badge ${task.effectiveStatus === 'COMPLETED' ? 'badge-active' : task.effectiveStatus === 'OVERDUE' ? 'badge-danger' : task.status === 'IN_PROGRESS' ? 'badge-pending' : 'badge-info'}`}>
                    {(task.effectiveStatus || task.status)?.replace(/_/g, ' ')}
                  </span>
                  {task.status !== 'COMPLETED' ? (
                    <button className="btn btn-ghost btn-sm" title="Mark complete" onClick={async () => {
                      await tasksAPI.complete(task.id);
                      loadCase();
                    }}>✓</button>
                  ) : (
                    <button className="btn btn-ghost btn-sm" title="Reopen task" onClick={async () => {
                      await tasksAPI.reopen(task.id);
                      loadCase();
                    }}>↺</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add Hearing Modal */}
      {showAddHearing && <AddHearingModal caseId={id as string} onClose={() => setShowAddHearing(false)} onSaved={loadCase} />}
      {showAddTask && <AddTaskModal caseId={id as string} onClose={() => setShowAddTask(false)} onSaved={loadCase} />}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: any }) {
  return (
    <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', minWidth: '110px', flexShrink: 0, paddingTop: '2px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
      <span style={{ fontSize: '0.875rem', color: 'var(--text-primary)', fontWeight: 450 }}>{value || '—'}</span>
    </div>
  );
}

function AddHearingModal({ caseId, onClose, onSaved }: { caseId: string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    hearingDate: '', hearingType: 'REGULAR', purpose: '',
    proceedings: '', notes: '', privateNotes: '', ordersPassedOn: '', nextHearingDate: ''
  });
  const [saving, setSaving] = useState(false);
  const set = (k: string) => (e: any) => setForm(p => ({ ...p, [k]: e.target.value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await hearingsAPI.create({ ...form, caseId });
      onSaved();
      onClose();
    } catch {}
    setSaving(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Add New Hearing</h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSave}>
          <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Hearing Date</label>
                <input type="date" className="form-input" value={form.hearingDate} onChange={set('hearingDate')} required />
              </div>
              <div className="form-group">
                <label className="form-label">Hearing Type</label>
                <select className="form-select" value={form.hearingType} onChange={set('hearingType')}>
                  {['REGULAR', 'ARGUMENT', 'EVIDENCE', 'CROSS_EXAMINATION', 'JUDGMENT', 'MENTION', 'OTHER'].map(t =>
                    <option key={t}>{t.replace(/_/g, ' ')}</option>
                  )}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Purpose / Stage</label>
              <input className="form-input" placeholder="e.g. Argument stage, Evidence" value={form.purpose} onChange={set('purpose')} />
            </div>
            <div className="form-group">
              <label className="form-label">Proceedings (what happened today)</label>
              <textarea className="form-textarea" rows={3} placeholder="Detailed court proceedings..." value={form.proceedings} onChange={set('proceedings')} />
            </div>
            <div className="form-group">
              <label className="form-label">Orders Passed</label>
              <input className="form-input" placeholder="Any orders passed by the court" value={form.ordersPassedOn} onChange={set('ordersPassedOn')} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Next Hearing Date</label>
                <input type="date" className="form-input" value={form.nextHearingDate} onChange={set('nextHearingDate')} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Private Notes (not visible to clients)</label>
              <textarea className="form-textarea" rows={2} value={form.privateNotes} onChange={set('privateNotes')} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Hearing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddTaskModal({ caseId, onClose, onSaved }: { caseId: string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ title: '', dueDate: '', dueTime: '', reminderAt: '', priority: 'MEDIUM', status: 'PENDING', description: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string) => (e: any) => setForm(p => ({ ...p, [k]: e.target.value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await tasksAPI.create({
        ...form,
        caseId,
        dueDate: form.dueDate || undefined,
        reminderAt: form.reminderAt || undefined,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not create the task');
    }
    setSaving(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Add Task for this Case</h3>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSave}>
          <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
            {error && <p style={{ color: 'var(--status-danger)', fontSize: '0.82rem' }}>{error}</p>}
            <div className="form-group">
              <label className="form-label required">Task Title</label>
              <input className="form-input" value={form.title} onChange={set('title')} required placeholder="e.g. Prepare written arguments" />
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
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Reminder Date &amp; Time</label>
                <input type="datetime-local" className="form-input" value={form.reminderAt} onChange={set('reminderAt')} />
              </div>
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select className="form-select" value={form.priority} onChange={set('priority')}>
                  {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-select" value={form.status} onChange={set('status')}>
                <option value="PENDING">Pending</option>
                <option value="IN_PROGRESS">In Progress</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea className="form-textarea" rows={2} value={form.description} onChange={set('description')} />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Create Task'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
