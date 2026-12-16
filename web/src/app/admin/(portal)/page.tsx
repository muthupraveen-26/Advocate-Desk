'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { adminPortalAPI } from '@/lib/api';

const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

const statusClass = (status: string) => {
  switch (String(status).toUpperCase()) {
    case 'SUCCESSFUL':
      return 'badge badge-active';
    case 'FAILED':
      return 'badge badge-danger';
    case 'REFUNDED':
      return 'badge badge-info';
    case 'PENDING':
    case 'PROCESSING':
    case 'CREATED':
      return 'badge badge-pending';
    default:
      return 'badge';
  }
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await adminPortalAPI.overview());
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load the dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const s = data?.summary || {};

  const stats = [
    { label: 'Registered advocates', value: s.totalAdvocates ?? '—', tone: 'gold' },
    { label: 'Admin templates', value: s.adminTemplates ?? '—' },
    { label: 'Advocate templates', value: s.advocateTemplates ?? '—' },
    { label: 'Document downloads', value: s.totalDownloads ?? '—' },
    { label: 'Successful payments', value: s.successfulPayments ?? '—', tone: 'success' },
    { label: 'Failed payments', value: s.failedPayments ?? '—', tone: 'danger' },
    { label: 'Pending payments', value: s.pendingPayments ?? '—', tone: 'warning' },
    { label: "Today's revenue", value: s.todayRevenueLabel ?? money(s.todayRevenue || 0), tone: 'gold' },
    { label: 'Weekly revenue', value: s.weekRevenueLabel ?? money(s.weekRevenue || 0) },
    { label: 'Monthly revenue', value: s.monthRevenueLabel ?? money(s.monthRevenue || 0), tone: 'success' },
    { label: 'Yearly revenue', value: s.yearRevenueLabel ?? money(s.yearRevenue || 0) },
    { label: 'Lifetime platform revenue', value: s.lifetimeRevenueLabel ?? money(s.lifetimeRevenue || 0), tone: 'gold' },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Platform Dashboard</h1>
          <p>Live figures from the Advocate Desk database — no sample or placeholder data.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <div className="form-error">{error}</div>}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 14,
          marginBottom: 24,
        }}
      >
        {stats.map((item) => (
          <div className="stat-card" key={item.label}>
            <div className="stat-card-label">{item.label}</div>
            <div className={`stat-card-value ${item.tone || ''}`}>{item.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: 18 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '1rem' }}>Recent transactions</h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                Verified gateway records only are counted as revenue.
              </p>
            </div>
            <Link href="/admin/payments" className="btn btn-ghost btn-sm">
              View all
            </Link>
          </div>
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr>
                  <th>Advocate</th>
                  <th>Document</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentTransactions || []).map((row: any) => (
                  <tr key={row.id}>
                    <td>{row.advocateName || row.advocateEmail || '—'}</td>
                    <td>{row.documentName || '—'}</td>
                    <td>{row.amountLabel}</td>
                    <td>
                      <span className={statusClass(row.status)}>{row.status}</span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                      {new Date(row.createdAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
                {!data?.recentTransactions?.length && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      {loading ? 'Loading…' : 'No transactions yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: '1rem' }}>Most-used templates</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginBottom: 12 }}>
            Based on working copies generated by advocates.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(data?.mostUsedTemplates || []).map((template: any) => (
              <div
                key={template.id || template.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 10,
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{template.name}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {template.authorType === 'admin' ? 'Platform template' : 'Advocate template'}
                    {template.priceLabel ? ` · ${template.priceLabel}` : ''}
                  </div>
                </div>
                <span className="badge badge-gold">{template.usageCount}</span>
              </div>
            ))}
            {!data?.mostUsedTemplates?.length && (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>No template usage yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
