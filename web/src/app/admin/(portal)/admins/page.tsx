'use client';

import { useEffect, useMemo, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

type Permission = { key: string; label: string; group: string };

export default function AdminAccountsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [catalogue, setCatalogue] = useState<Permission[]>([]);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<any>(null);
  const [activity, setActivity] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const permissions = await adminPortalAPI.permissions();
      const data = await adminPortalAPI.admins({ search: search || undefined });
      setRows(Array.isArray(data?.administrators) ? data.administrators : []);
      setCatalogue(Array.isArray(permissions?.permissions) ? permissions.permissions : []);
      setMe(permissions);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load administrator accounts');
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

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>();
    catalogue.forEach((permission) => {
      const list = map.get(permission.group) || [];
      list.push(permission);
      map.set(permission.group, list);
    });
    return [...map.entries()];
  }, [catalogue]);

  const openEditor = (row: any) => {
    setError('');
    setNotice('');
    setEditing({
      ...row,
      role: row.role,
      isActive: row.isActive,
      permissions: Array.isArray(row.permissions) ? [...row.permissions] : [],
    });
  };

  const togglePermission = (key: string) => {
    setEditing((current: any) => {
      if (!current) return current;
      const permissions = current.permissions.includes(key)
        ? current.permissions.filter((value: string) => value !== key)
        : [...current.permissions, key];
      return { ...current, permissions };
    });
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      await adminPortalAPI.updateAdmin(editing.id, {
        role: editing.role,
        permissions: editing.permissions,
        isActive: editing.isActive,
      });
      setNotice(`Administrator ${editing.email} updated. Existing sessions were revoked.`);
      setEditing(null);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update the administrator');
    } finally {
      setSaving(false);
    }
  };

  const revoke = async (row: any) => {
    setError('');
    try {
      await adminPortalAPI.revokeAdminSessions(row.id);
      setNotice(`Sessions revoked for ${row.email}.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not revoke sessions');
    }
  };

  const showActivity = async (row: any) => {
    setError('');
    try {
      const data = await adminPortalAPI.adminActivity(row.id);
      setActivity({ row, ...data });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load administrative activity');
    }
  };

  const isSelf = (row: any) => me?.id && row.id === me.id;
  const actorIsSuper = Boolean(me?.isSuperAdmin);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Administrator Accounts</h1>
          <p>
            Only super administrators or explicitly authorized administrators can manage
            these accounts. Every change is audited and revokes existing sessions.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16 }}>
          <input
            className="form-input"
            style={{ maxWidth: 340 }}
            placeholder="Search administrator email…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Administrator</th>
                <th>Role</th>
                <th>Permissions</th>
                <th>MFA</th>
                <th>Last sign-in</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{row.email}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {row.id}{isSelf(row) ? ' · you' : ''}
                    </div>
                  </td>
                  <td>
                    <span className={row.isSuperAdmin ? 'badge badge-gold' : 'badge badge-info'}>
                      {row.role}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.78rem' }}>
                    {row.isSuperAdmin
                      ? 'All permissions'
                      : row.permissions?.length
                        ? `${row.permissions.length} granted`
                        : 'None'}
                  </td>
                  <td>{row.mfaEnabled ? 'Enabled' : 'Off'}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                    {row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleString('en-IN') : 'Never'}
                  </td>
                  <td>
                    <span className={row.isActive ? 'badge badge-active' : 'badge badge-danger'}>
                      {row.isActive ? 'ACTIVE' : 'SUSPENDED'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-ghost btn-sm"
                        disabled={isSelf(row) || (!actorIsSuper && row.isSuperAdmin)}
                        onClick={() => openEditor(row)}
                      >
                        Manage
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={() => showActivity(row)}>
                        Activity
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={!actorIsSuper && row.isSuperAdmin}
                        onClick={() => revoke(row)}
                      >
                        Revoke sessions
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No administrator accounts found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" style={{ maxWidth: 720 }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Manage {editing.email}</h2>
            </div>
            <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gap: 14 }}>
                <div>
                  <label className="form-label">Role</label>
                  <select
                    className="form-select"
                    value={editing.role}
                    onChange={(event) => setEditing({ ...editing, role: event.target.value })}
                  >
                    <option value="ADVOCATE">ADVOCATE (remove admin access)</option>
                    <option value="ADMIN">ADMIN</option>
                    {actorIsSuper && <option value="SUPER_ADMIN">SUPER_ADMIN</option>}
                  </select>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6 }}>
                    An ADMIN only receives the permissions selected below. SUPER_ADMIN
                    implicitly holds every permission.
                  </p>
                </div>

                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={editing.isActive}
                    onChange={(event) => setEditing({ ...editing, isActive: event.target.checked })}
                  />
                  Account active (uncheck to suspend and revoke all sessions)
                </label>

                {editing.role !== 'SUPER_ADMIN' && editing.role !== 'ADVOCATE' && (
                  <div>
                    <label className="form-label">Permissions</label>
                    <div style={{ display: 'grid', gap: 12 }}>
                      {groups.map(([group, permissions]) => (
                        <div key={group}>
                          <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
                            {group}
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 6 }}>
                            {permissions.map((permission) => (
                              <label key={permission.key} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.82rem' }}>
                                <input
                                  type="checkbox"
                                  checked={editing.permissions.includes(permission.key)}
                                  disabled={!actorIsSuper && ['refunds.approve', 'settings.manage', 'admins.manage'].includes(permission.key)}
                                  onChange={() => togglePermission(permission.key)}
                                />
                                {permission.label}
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activity && (
        <div className="modal-overlay" onClick={() => setActivity(null)}>
          <div className="modal" style={{ maxWidth: 760 }} onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Activity — {activity.row.email}</h2>
            </div>
            <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              <h3 style={{ fontSize: '0.95rem', marginBottom: 8 }}>Administrative audit</h3>
              <div className="table-wrapper">
                <table className="table">
                  <thead>
                    <tr><th>Time</th><th>Action</th><th>Result</th><th>Target</th></tr>
                  </thead>
                  <tbody>
                    {(activity.audit || []).map((row: any) => (
                      <tr key={row.id}>
                        <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>{new Date(row.createdAt).toLocaleString('en-IN')}</td>
                        <td>{row.action}</td>
                        <td>{row.result}</td>
                        <td style={{ fontSize: '0.76rem' }}>{row.entity}{row.entityId ? ` · ${row.entityId}` : ''}</td>
                      </tr>
                    ))}
                    {!(activity.audit || []).length && (
                      <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No audit entries.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              <h3 style={{ fontSize: '0.95rem', margin: '18px 0 8px' }}>Sign-in security events</h3>
              <div className="table-wrapper">
                <table className="table">
                  <thead>
                    <tr><th>Time</th><th>Event</th><th>Result</th><th>Reason</th><th>IP</th></tr>
                  </thead>
                  <tbody>
                    {(activity.security || []).map((row: any) => (
                      <tr key={row.id}>
                        <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>{new Date(row.createdAt).toLocaleString('en-IN')}</td>
                        <td>{row.action}</td>
                        <td>{row.result}</td>
                        <td>{row.reason || '—'}</td>
                        <td style={{ fontSize: '0.76rem' }}>{row.ipAddress || '—'}</td>
                      </tr>
                    ))}
                    {!(activity.security || []).length && (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No security events.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setActivity(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// (permission catalogue endpoint also returns the current administrator identity)
