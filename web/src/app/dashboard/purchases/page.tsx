'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { documentsAPI, documentPaymentsAPI, refundsAPI } from '@/lib/api';

type Filter = 'ALL' | 'ADMIN' | 'CUSTOM' | 'SUCCESSFUL' | 'PENDING' | 'FAILED' | 'REFUNDED';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'ADMIN', label: 'Admin Templates' },
  { key: 'CUSTOM', label: 'Custom Templates' },
  { key: 'SUCCESSFUL', label: 'Successful' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'FAILED', label: 'Failed' },
  { key: 'REFUNDED', label: 'Refunded' },
];

const STATUS_BADGE: Record<string, string> = {
  SUCCESSFUL: 'badge badge-success',
  PENDING: 'badge badge-warning',
  PROCESSING: 'badge badge-warning',
  CREATED: 'badge badge-warning',
  FAILED: 'badge badge-danger',
  CANCELLED: 'badge badge-danger',
  REFUNDED: 'badge badge-info',
};

const REFUND_BADGE: Record<string, string> = {
  REQUESTED: 'badge badge-warning',
  UNDER_REVIEW: 'badge badge-warning',
  APPROVED: 'badge badge-info',
  PROCESSING: 'badge badge-info',
  PROCESSED: 'badge badge-success',
  FAILED: 'badge badge-danger',
  REJECTED: 'badge badge-danger',
};

export default function PurchasesPage() {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundExplanation, setRefundExplanation] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params: any = {};
      if (filter === 'ADMIN' || filter === 'CUSTOM') params.templateType = filter;
      else if (filter !== 'ALL') params.status = filter === 'PENDING' ? 'PENDING' : filter;
      if (search.trim()) params.search = search.trim();

      const [history, mine] = await Promise.all([
        documentPaymentsAPI.history(params),
        refundsAPI.mine().catch(() => []),
      ]);
      const list = Array.isArray(history) ? history : [];
      if (filter === 'PENDING') {
        // The API filter is exact; include the other in-flight states too.
        const pending = await documentPaymentsAPI.history({ ...params, status: 'PROCESSING' });
        const created = await documentPaymentsAPI.history({ ...params, status: 'CREATED' });
        const seen = new Set(list.map((r: any) => r.id));
        for (const extra of [...(pending || []), ...(created || [])]) {
          if (!seen.has(extra.id)) {
            seen.add(extra.id);
            list.push(extra);
          }
        }
      }
      setRows(list);
      setRefunds(Array.isArray(mine) ? mine : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load purchases.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [filter, search]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const refundByPayment = useMemo(() => {
    const map = new Map<string, any>();
    for (const request of refunds) map.set(request.paymentRecordId, request);
    return map;
  }, [refunds]);

  const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;
  const fmtDate = (value?: string) =>
    value
      ? new Date(value).toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';

  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const download = async (row: any, format: 'docx' | 'pdf') => {
    try {
      const blob =
        format === 'pdf'
          ? await documentsAPI.downloadPdf(row.documentId)
          : await documentsAPI.download(row.documentId, 'docx');
      const safe = (row.templateName || row.documentName || 'purchase').replace(/[^A-Za-z0-9_-]+/g, '_');
      saveBlob(blob, `${safe}.${format}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Download failed.');
    }
  };

  const openRefund = (row: any) => {
    setRefundTarget(row);
    setRefundAmount(String((Number(row.amount) - Number(row.refundedTotal || 0)) / 100));
    setRefundReason('');
    setRefundExplanation('');
  };

  const submitRefund = async () => {
    if (!refundTarget) return;
    setSubmitting(true);
    setError('');
    try {
      await refundsAPI.create({
        paymentRecordId: refundTarget.id,
        amount: Math.round(Number(refundAmount) * 100),
        reason: refundReason,
        explanation: refundExplanation || undefined,
      });
      setRefundTarget(null);
      setNotice('Refund request submitted. You will be notified after review.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not submit the refund request.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPaid = rows
    .filter((r) => r.status === 'SUCCESSFUL' || r.status === 'REFUNDED')
    .reduce((sum, r) => sum + Number(r.amount || 0) - Number(r.refundedTotal || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Purchases</h1>
          <p className="page-subtitle">
            Every verified payment, Razorpay reference, refund request and secure download in one place
          </p>
        </div>
      </div>

      <div className="stats-grid" style={{ marginBottom: 18 }}>
        <div className="stat-card">
          <div className="stat-label">Purchases</div>
          <div className="stat-value">{rows.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Net paid</div>
          <div className="stat-value">{money(totalPaid)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Refund requests</div>
          <div className="stat-value">{refunds.length}</div>
        </div>
      </div>

      <div className="card mb-4" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 }}>
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`btn ${filter === item.key ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <input
            className="form-input"
            style={{ maxWidth: 280 }}
            placeholder="Search template, order or Razorpay ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <div className="card" style={{ padding: 12, marginBottom: 14, color: 'var(--status-danger)' }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="card" style={{ padding: 12, marginBottom: 14, color: 'var(--status-success)' }}>
          {notice}
        </div>
      )}

      {loading ? (
        <div className="loading-page">
          <div className="spinner" />
        </div>
      ) : rows.length === 0 ? (
        <div className="card">
          <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: 12 }}>🧾</div>
            <h3>No purchases match this filter</h3>
            <p style={{ color: 'var(--text-muted)' }}>
              Paid document downloads and their receipts appear here after Razorpay confirms the payment.
            </p>
          </div>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Template / Document</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Razorpay IDs &amp; Order</th>
                <th>Dates</th>
                <th>Refund</th>
                <th style={{ textAlign: 'right' }}>Download</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const request = refundByPayment.get(row.id) || row.refundRequest || null;
                const canRequestRefund =
                  row.status === 'SUCCESSFUL' &&
                  Number(row.amount) - Number(row.refundedTotal || 0) > 0 &&
                  !request;
                return (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.templateName || row.documentName || 'Legal template'}</strong>
                      {row.templateNameTA && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--gold-primary)' }}>
                          {row.templateNameTA}
                        </div>
                      )}
                      {row.documentName && row.documentName !== row.templateName && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          Document: {row.documentName}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${row.templateType === 'CUSTOM' ? 'badge-info' : 'badge-success'}`}>
                        {row.templateType === 'CUSTOM' ? 'CUSTOM' : row.templateType === 'ADMIN' ? 'ADMIN' : '—'}
                      </span>
                    </td>
                    <td>
                      <strong style={{ color: 'var(--gold-shine)' }}>{row.amountLabel || money(row.amount)}</strong>
                      {Number(row.refundedTotal || 0) > 0 && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--status-danger)' }}>
                          Refunded {row.refundedTotalLabel || money(row.refundedTotal)}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={STATUS_BADGE[row.status] || 'badge badge-warning'}>{row.status}</span>
                      {row.failureReason && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', maxWidth: 180 }}>
                          {row.failureReason}
                        </div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem' }}>
                      <div>Payment: {row.paymentId || '—'}</div>
                      <div>Order: {row.orderId || '—'}</div>
                      {row.refundId && <div>Refund: {row.refundId}</div>}
                    </td>
                    <td style={{ fontSize: '0.76rem' }}>
                      <div>Paid: {fmtDate(row.paidAt)}</div>
                      <div style={{ color: 'var(--text-muted)' }}>Created: {fmtDate(row.createdAt)}</div>
                    </td>
                    <td>
                      {request ? (
                        <div>
                          <span className={REFUND_BADGE[request.status] || 'badge badge-warning'}>
                            {request.status}
                          </span>
                          {request.adminNote && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', maxWidth: 180 }}>
                              {request.adminNote}
                            </div>
                          )}
                        </div>
                      ) : canRequestRefund ? (
                        <button className="btn btn-secondary btn-sm" onClick={() => openRefund(row)}>
                          Request refund
                        </button>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>—</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {row.downloadAvailable ? (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button className="btn btn-primary btn-sm" onClick={() => download(row, 'docx')}>
                            DOCX
                          </button>
                          <button className="btn btn-secondary btn-sm" onClick={() => download(row, 'pdf')}>
                            PDF
                          </button>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                          {row.downloadStatus === 'REVOKED' ? 'Revoked' : 'Locked'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {refundTarget && (
        <div className="modal-overlay" onClick={() => setRefundTarget(null)}>
          <div className="modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Request a refund</h2>
              <button className="modal-close" onClick={() => setRefundTarget(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {refundTarget.templateName || refundTarget.documentName} ·{' '}
                {refundTarget.amountLabel || money(refundTarget.amount)} paid
              </p>
              <div className="form-group">
                <label className="form-label required">Refund amount (₹)</label>
                <input
                  className="form-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label required">Reason</label>
                <input
                  className="form-input"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Downloaded the wrong template"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Additional details</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  value={refundExplanation}
                  onChange={(e) => setRefundExplanation(e.target.value)}
                />
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Refunds are reviewed by an administrator. No money moves until the request is approved and
                Razorpay confirms the refund as processed.
              </p>
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setRefundTarget(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={submitRefund}
                disabled={submitting || refundReason.trim().length < 3 || Number(refundAmount) <= 0}
              >
                {submitting ? 'Submitting…' : 'Submit request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
