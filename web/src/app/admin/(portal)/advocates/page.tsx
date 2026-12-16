'use client';

import { useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

export default function AdminAdvocatesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminPortalAPI.advocates({ search: search || undefined });
      setRows(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load advocates');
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
  }, [search]);

  const save = async () => {
    if (!editing) return;
    try {
      await adminPortalAPI.updateAdvocate(editing.userId, {
        isActive: editing.isActive,
        ...(editing.roleChanged ? { role: editing.role } : {}),
      });
      setEditing(null);
      setNotice('Account updated.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update the account');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Advocate Management</h1>
          <p>Registered advocates, activity and platform spend. Only a super administrator can change roles.</p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16 }}>
          <input className="form-input" style={{ maxWidth: 320 }} placeholder="Search by name, bar council number or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Advocate</th>
                <th>Contact</th>
                <th>Documents</th>
                <th>Templates</th>
                <th>Payments</th>
                <th>Platform spend</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.userId}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{row.name}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.role}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '0.8rem' }}>{row.email}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.phone || row.barCouncilNumber || ''}</div>
                  </td>
                  <td>{row.documents}</td>
                  <td>{row.templates}</td>
                  <td>{row.successfulPayments}</td>
                  <td>{row.totalSpendLabel}</td>
                  <td>
                    <span className={row.isActive ? 'badge badge-active' : 'badge badge-danger'}>
                      {row.isActive ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </td>
                  <td>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditing({ ...row, roleChanged: false, role: row.role })}
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{loading ? 'Loading…' : 'No advocates found.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><h2 className="modal-title">Manage account — {editing.name}</h2></div>
            <div className="modal-body">
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
                <input type="checkbox" checked={editing.isActive} onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })} />
                Account active (disabled accounts are signed out immediately)
              </label>
              <div className="form-group">
                <label className="form-label">Role</label>
                <select
                  className="form-select"
                  value={editing.role}
                  onChange={(e) => setEditing({ ...editing, role: e.target.value, roleChanged: e.target.value !== editing.role })}
                >
                  <option value="ADVOCATE">ADVOCATE</option>
                  <option value="STAFF">STAFF</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
                <div className="form-hint">Changing a role requires a super administrator. You cannot change your own role.</div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={save}>Save changes</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
