'use client';

import { useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

const STATUSES = ['', 'CREATED', 'PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'REFUNDED'];

const statusClass = (status: string) => {
  switch (status) {
    case 'SUCCESSFUL': return 'badge badge-active';
    case 'FAILED': case 'CANCELLED': return 'badge badge-danger';
    case 'REFUNDED': return 'badge badge-info';
    case 'PENDING': case 'PROCESSING': case 'CREATED': return 'badge badge-pending';
    default: return 'badge';
  }
};

export default function AdminPaymentsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundVerified, setRefundVerified] = useState(false);
  const [busy, setBusy] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminPortalAPI.payments({
        search: search || undefined,
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load payments');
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
  }, [search, status, from, to]);

  const exportCsv = async () => {
    try {
      const blob = await adminPortalAPI.exportPayments({
        search: search || undefined,
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `advocate-desk-payments-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Payment report exported as CSV.');
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Export failed');
    }
  };

  const reconcile = async (row: any) => {
    setBusy(row.id);
    setError('');
    try {
      const result = await adminPortalAPI.reconcile(row.orderId);
      setNotice(`Reconciled with Razorpay — status: ${result.status}.`);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Reconciliation failed');
    } finally {
      setBusy('');
    }
  };

  const refund = async () => {
    if (!refundTarget) return;
    setBusy(refundTarget.id);
    setError('');
    try {
      await adminPortalAPI.refund(refundTarget.orderId, {
        reason: refundReason || 'Refunded by administrator',
        verified: refundVerified,
      });
      setRefundTarget(null);
      setRefundReason('');
      setRefundVerified(false);
      setNotice('Refund processed. Net revenue has been updated.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Refund failed');
    } finally {
      setBusy('');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Payment Management</h1>
          <p>Every payment is created and verified server-side. Closing checkout never marks a payment failed.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
          <button className="btn btn-primary" onClick={exportCsv}>Export CSV</button>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ maxWidth: 280 }} placeholder="Search order/payment ID or document…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="form-select" style={{ maxWidth: 180 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s || 'All statuses'}</option>)}
          </select>
          <input className="form-input" type="date" style={{ maxWidth: 165 }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input className="form-input" type="date" style={{ maxWidth: 165 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>

        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Created</th>
                <th>Advocate</th>
                <th>Template / Document</th>
                <th>Type</th>
                <th>Order / Payment ID</th>
                <th>Amount / Net</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{new Date(row.createdAt).toLocaleString('en-IN')}</td>
                  <td>
                    <div>{row.advocateName || '—'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>{row.advocateCode || ''}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.advocateEmail || ''}</div>
                  </td>
                  <td>
                    <div>{row.templateName || row.documentName || '—'}</div>
                    {row.templateNameTA && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>{row.templateNameTA}</div>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${row.templateType === 'CUSTOM' ? 'badge-info' : 'badge-active'}`}>
                      {row.templateType || '—'}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.72rem', fontFamily: 'monospace' }}>
                    <div>{row.orderId || '—'}</div>
                    <div style={{ color: 'var(--text-muted)' }}>{row.paymentId || '—'}</div>
                  </td>
                  <td>
                    <div>{row.amountLabel}</div>
                    {Number(row.refundedTotal || 0) > 0 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--status-danger)' }}>
                        Refunded {row.refundedTotalLabel}
                      </div>
                    )}
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Net {row.netAmountLabel}</div>
                  </td>
                  <td>
                    <span className={statusClass(row.status)}>{row.status}</span>
                    {row.failureReason && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--status-danger)', maxWidth: 180 }}>{row.failureReason}</div>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {['CREATED', 'PENDING', 'PROCESSING'].includes(row.status) && (
                        <button className="btn btn-ghost btn-sm" onClick={() => reconcile(row)} disabled={busy === row.id}>
                          {busy === row.id ? 'Checking…' : 'Reconcile'}
                        </button>
                      )}
                      {row.status === 'SUCCESSFUL' && (
                        <button className="btn btn-danger btn-sm" onClick={() => setRefundTarget(row)}>Refund</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No payments match these filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {refundTarget && (
        <div className="modal-overlay" onClick={() => setRefundTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Refund payment</h2></div>
            <div className="modal-body">
              <p>Refund {refundTarget.amountLabel} for “{refundTarget.documentName}”? The Razorpay payment will be refunded and the document download will be locked again.</p>
              <div className="form-group">
                <label className="form-label">Reason (optional, stored for audit)</label>
                <input className="form-input" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12 }}>
                <input
                  type="checkbox"
                  checked={refundVerified}
                  onChange={(e) => setRefundVerified(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span className="form-hint" style={{ margin: 0 }}>
                  I have verified this payment and the refund request. This action sends a real refund to Razorpay.
                </span>
              </label>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => { setRefundTarget(null); setRefundVerified(false); }}>Cancel</button>
              <button className="btn btn-danger" onClick={refund} disabled={busy === refundTarget.id || !refundVerified}>
                {busy === refundTarget.id ? 'Refunding…' : 'Process refund'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
