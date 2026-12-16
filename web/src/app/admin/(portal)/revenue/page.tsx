'use client';

import { useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

export default function AdminRevenuePage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [txSearch, setTxSearch] = useState('');
  const [txStatus, setTxStatus] = useState('ALL');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await adminPortalAPI.revenue({ from: from || undefined, to: to || undefined }));
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load revenue');
    } finally {
      setLoading(false);
    }
  };

  const exportCsv = async () => {
    try {
      const blob = await adminPortalAPI.exportPayments({ from: from || undefined, to: to || undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'advocate-desk-revenue.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not export revenue');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = data?.summary || {};
  const daily = data?.daily || [];
  const maxDaily = Math.max(1, ...daily.map((d: any) => d.amount));
  const transactions: any[] = data?.transactions || [];
  const query = txSearch.trim().toLowerCase();
  const filteredTransactions = transactions.filter((tx) => {
    if (txStatus !== 'ALL' && tx.status !== txStatus) return false;
    if (!query) return true;
    return [tx.documentName, tx.templateName, tx.templateNameTA, tx.advocateName, tx.advocateCode, tx.advocateEmail, tx.paymentId, tx.orderId, tx.refundId]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Revenue &amp; Reports</h1>
          <p>Only verified, captured payments are counted. Refunded amounts reduce net revenue.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="form-input" type="date" style={{ maxWidth: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input className="form-input" type="date" style={{ maxWidth: 160 }} value={to} onChange={(e) => setTo(e.target.value)} />
          <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Apply'}</button>
          <button className="btn btn-secondary" onClick={exportCsv}>Export CSV</button>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 20 }}>
        <div className="stat-card"><div className="stat-card-label">Gross collected</div><div className="stat-card-value gold">{summary.grossLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Refunded</div><div className="stat-card-value danger">{summary.refundedLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Net revenue</div><div className="stat-card-value success">{summary.netLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Admin template revenue</div><div className="stat-card-value gold">{summary.adminRevenueLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Custom template revenue</div><div className="stat-card-value">{summary.customRevenueLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Today</div><div className="stat-card-value">{summary.todayLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">This week</div><div className="stat-card-value">{summary.weekLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">This month</div><div className="stat-card-value">{summary.monthLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">This year</div><div className="stat-card-value">{summary.yearLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Lifetime</div><div className="stat-card-value gold">{summary.lifetimeLabel || money(0)}</div></div>
        <div className="stat-card"><div className="stat-card-label">Successful payments</div><div className="stat-card-value success">{summary.successfulPayments ?? 0}</div></div>
        <div className="stat-card"><div className="stat-card-label">Failed payments</div><div className="stat-card-value danger">{summary.failedPayments ?? 0}</div></div>
        <div className="stat-card"><div className="stat-card-label">Pending</div><div className="stat-card-value warning">{summary.pendingPayments ?? 0}</div></div>
        <div className="stat-card"><div className="stat-card-label">Refunds</div><div className="stat-card-value">{summary.refunds ?? 0}</div></div>
      </div>

      <div className="card" style={{ padding: 18, marginBottom: 18 }}>
        <h2 style={{ fontSize: '1rem', marginBottom: 4 }}>Collections — last 30 days</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.76rem', marginBottom: 14 }}>Captured payments per day.</p>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 150 }}>
          {daily.map((day: any) => (
            <div key={day.date} title={`${day.date}: ${money(day.amount)}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div
                style={{
                  width: '100%',
                  height: `${Math.max(2, (day.amount / maxDaily) * 120)}px`,
                  background: day.amount > 0 ? 'var(--gold-primary)' : 'var(--border-subtle)',
                  borderRadius: '3px 3px 0 0',
                  opacity: day.amount > 0 ? 1 : 0.5,
                }}
              />
              <span style={{ fontSize: '0.55rem', color: 'var(--text-muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap' }}>
                {day.date.slice(5)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <h2 style={{ fontSize: '1rem', padding: '16px 18px 8px' }}>Template-wise collections</h2>
          <div className="table-wrapper">
            <table className="table">
              <thead><tr><th>Template</th><th>Type</th><th>Payments</th><th>Amount</th></tr></thead>
              <tbody>
                {(data?.byTemplate || []).map((row: any) => (
                  <tr key={row.templateId}>
                    <td>{row.name}</td>
                    <td><span className="badge badge-gold">{row.authorType}</span></td>
                    <td>{row.count}</td>
                    <td>{row.amountLabel}</td>
                  </tr>
                ))}
                {!data?.byTemplate?.length && <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No revenue yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <h2 style={{ fontSize: '1rem', padding: '16px 18px 8px' }}>Advocate-wise collections</h2>
          <div className="table-wrapper">
            <table className="table">
              <thead><tr><th>Advocate</th><th>Payments</th><th>Amount</th></tr></thead>
              <tbody>
                {(data?.byAdvocate || []).map((row: any) => (
                  <tr key={row.advocateId}>
                    <td>
                      <div>{row.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.email}</div>
                    </td>
                    <td>{row.count}</td>
                    <td>{row.amountLabel}</td>
                  </tr>
                ))}
                {!data?.byAdvocate?.length && <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No revenue yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 18 }}>
        <div style={{ padding: '16px 18px 10px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '1rem', margin: 0 }}>Transactions</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.76rem', margin: '4px 0 0' }}>
              Razorpay order &amp; payment IDs, dates and statuses for every payment attempt.
            </p>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="form-input"
              style={{ maxWidth: 260 }}
              placeholder="Search document, advocate, payment ID…"
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
            />
            <select className="form-select" style={{ maxWidth: 170 }} value={txStatus} onChange={(e) => setTxStatus(e.target.value)}>
              {['ALL', 'CREATED', 'PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'CANCELLED', 'REFUNDED'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Template / Document</th>
                <th>Type</th>
                <th>Advocate</th>
                <th>Amount / Net</th>
                <th>Status</th>
                <th>Payment ID</th>
                <th>Order ID</th>
                <th>Method</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map((tx: any) => (
                <tr key={tx.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {new Date(tx.paidAt || tx.createdAt).toLocaleString('en-IN')}
                    {tx.refundedAt && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--status-danger)' }}>
                        Refunded {new Date(tx.refundedAt).toLocaleString('en-IN')}
                      </div>
                    )}
                  </td>
                  <td>
                    <div>{tx.templateName || tx.documentName || '—'}</div>
                    {tx.templateNameTA && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>{tx.templateNameTA}</div>
                    )}
                  </td>
                  <td><span className="badge badge-gold">{tx.templateType || '—'}</span></td>
                  <td>
                    <div>{tx.advocateName || '—'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)' }}>{tx.advocateCode || ''}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{tx.advocateEmail}</div>
                  </td>
                  <td>
                    <div>{tx.amountLabel}</div>
                    {Number(tx.refundedTotal || 0) > 0 && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--status-danger)' }}>
                        Refunded {tx.refundedTotalLabel}
                      </div>
                    )}
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Net {tx.netAmountLabel}</div>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        tx.status === 'SUCCESSFUL'
                          ? 'badge-success'
                          : tx.status === 'REFUNDED'
                            ? 'badge-danger'
                            : tx.status === 'FAILED' || tx.status === 'CANCELLED'
                              ? 'badge-danger'
                              : 'badge-warning'
                      }`}
                    >
                      {tx.status}
                    </span>
                    {tx.failureReason && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>{tx.failureReason}</div>
                    )}
                  </td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>{tx.paymentId || '—'}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>{tx.orderId || '—'}</td>
                  <td>{tx.method || '—'}</td>
                </tr>
              ))}
              {!filteredTransactions.length && (
                <tr><td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No transactions match this filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
