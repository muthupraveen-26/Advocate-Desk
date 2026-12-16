'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { casesAPI, courtsAPI } from '@/lib/api';
import { formatPracticeDate } from '@/lib/datetime';
import { useAppStore } from '@/lib/store';
import { useTranslation } from '@/lib/translations';

const STATUSES = ['All', 'ACTIVE', 'PENDING', 'DISPOSED', 'CLOSED', 'ON_HOLD'];

export default function CasesPage() {
  const { language } = useAppStore();
  const { t } = useTranslation(language as 'en' | 'ta');
  const [cases, setCases] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [courtId, setCourtId] = useState('');
  const [courts, setCourts] = useState<any[]>([]);
  const [page, setPage] = useState(1);

  useEffect(() => { loadCourts(); }, []);

  useEffect(() => {
    const timer = setTimeout(() => loadCases(), 300);
    return () => clearTimeout(timer);
  }, [search, status, courtId, page]);

  const loadCourts = async () => {
    try {
      const data = await courtsAPI.courts();
      setCourts(data || []);
    } catch {}
  };

  const loadCases = async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: 20 };
      if (search) params.search = search;
      if (status !== 'All') params.status = status;
      if (courtId) params.courtId = courtId;
      const data = await casesAPI.list(params);
      setCases(data.data || []);
      setMeta(data.meta || {});
    } catch {}
    setLoading(false);
  };

  const fmtDate = (d: string) => formatPracticeDate(d);

  const statusBadge = (s: string) => {
    const map: any = {
      ACTIVE: 'badge-active', PENDING: 'badge-pending',
      DISPOSED: 'badge-disposed', CLOSED: 'badge-closed',
      TRANSFERRED: 'badge-info', STAYED: 'badge-info', ARCHIVED: 'badge-disposed'
    };
    return map[s] || 'badge-info';
  };

  const priorityColor = (p: string) => ({
    HIGH: 'var(--status-warning)', URGENT: 'var(--status-danger)',
    MEDIUM: 'var(--gold-primary)', LOW: 'var(--status-info)'
  }[p] || 'var(--text-muted)');

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.cases.title}</h1>
          <p className="page-subtitle">{meta.total || 0} cases total</p>
        </div>
        <div className="page-actions">
          <Link href="/dashboard/cases/new" className="btn btn-primary">
            <PlusIcon /> {t.cases.addCase}
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="card mb-4" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-wrapper" style={{ flex: 1, minWidth: '200px' }}>
            <span className="search-icon"><SearchIcon /></span>
            <input
              className="search-input"
              placeholder="Search case number, title, client..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
            />
          </div>

          <select
            className="form-select"
            style={{ width: 'auto' }}
            value={status}
            onChange={e => { setStatus(e.target.value); setPage(1); }}
          >
            {STATUSES.map(s => <option key={s} value={s}>{s === 'All' ? 'All Statuses' : s}</option>)}
          </select>

          <select
            className="form-select"
            style={{ width: 'auto' }}
            value={courtId}
            onChange={e => { setCourtId(e.target.value); setPage(1); }}
          >
            <option value="">All Courts</option>
            {courts.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      {/* Cases Table */}
      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : cases.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon"><FolderIcon /></div>
            <h3>No cases found</h3>
            <p>
              {search ? `No results for "${search}"` : 'Start by adding your first case'}
            </p>
            <Link href="/dashboard/cases/new" className="btn btn-primary" style={{ marginTop: '12px' }}>
              <PlusIcon /> Add New Case
            </Link>
          </div>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Case</th>
                <th>Type</th>
                <th>Court</th>
                <th>Petitioner vs Respondent</th>
                <th>Status</th>
                <th>Next Hearing</th>
                <th>Priority</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c: any) => (
                <tr key={c.id} onClick={() => window.location.href = `/dashboard/cases/${c.id}`}>
                  <td>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.875rem' }}>
                        {c.caseNumber}
                      </div>
                      <div className="truncate" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px', maxWidth: '180px' }}>
                        {c.caseTitle}
                      </div>
                      <span className={`badge ${c.feeStatus === 'RECEIVED' ? 'badge-active' : 'badge-pending'}`} style={{ fontSize: '0.6rem', marginTop: '4px' }}>
                        Fee {c.feeStatus === 'RECEIVED' ? 'received' : 'pending'}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-gold">{c.caseType}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: '0.8rem' }}>
                      {c.court?.category?.name || '—'}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {c.court?.name || ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>{c.petitionerName}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>vs {c.respondentName}</div>
                  </td>
                  <td>
                    <span className={`badge ${statusBadge(c.status)}`}>
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <span style={{
                      fontSize: '0.82rem',
                      color: c.nextHearingDate ? 'var(--gold-primary)' : 'var(--text-muted)',
                      fontWeight: c.nextHearingDate ? 500 : 400
                    }}>
                      {fmtDate(c.nextHearingDate)}
                    </span>
                  </td>
                  <td>
                    <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: priorityColor(c.priority) }} />
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <Link href={`/dashboard/cases/${c.id}`} className="btn btn-ghost btn-sm">
                      Open →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {meta.totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '20px' }}>
          <button className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
            ← Previous
          </button>
          <span style={{ padding: '6px 14px', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Page {page} of {meta.totalPages}
          </span>
          <button className="btn btn-secondary btn-sm" disabled={page === meta.totalPages} onClick={() => setPage(p => p + 1)}>
            Next →
          </button>
        </div>
      )}
    </div>
  );
}

const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
  </svg>
);
const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
  </svg>
);
const FolderIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
  </svg>
);
