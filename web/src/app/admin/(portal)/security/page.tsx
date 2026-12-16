'use client';

import { useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

export default function AdminSecurityPage() {
  const [summary, setSummary] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [security, audit] = await Promise.all([
        adminPortalAPI.security(),
        adminPortalAPI.auditLogs({ search: search || undefined }),
      ]);
      setSummary(security);
      setLogs(Array.isArray(audit) ? audit : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load security information');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      adminPortalAPI.auditLogs({ search: search || undefined }).then((rows) => setLogs(Array.isArray(rows) ? rows : [])).catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Security &amp; Audit Logs</h1>
          <p>Administrator accounts, lockouts, MFA status and the complete security audit trail.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="form-error">{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
        <div className="stat-card"><div className="stat-card-label">Administrators</div><div className="stat-card-value gold">{summary?.administrators?.length ?? '—'}</div></div>
        <div className="stat-card"><div className="stat-card-label">MFA-enabled accounts</div><div className="stat-card-value success">{summary?.mfaEnabledAccounts ?? '—'}</div></div>
        <div className="stat-card"><div className="stat-card-label">Locked accounts</div><div className="stat-card-value danger">{summary?.lockedAccounts ?? '—'}</div></div>
        <div className="stat-card"><div className="stat-card-label">Failed admin logins (24h)</div><div className="stat-card-value warning">{summary?.failedAdminLoginsLast24h ?? '—'}</div></div>
        <div className="stat-card"><div className="stat-card-label">Bootstrap disabled</div><div className="stat-card-value">{summary?.bootstrapDisabled ? 'Yes' : 'One-time CLI'}</div></div>
      </div>

      <div className="card" style={{ padding: 18, marginBottom: 18 }}>
        <h2 style={{ fontSize: '1rem', marginBottom: 10 }}>Administrator accounts</h2>
        <div className="table-wrapper">
          <table className="table">
            <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>MFA</th><th>Last login</th><th>Locked until</th></tr></thead>
            <tbody>
              {(summary?.administrators || []).map((admin: any) => (
                <tr key={admin.id}>
                  <td>{admin.email}</td>
                  <td><span className="badge badge-gold">{admin.role}</span></td>
                  <td><span className={admin.isActive ? 'badge badge-active' : 'badge badge-danger'}>{admin.isActive ? 'ACTIVE' : 'DISABLED'}</span></td>
                  <td>{admin.mfaEnabled ? 'Enabled' : 'Not enabled'}</td>
                  <td>{admin.lastLoginAt ? new Date(admin.lastLoginAt).toLocaleString('en-IN') : '—'}</td>
                  <td>{admin.lockedUntil ? new Date(admin.lockedUntil).toLocaleString('en-IN') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '1rem', flex: 1 }}>Audit trail</h2>
          <input className="form-input" style={{ maxWidth: 300 }} placeholder="Search action, entity or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Entity</th><th>Details</th></tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                  <td><span className="badge badge-info">{log.action}</span></td>
                  <td>{log.email || log.userId}</td>
                  <td>{log.entity}{log.entityId ? ` · ${String(log.entityId).slice(0, 8)}…` : ''}</td>
                  <td style={{ maxWidth: 360, fontSize: '0.72rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.newValues || ''}>
                    {log.newValues || '—'}
                  </td>
                </tr>
              ))}
              {!logs.length && <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{loading ? 'Loading…' : 'No audit entries.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
