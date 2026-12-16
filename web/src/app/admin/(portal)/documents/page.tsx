'use client';

import { useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

export default function AdminDocumentsPage() {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await adminPortalAPI.documents({
        search: search || undefined,
        paymentStatus: paymentStatus || undefined,
        includeDeleted: includeDeleted ? 'true' : undefined,
      });
      setDocuments(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load documents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, paymentStatus, includeDeleted]);

  const doDelete = async () => {
    if (!confirmDelete) return;
    try {
      await adminPortalAPI.deleteDocument(confirmDelete.id);
      setConfirmDelete(null);
      setNotice('Document soft-deleted. Payment and audit records were preserved.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete the document');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Document Administration</h1>
          <p>Administrative metadata only. Private working-copy titles and contents are never exposed to administrators.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input className="form-input" style={{ maxWidth: 300 }} placeholder="Search advocate name or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="form-select" style={{ maxWidth: 190 }} value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)}>
            <option value="">All payment states</option>
            <option value="PAID">Paid</option>
            <option value="UNPAID">Unpaid</option>
            <option value="REFUNDED">Refunded</option>
          </select>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.82rem' }}>
            <input type="checkbox" checked={includeDeleted} onChange={(e) => setIncludeDeleted(e.target.checked)} />
            Include deleted
          </label>
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Advocate</th>
                <th>Source template</th>
                <th>Payment</th>
                <th>Downloads</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((row) => (
                <tr key={row.id} style={{ opacity: row.deletedAt ? 0.55 : 1 }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>Private working copy</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {row.deletedAt ? 'Deleted ' : ''}{row.type} · {row.status}
                    </div>
                  </td>
                  <td>
                    <div>{row.advocate?.name || '—'}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{row.advocate?.email || ''}</div>
                  </td>
                  <td>{row.sourceTemplate?.name || '—'}<div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.sourceTemplate?.authorType || ''}</div></td>
                  <td>
                    <span className={`badge ${row.paymentStatus === 'PAID' ? 'badge-active' : row.paymentStatus === 'REFUNDED' ? 'badge-info' : 'badge-pending'}`}>
                      {row.paymentStatus}
                    </span>
                  </td>
                  <td>{row.downloadCount}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{new Date(row.updatedAt).toLocaleString('en-IN')}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {!row.deletedAt && (
                        <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(row)}>Archive</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!documents.length && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No documents found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmDelete && (
        <div className="modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Archive document?</h2></div>
            <div className="modal-body">
              <p>Archive this advocate's private working copy? The original template and all paid transaction records are retained. Document contents are never visible to administrators.</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={doDelete}>Archive document</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
