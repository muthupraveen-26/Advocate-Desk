'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { clientsAPI } from '@/lib/api';

export default function ClientDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [client, setClient] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingFee, setSavingFee] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { load(); }, [id]);

  const load = async () => {
    setLoading(true);
    try {
      setClient(await clientsAPI.get(id as string));
    } catch {
      setClient(null);
    }
    setLoading(false);
  };

  const setFee = async (received: boolean) => {
    setSavingFee(true);
    setError('');
    try {
      const updated = await clientsAPI.update(id as string, {
        feeStatus: received ? 'RECEIVED' : 'PENDING',
      });
      setClient((prev: any) => ({ ...prev, feeStatus: updated.feeStatus }));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not update fee status');
    }
    setSavingFee(false);
  };

  const archive = async () => {
    if (!confirm('Archive this client? Linked cases, tasks and history are preserved.')) return;
    try {
      await clientsAPI.delete(id as string);
      router.push('/dashboard/clients');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Could not archive this client');
    }
  };

  const fmt = (d: string) => !d ? '—' : new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
  const cases = (client?.clientCases || []).map((cc: any) => cc.case);

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;
  if (!client) return <div className="empty-state"><h3>Client not found</h3><Link href="/dashboard/clients" className="btn btn-primary">Back</Link></div>;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '56px', height: '56px', borderRadius: '50%', flexShrink: 0, background: 'linear-gradient(135deg, rgba(197,161,91,0.3), rgba(197,161,91,0.1))', border: '2px solid var(--gold-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.3rem', fontWeight: 700, color: 'var(--gold-primary)' }}>
            {client.name?.charAt(0)?.toUpperCase()}
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              <Link href="/dashboard/clients" style={{ color: 'var(--text-muted)' }}>← Clients</Link>
            </div>
            <h1 className="page-title" style={{ fontSize: '1.25rem', marginTop: '4px' }}>{client.name}</h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{client.phone}{client.email ? ` · ${client.email}` : ''} · Added {fmt(client.createdAt)}</div>
          </div>
        </div>
        <div className="page-actions">
          <Link href={`/dashboard/clients/${id}/edit`} className="btn btn-secondary">Edit</Link>
          <Link href={`/dashboard/cases/new?clientId=${id}`} className="btn btn-primary">+ Add Case</Link>
        </div>
      </div>

      {error && <div style={{ background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)', borderRadius: 'var(--border-radius)', padding: '12px 16px', marginBottom: '20px', color: 'var(--status-danger)', fontSize: '0.875rem' }}>{error}</div>}

      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '20px' }}>
        <div className="stat-card">
          <div className="stat-card-label">Linked Cases</div>
          <div className="stat-card-value">{cases.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Fee Status</div>
          <div className={`stat-card-value ${client.feeStatus === 'RECEIVED' ? 'success' : 'danger'}`} style={{ fontSize: '1.1rem' }}>
            {client.feeStatus === 'RECEIVED' ? 'Received' : 'Pending'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-label">Open Tasks</div>
          <div className="stat-card-value">{(client.tasks || []).filter((t: any) => t.status !== 'COMPLETED').length}</div>
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <div className="section-header"><h2>Contact Details</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '12px' }}>
            {[
              { label: 'Mobile', value: client.phone },
              { label: 'Email', value: client.email },
              { label: 'Address', value: client.address },
            ].map((r) => r.value && (
              <div key={r.label} style={{ display: 'flex', gap: '16px' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', minWidth: '80px', flexShrink: 0, textTransform: 'uppercase', fontWeight: 600, paddingTop: '2px' }}>{r.label}</span>
                <span style={{ fontSize: '0.875rem', color: 'var(--text-primary)' }}>{r.value}</span>
              </div>
            ))}
          </div>

          <div style={{ marginTop: '18px', padding: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={client.feeStatus === 'RECEIVED'}
                  disabled={savingFee}
                  onChange={(e) => setFee(e.target.checked)}
                  style={{ width: 18, height: 18, accentColor: 'var(--gold-primary)' }}
                />
                Fee Received
              </label>
              <span className={`badge ${client.feeStatus === 'RECEIVED' ? 'badge-active' : 'badge-pending'}`}>
                {client.feeStatus === 'RECEIVED' ? 'RECEIVED' : 'PENDING'}
              </span>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>
              Simple status only — no amount, ledger or accounting is required.
            </p>
          </div>

          {client.notes && (
            <div style={{ marginTop: '16px', padding: '12px', background: 'rgba(197,161,91,0.05)', border: '1px solid var(--gold-border)', borderRadius: 'var(--border-radius)' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600, marginBottom: '6px' }}>Notes</div>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>{client.notes}</p>
            </div>
          )}

          <div style={{ marginTop: '18px', display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-ghost btn-sm" onClick={archive} style={{ color: 'var(--status-danger)' }}>Archive Client</button>
          </div>
        </div>

        <div className="card">
          <div className="section-header">
            <h2>Cases</h2>
            <div className="section-header-line" />
            <Link href={`/dashboard/cases/new?clientId=${id}`} style={{ fontSize: '0.78rem', color: 'var(--gold-primary)' }}>+ Add Case</Link>
          </div>
          {cases.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 0' }}>
              <h3 style={{ fontSize: '0.95rem' }}>No cases linked</h3>
              <p style={{ fontSize: '0.8rem' }}>This client can exist without a case. Add one whenever you are ready.</p>
              <Link href={`/dashboard/cases/new?clientId=${id}`} className="btn btn-primary" style={{ marginTop: '10px' }}>Add First Case</Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {cases.map((c: any) => (
                <Link key={c.id} href={`/dashboard/cases/${c.id}`} style={{ textDecoration: 'none' }}>
                  <div style={{ padding: '11px 12px', border: '1px solid var(--border-primary)', borderRadius: 'var(--border-radius)', background: 'var(--bg-input)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                      <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>{c.caseNumber} · {c.caseTitle}</span>
                      <span className={`badge ${c.feeStatus === 'RECEIVED' ? 'badge-active' : 'badge-pending'}`}>{c.feeStatus === 'RECEIVED' ? 'Fee received' : 'Fee pending'}</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {c.court?.name || 'No court'} · Next hearing {fmt(c.nextHearingDate)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
