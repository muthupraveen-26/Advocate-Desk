'use client';

import { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, courtsAPI, clientsAPI } from '@/lib/api';

const CASE_TYPES = [
  'Civil Suit',
  'Criminal Case',
  'Bail Application',
  'Property Dispute',
  'Motor Accident Claim',
  'Family Court Case',
  'Maintenance Case',
  'Consumer Complaint',
  'Cheque Bounce Case',
  'Writ Petition',
  'Other',
];
const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'DISPOSED', label: 'Disposed' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'ON_HOLD', label: 'On Hold' },
];

export default function NewCasePage() {
  return (
    <Suspense fallback={<div className="loading-page"><div className="spinner" /></div>}>
      <NewCaseForm />
    </Suspense>
  );
}

function NewCaseForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialClientId = searchParams.get('clientId') || '';

  const [form, setForm] = useState({
    caseTitle: '',
    caseNumber: '',
    caseType: 'Civil Suit',
    courtId: '',
    filingDate: '',
    nextHearingDate: '',
    oppositeParty: '',
    description: '',
    status: 'ACTIVE',
    feeReceived: false,
    clientIds: initialClientId ? [initialClientId] : ([] as string[]),
  });
  const [courts, setCourts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [courtSearch, setCourtSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClient, setNewClient] = useState({ name: '', phone: '' });
  const [showNewCourt, setShowNewCourt] = useState(false);
  const [newCourt, setNewCourt] = useState({ name: '', location: '', state: 'Tamil Nadu', categoryId: '' });

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    const [cats, cts, cls] = await Promise.allSettled([
      courtsAPI.categories(),
      courtsAPI.courts(),
      clientsAPI.list({ limit: 100 }),
    ]);
    if (cats.status === 'fulfilled') setCategories(cats.value || []);
    if (cts.status === 'fulfilled') setCourts(cts.value || []);
    if (cls.status === 'fulfilled') setClients(cls.value?.data || []);
  };

  const set = (key: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  const filteredClients = clients.filter((c) =>
    String(c.name || '').toLowerCase().includes(clientSearch.toLowerCase()) ||
    String(c.phone || '').includes(clientSearch),
  );
  const filteredCourts = courts.filter((c) =>
    `${c.name} ${c.location || ''} ${c.district || ''}`.toLowerCase().includes(courtSearch.toLowerCase()),
  );
  const selectedClient = clients.find((c) => c.id === form.clientIds[0]);

  const createClientInline = async () => {
    if (!newClient.name.trim() || !newClient.phone.trim()) {
      setError('Enter the new client name and mobile number');
      return;
    }
    try {
      const created = await clientsAPI.create(newClient);
      setClients((prev) => [created, ...prev]);
      setForm((p) => ({ ...p, clientIds: [created.id] }));
      setShowNewClient(false);
      setNewClient({ name: '', phone: '' });
      setError('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not add the client');
    }
  };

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
      setCourts((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]));
      setForm((p) => ({ ...p, courtId: created.id }));
      setShowNewCourt(false);
      setNewCourt({ name: '', location: '', state: 'Tamil Nadu', categoryId: '' });
      setError('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not add the court');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientIds.length) {
      setError('Select an existing client first');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await casesAPI.create({
        caseTitle: form.caseTitle,
        caseNumber: form.caseNumber,
        caseType: form.caseType,
        courtId: form.courtId || undefined,
        filingDate: form.filingDate || undefined,
        nextHearingDate: form.nextHearingDate || undefined,
        respondentName: form.oppositeParty || 'Opposite Party',
        petitionerName: selectedClient?.name || undefined,
        description: form.description || undefined,
        status: form.status,
        feeStatus: form.feeReceived ? 'RECEIVED' : 'PENDING',
        clientIds: form.clientIds,
      });
      router.push(`/dashboard/cases/${created.id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create case');
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '860px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Add Case</h1>
          <p className="page-subtitle">Select an existing client, then enter only the case details.</p>
        </div>
        <Link href="/dashboard/cases" className="btn btn-secondary">← Back to Cases</Link>
      </div>

      {error && (
        <div style={{ background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)', borderRadius: 'var(--border-radius)', padding: '12px 16px', marginBottom: '20px', color: 'var(--status-danger)', fontSize: '0.875rem' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="card mb-4">
          <div className="section-header">
            <h2>1. Select Client</h2>
            <div className="section-header-line" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowNewClient((v) => !v)}>
              + New Client
            </button>
          </div>

          {selectedClient ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px 14px', border: '1px solid var(--gold-primary)', background: 'rgba(197,161,91,0.08)', borderRadius: 'var(--border-radius)' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{selectedClient.name}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{selectedClient.phone}</div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((p) => ({ ...p, clientIds: [] }))}>
                Change
              </button>
            </div>
          ) : (
            <>
              <div className="search-wrapper" style={{ marginBottom: '10px' }}>
                <span className="search-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                </span>
                <input className="search-input" placeholder="Search your clients by name or mobile..." value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} />
              </div>
              <div className="form-hint" style={{ marginBottom: '10px' }}>
                Search clients by name or mobile. Selecting an existing client reuses that record — no re-entry needed.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                {filteredClients.map((c: any) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, clientIds: [c.id] }))}
                    style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: 'var(--border-radius)', border: '1px solid var(--border-primary)', background: 'var(--bg-input)', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--text-primary)' }}
                  >
                    <span style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--border-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 700, flexShrink: 0 }}>{c.name?.charAt(0)?.toUpperCase()}</span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                      <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)' }}>{c.phone}</span>
                    </span>
                  </button>
                ))}
                {filteredClients.length === 0 && (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    No clients found. Use <strong>+ New Client</strong> above.
                  </p>
                )}
              </div>
            </>
          )}

          {showNewClient && (
            <div style={{ marginTop: '14px', padding: '12px', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius)', background: 'var(--bg-secondary)' }}>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label required">Name</label>
                  <input className="form-input" value={newClient.name} onChange={(e) => setNewClient((p) => ({ ...p, name: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label required">Mobile</label>
                  <input className="form-input" value={newClient.phone} onChange={(e) => setNewClient((p) => ({ ...p, phone: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowNewClient(false)}>Cancel</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={createClientInline}>Save &amp; Select</button>
              </div>
            </div>
          )}
        </div>

        <div className="card mb-4">
          <div className="section-header"><h2>2. Case Information</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label required">Case Title</label>
              <input className="form-input" placeholder="e.g. Rajan Kumar vs State of Tamil Nadu" value={form.caseTitle} onChange={set('caseTitle')} required />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Case Number</label>
                <input className="form-input" placeholder="e.g. O.S. 125/2026" value={form.caseNumber} onChange={set('caseNumber')} required />
              </div>
              <div className="form-group">
                <label className="form-label required">Case Type</label>
                <select className="form-select" value={form.caseType} onChange={set('caseType')}>
                  {CASE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Filing Date</label>
                <input type="date" className="form-input" value={form.filingDate} onChange={set('filingDate')} />
              </div>
              <div className="form-group">
                <label className="form-label">Next Hearing Date</label>
                <input type="date" className="form-input" value={form.nextHearingDate} onChange={set('nextHearingDate')} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Opposite Party</label>
              <input className="form-input" placeholder="Opposite party name (optional)" value={form.oppositeParty} onChange={set('oppositeParty')} />
            </div>
            <div className="form-group">
              <label className="form-label">Case Description</label>
              <textarea className="form-textarea" rows={3} value={form.description} onChange={set('description')} placeholder="Optional" />
            </div>
          </div>
        </div>

        <div className="card mb-4">
          <div className="section-header">
            <h2>3. Court</h2>
            <div className="section-header-line" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowNewCourt((v) => !v)}>
              + Add New Court
            </button>
          </div>
          <div className="form-group">
            <label className="form-label">Search Courts</label>
            <input className="form-input" placeholder="Type a court name or location..." value={courtSearch} onChange={(e) => setCourtSearch(e.target.value)} />
          </div>
          <div className="form-group" style={{ marginTop: '10px' }}>
            <label className="form-label">Court</label>
            <select className="form-select" value={form.courtId} onChange={set('courtId')}>
              <option value="">No Court</option>
              {filteredCourts.map((court: any) => (
                <option key={court.id} value={court.id}>
                  {court.name}{court.location ? ` — ${court.location}` : ''} ({court.category?.name})
                </option>
              ))}
            </select>
            <span className="form-hint">Selecting an existing court reuses that record; no duplicate is created.</span>
          </div>

          {showNewCourt && (
            <div style={{ marginTop: '14px', padding: '12px', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius)', background: 'var(--bg-secondary)', display: 'grid', gap: '10px' }}>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label required">Court Type</label>
                  <select className="form-select" value={newCourt.categoryId} onChange={(e) => setNewCourt((p) => ({ ...p, categoryId: e.target.value }))}>
                    <option value="">Select type</option>
                    {categories.map((cat: any) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label required">Court Name</label>
                  <input className="form-input" value={newCourt.name} onChange={(e) => setNewCourt((p) => ({ ...p, name: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={newCourt.location} onChange={(e) => setNewCourt((p) => ({ ...p, location: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <input className="form-input" value={newCourt.state} onChange={(e) => setNewCourt((p) => ({ ...p, state: e.target.value }))} />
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
          <div className="section-header"><h2>4. Status &amp; Fee</h2><div className="section-header-line" /></div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Case Status</label>
              <select className="form-select" value={form.status} onChange={set('status')}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Fee Status</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={form.feeReceived} onChange={(e) => setForm((p) => ({ ...p, feeReceived: e.target.checked }))} style={{ width: 18, height: 18, accentColor: 'var(--gold-primary)' }} />
                <span style={{ fontSize: '0.875rem' }}>Fee Received {form.feeReceived ? '(RECEIVED)' : '(PENDING)'}</span>
              </label>
              <span className="form-hint">Status only — no amount or accounting.</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href="/dashboard/cases" className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Create Case'}
          </button>
        </div>
      </form>
    </div>
  );
}
