'use client';

import { useCallback, useEffect, useState } from 'react';
import { refundsAPI } from '@/lib/api';

const STATUSES = ['', 'REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'PROCESSED', 'FAILED', 'REJECTED'];

const badge = (status: string) => {
  switch (status) {
    case 'PROCESSED':
      return 'badge badge-active';
    case 'REJECTED':
    case 'FAILED':
      return 'badge badge-danger';
    case 'APPROVED':
    case 'PROCESSING':
      return 'badge badge-info';
    default:
      return 'badge badge-pending';
  }
};

export default function AdminRefundsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState<any>(null);
  const [note, setNote] = useState('');
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, summary] = await Promise.all([
        refundsAPI.adminList({
          status: status || undefined,
          search: search || undefined,
        }),
        refundsAPI.adminStats(),
      ]);
      setRows(Array.isArray(list) ? list : []);
      setStats(summary);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load refund requests.');
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const review = async (row: any, action: 'REVIEW' | 'REJECT') => {
    setBusy(true);
    setError('');
    try {
      await refundsAPI.review(row.id, {
        action,
        adminNote: note || undefined,
      });
      setNotice(action === 'REJECT' ? 'Refund request rejected.' : 'Refund request marked under review.');
      setActive(null);
      setNote('');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Review action failed.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!active || !verified) return;
    setBusy(true);
    setError('');
    try {
      const result = await refundsAPI.approve(active.id, {
        verified: true,
        adminNote: note || undefined,
      });
      setNotice(
        result?.status === 'PROCESSED'
          ? 'Refund processed by Razorpay and the purchase entitlement updated.'
          : 'Refund approved. Razorpay is processing it; the purchase stays unchanged until confirmation.',
      );
      setActive(null);
      setNote('');
      setVerified(false);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Refund could not be processed.');
    } finally {
      setBusy(false);
    }
  };

  const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Refund Management</h1>
          <p>
            Verify the payment, review the request, then approve. A refund is only initiated at Razorpay after
            the server-side verification checkbox is confirmed.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>
          Refresh
        </button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && (
        <div className="form-hint" style={{ color: 'var(--status-success)' }}>
          {notice}
        </div>
      )}

      {stats && (
        <div className="stats-grid" style={{ marginBottom: 18 }}>
          <div className="stat-card">
            <div className="stat-label">Needs attention</div>
            <div className="stat-value">{stats.needsAttention}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Processing</div>
            <div className="stat-value">{stats.processing}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Processed</div>
            <div className="stat-value">{stats.processed}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Refunded amount</div>
            <div className="stat-value">{stats.processedAmountLabel || money(stats.processedAmount)}</div>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="form-input"
            style={{ maxWidth: 300 }}
            placeholder="Search advocate, code, order or payment ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="form-select" style={{ maxWidth: 190 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s || 'All statuses'}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Requested</th>
                <th>Advocate</th>
                <th>Purchase</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Gateway</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                    {new Date(row.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td>
                    <div>{row.advocateName || '—'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>
                      {row.advocateCode || 'No Advocate ID'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{row.advocateEmail}</div>
                  </td>
                  <td>
                    <div>{row.templateName}</div>
                    {row.templateNameTA && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>{row.templateNameTA}</div>
                    )}
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      {row.templateType || '—'} · Order {row.orderId}
                    </div>
                  </td>
                  <td>
                    <strong>{row.requestedAmountLabel || money(row.requestedAmount)}</strong>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      of {row.originalPaymentAmountLabel || money(row.originalPaymentAmount)}
                    </div>
                  </td>
                  <td>
                    <span className={badge(row.status)}>{row.status}</span>
                    {row.failureReason && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--status-danger)', maxWidth: 200 }}>
                        {row.failureReason}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: '0.7rem', fontFamily: 'monospace' }}>
                    <div>Pay: {row.paymentId || '—'}</div>
                    <div>Refund: {row.razorpayRefundId || '—'}</div>
                    <div>{row.refundGatewayStatus || ''}</div>
                  </td>
                  <td>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setActive(row);
                        setNote(row.adminNote || '');
                        setVerified(false);
                      }}
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No refund requests match these filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {active && (
        <div className="modal-overlay" onClick={() => setActive(null)}>
          <div className="modal" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Refund request — {active.advocateName}</h2>
              <button className="modal-close" onClick={() => setActive(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'grid', gap: 8, fontSize: '0.85rem', marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Purchase</span>
                  <strong style={{ textAlign: 'right' }}>{active.templateName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Requested amount</span>
                  <strong>{active.requestedAmountLabel || money(active.requestedAmount)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Payment status</span>
                  <span>{active.paymentStatus}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Razorpay payment</span>
                  <span style={{ fontFamily: 'monospace' }}>{active.paymentId || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Reason</span>
                  <span style={{ textAlign: 'right' }}>{active.reason}</span>
                </div>
                {active.explanation && (
                  <div>
                    <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>Advocate explanation</div>
                    <p style={{ margin: 0 }}>{active.explanation}</p>
                  </div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Internal / advocate-visible note</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(active.status) && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.82rem' }}>
                  <input
                    type="checkbox"
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    I have verified this payment in Razorpay and confirm that this refund request is valid. This
                    action initiates a real refund and cannot be undone.
                  </span>
                </label>
              )}
            </div>
            <div className="modal-actions" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['REQUESTED', 'UNDER_REVIEW'].includes(active.status) && (
                  <button className="btn btn-secondary" onClick={() => review(active, 'REVIEW')} disabled={busy}>
                    Mark under review
                  </button>
                )}
                {['REQUESTED', 'UNDER_REVIEW'].includes(active.status) && (
                  <button className="btn btn-danger" onClick={() => review(active, 'REJECT')} disabled={busy}>
                    Reject
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary" onClick={() => setActive(null)}>
                  Close
                </button>
                {['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(active.status) && (
                  <button className="btn btn-primary" onClick={approve} disabled={busy || !verified}>
                    {busy ? 'Processing…' : 'Approve & refund via Razorpay'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
