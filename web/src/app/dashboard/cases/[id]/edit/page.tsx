'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, courtsAPI, clientsAPI } from '@/lib/api';
import { practiceDateInput } from '@/lib/datetime';

const CASE_TYPES = [
  'Civil Suit', 'Criminal Case', 'Bail Application', 'Property Dispute',
  'Motor Accident Claim', 'Family Court Case', 'Maintenance Case',
  'Consumer Complaint', 'Cheque Bounce Case', 'Writ Petition', 'Other', 'Custom',
];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'DISPOSED', label: 'Disposed' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'ON_HOLD', label: 'On Hold' },
];

// Read dates back in IST. `toISOString()` is UTC and shifts IST-midnight
// values (e.g. 18:30Z) one day backwards in the edit form.
const asDate = (value?: string | null) => practiceDateInput(value);

export default function EditCasePage() {
  const { id } = useParams();
  const router = useRouter();
  const [form, setForm] = useState({
    caseTitle: '', caseNumber: '', caseType: 'Civil Suit', customCaseType: '',
    courtId: '', cnrNumber: '', filingNumber: '', filingDate: '',
    petitionerName: '', respondentName: '', oppositePartyAdvocate: '',
    description: '', status: 'ACTIVE', priority: 'MEDIUM',
    nextHearingDate: '', notes: '', clientIds: [] as string[],
    feeReceived: false,
  });
  const [courts, setCourts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [courtSearch, setCourtSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showNewCourt, setShowNewCourt] = useState(false);
  const [newCourt, setNewCourt] = useState({ name: '', location: '', state: 'Tamil Nadu', categoryId: '' });

  useEffect(() => { loadData(); }, [id]);

  const loadData = async () => {
    setLoading(true);
    const [c, cats, cts, cls] = await Promise.allSettled([
      casesAPI.get(id as string),
      courtsAPI.categories(),
      courtsAPI.courts(),
      clientsAPI.list({ limit: 100 }),
    ]);

    if (c.status === 'fulfilled' && c.value) {
      const item = c.value;
      const knownType = CASE_TYPES.includes(item.caseType);
      setForm({
        caseTitle: item.caseTitle || '',
        caseNumber: item.caseNumber || '',
        caseType: knownType ? item.caseType : 'Custom',
        customCaseType: knownType ? '' : (item.caseType || ''),
        courtId: item.courtId || '',
        cnrNumber: item.cnrNumber || '',
        filingNumber: item.filingNumber || '',
        filingDate: asDate(item.filingDate),
        petitionerName: item.petitionerName || '',
        respondentName: item.respondentName || '',
        oppositePartyAdvocate: item.oppositePartyAdvocate || '',
        description: item.description || '',
        status: item.status || 'ACTIVE',
        priority: item.priority || 'MEDIUM',
        nextHearingDate: asDate(item.nextHearingDate),
        notes: item.notes || '',
        clientIds: (item.clientCases || []).map((cc: any) => cc.clientId),
        feeReceived: item.feeStatus === 'RECEIVED',
      });
    } else {
      setError('Case not found');
    }

    if (cats.status === 'fulfilled') setCategories(cats.value || []);
    if (cts.status === 'fulfilled') setCourts(cts.value || []);
    if (cls.status === 'fulfilled') setClients(cls.value?.data || []);
    setLoading(false);
  };

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(p => ({ ...p, [key]: e.target.value }));

  const selectClient = (clientId: string) =>
    setForm(p => ({ ...p, clientIds: [clientId] }));

  const filteredCourts = courts.filter((c: any) =>
    `${c.name} ${c.location || ''} ${c.district || ''}`.toLowerCase().includes(courtSearch.toLowerCase()),
  );

  const createCourtInline = async () => {
    if (!newCourt.name.trim() || !newCourt.categoryId) {
      setError('Choose a court type and enter the court name');
      return;
    }
    try {
      const created = await courtsAPI.createCourt({
        categoryId: newCourt.categoryId,
        name: newCourt.name,
        location: newCourt.location || undefined,
        state: newCourt.state || 'Tamil Nadu',
      });
      // Reuse returns an existing row; never add a duplicate option.
      setCourts(prev => (prev.some(c => c.id === created.id) ? prev : [created, ...prev]));
      setForm(p => ({ ...p, courtId: created.id }));
      setShowNewCourt(false);
      setNewCourt({ name: '', location: '', state: 'Tamil Nadu', categoryId: '' });
      setError('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not add the court');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        caseType: form.caseType === 'Custom' ? form.customCaseType : form.caseType,
        feeStatus: form.feeReceived ? 'RECEIVED' : 'PENDING',
      };
      await casesAPI.update(id as string, payload);
      router.push(`/dashboard/cases/${id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update case');
      setSaving(false);
    }
  };

  const filteredClients = clients.filter(c =>
    c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
    (c.phone || '').includes(clientSearch)
  );

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;

  return (
    <div style={{ maxWidth: '860px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Edit Case</h1>
          <p className="page-subtitle">Update case details and court assignment</p>
        </div>
        <Link href={`/dashboard/cases/${id}`} className="btn btn-secondary">← Back to Case</Link>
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
          <div className="section-header"><h2>Case Information</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label required">Case Title</label>
              <input className="form-input" value={form.caseTitle} onChange={set('caseTitle')} required />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Case Number</label>
                <input className="form-input" value={form.caseNumber} onChange={set('caseNumber')} required />
              </div>
              <div className="form-group">
                <label className="form-label required">Case Type</label>
                <select className="form-select" value={form.caseType} onChange={set('caseType')}>
                  {CASE_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              {form.caseType === 'Custom' && (
                <div className="form-group">
                  <label className="form-label required">Custom Case Type</label>
                  <input className="form-input" value={form.customCaseType} onChange={set('customCaseType')} required />
                </div>
              )}
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">CNR Number</label>
                <input className="form-input" value={form.cnrNumber} onChange={set('cnrNumber')} />
              </div>
              <div className="form-group">
                <label className="form-label">Filing Number</label>
                <input className="form-input" value={form.filingNumber} onChange={set('filingNumber')} />
              </div>
              <div className="form-group">
                <label className="form-label">Filing Date</label>
                <input type="date" className="form-input" value={form.filingDate} onChange={set('filingDate')} />
              </div>
            </div>
          </div>
        </div>

        <div className="card mb-4">
          <div className="section-header">
            <h2>Court Assignment</h2>
            <div className="section-header-line" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowNewCourt(v => !v)}>
              + Add New Court
            </button>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Search Courts</label>
              <input className="form-input" placeholder="Court name or location..." value={courtSearch} onChange={e => setCourtSearch(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Court</label>
              <select className="form-select" value={form.courtId} onChange={set('courtId')}>
                <option value="">No Court</option>
                {categories.map((cat: any) => {
                  const inCategory = filteredCourts.filter((c: any) => c.categoryId === cat.id);
                  if (inCategory.length === 0) return null;
                  return (
                    <optgroup key={cat.id} label={cat.name}>
                      {inCategory.map((c: any) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.location ? ` — ${c.location}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <span className="form-hint">Existing courts are reused; no duplicate record is created.</span>
            </div>
            <div className="form-group">
              <label className="form-label">Next Hearing Date</label>
              <input type="date" className="form-input" value={form.nextHearingDate} onChange={set('nextHearingDate')} />
            </div>
          </div>

          {showNewCourt && (
            <div style={{ marginTop: '14px', padding: '12px', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius)', background: 'var(--bg-secondary)', display: 'grid', gap: '10px' }}>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label required">Court Type</label>
                  <select className="form-select" value={newCourt.categoryId} onChange={e => setNewCourt(p => ({ ...p, categoryId: e.target.value }))}>
                    <option value="">Select type</option>
                    {categories.map((cat: any) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label required">Court Name</label>
                  <input className="form-input" value={newCourt.name} onChange={e => setNewCourt(p => ({ ...p, name: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={newCourt.location} onChange={e => setNewCourt(p => ({ ...p, location: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <input className="form-input" value={newCourt.state} onChange={e => setNewCourt(p => ({ ...p, state: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowNewCourt(false)}>Cancel</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={createCourtInline}>Save &amp; Select</button>
              </div>
            </div>
          )}
        </div>

        <div className="card mb-4">
          <div className="section-header"><h2>Parties</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Petitioner Name</label>
                <input className="form-input" value={form.petitionerName} onChange={set('petitionerName')} required />
              </div>
              <div className="form-group">
                <label className="form-label">Opposite Party</label>
                <input className="form-input" value={form.respondentName} onChange={set('respondentName')} placeholder="Opposite party name" />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Opposite Party Advocate</label>
              <input className="form-input" value={form.oppositePartyAdvocate} onChange={set('oppositePartyAdvocate')} />
            </div>
          </div>
        </div>

        <div className="card mb-4">
          <div className="section-header">
            <h2>Primary Client</h2>
            <div className="section-header-line" />
            <Link href="/dashboard/clients/new" style={{ fontSize: '0.78rem', color: 'var(--gold-primary)' }}>
              + New Client
            </Link>
          </div>
          <p className="form-hint" style={{ marginBottom: '12px' }}>
            The client stays linked unless you explicitly choose a different one here.
          </p>
          <div className="search-wrapper" style={{ marginBottom: '12px' }}>
            <span className="search-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35" />
              </svg>
            </span>
            <input className="search-input" placeholder="Search clients..." value={clientSearch} onChange={e => setClientSearch(e.target.value)} />
          </div>
          {filteredClients.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              No clients found. <Link href="/dashboard/clients/new" style={{ color: 'var(--gold-primary)' }}>Add a client first</Link>.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
              {filteredClients.map((c: any) => {
                const selected = form.clientIds[0] === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => selectClient(c.id)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '10px 12px', borderRadius: 'var(--border-radius)',
                      border: `1px solid ${selected ? 'var(--gold-primary)' : 'var(--border-primary)'}`,
                      background: selected ? 'rgba(197,161,91,0.08)' : 'var(--bg-input)',
                      cursor: 'pointer', transition: 'var(--transition)'
                    }}
                  >
                    <div style={{
                      width: '28px', height: '28px', borderRadius: '50%',
                      background: selected ? 'var(--gold-primary)' : 'var(--border-primary)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: '0.75rem', fontWeight: 700, color: selected ? '#111' : 'var(--text-muted)',
                      flexShrink: 0
                    }}>
                      {c.name.charAt(0).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{c.phone}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card mb-4">
          <div className="section-header"><h2>Status, Priority &amp; Fee</h2><div className="section-header-line" /></div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Case Status</label>
              <select className="form-select" value={form.status} onChange={set('status')}>
                {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={set('priority')}>
                {PRIORITIES.map(p => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Fee Status</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.feeReceived} onChange={e => setForm(p => ({ ...p, feeReceived: e.target.checked }))} style={{ width: 18, height: 18, accentColor: 'var(--gold-primary)' }} />
                <span style={{ fontSize: '0.875rem' }}>Fee Received {form.feeReceived ? '(RECEIVED)' : '(PENDING)'}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="card mb-4">
          <div className="section-header"><h2>Description & Notes</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div className="form-group">
              <label className="form-label">Case Description</label>
              <textarea className="form-textarea" rows={3} value={form.description} onChange={set('description')} />
            </div>
            <div className="form-group">
              <label className="form-label">Private Notes</label>
              <textarea className="form-textarea" rows={2} value={form.notes} onChange={set('notes')} />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href={`/dashboard/cases/${id}`} className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
