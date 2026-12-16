'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { clientsAPI } from '@/lib/api';

export default function ClientsPage() {
  const [clients, setClients] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [search, page]);

  const load = async () => {
    setLoading(true);
    try {
      const data = await clientsAPI.list({ search, page, limit: 20 });
      setClients(data.data || []);
      setMeta(data.meta || {});
    } catch {}
    setLoading(false);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Clients</h1>
          <p className="page-subtitle">{meta.total || 0} total clients</p>
        </div>
        <Link href="/dashboard/clients/new" className="btn btn-primary"><PlusIcon /> Add Client</Link>
      </div>

      {/* Search */}
      <div className="card mb-4" style={{ padding: '14px 20px' }}>
        <div className="search-wrapper">
          <span className="search-icon"><SearchSvg /></span>
          <input className="search-input" placeholder="Search by name, phone, email..."
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : clients.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon"><PersonIcon /></div>
            <h3>No clients found</h3>
            <p>{search ? `No results for "${search}"` : 'Add your first client to get started'}</p>
            <Link href="/dashboard/clients/new" className="btn btn-primary" style={{ marginTop: '12px' }}>
              Add Client
            </Link>
          </div>
        </div>
      ) : (
        <div className="cards-grid">
          {clients.map((c: any) => (
            <Link key={c.id} href={`/dashboard/clients/${c.id}`} style={{ textDecoration: 'none' }}>
              <div className="card" style={{ cursor: 'pointer', height: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                  <div style={{
                    width: '44px', height: '44px', borderRadius: '50%', flexShrink: 0,
                    background: 'linear-gradient(135deg, rgba(197,161,91,0.25), rgba(197,161,91,0.1))',
                    border: '1px solid var(--gold-border)', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: '1rem', fontWeight: 700, color: 'var(--gold-primary)'
                  }}>
                    {c.name?.charAt(0)?.toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{c.name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>{c.phone}</div>
                    {c.email && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{c.email}</div>}
                  </div>
                </div>
                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-secondary)', display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{c._count?.clientCases || 0}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Cases</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className={`badge ${c.feeStatus === 'RECEIVED' ? 'badge-active' : 'badge-pending'}`}>
                      Fee {c.feeStatus === 'RECEIVED' ? 'received' : 'pending'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    Added {new Date(c.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {meta.totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '20px' }}>
          <button className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span style={{ padding: '6px 14px', fontSize: '0.875rem', color: 'var(--text-muted)' }}>Page {page} of {meta.totalPages}</span>
          <button className="btn btn-secondary btn-sm" disabled={page === meta.totalPages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  );
}

const PlusIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>;
const SearchSvg = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>;
const PersonIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
