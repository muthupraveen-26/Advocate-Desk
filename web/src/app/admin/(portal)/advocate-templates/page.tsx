'use client';

import { useEffect, useState } from 'react';
import { adminTemplatesAPI, adminPortalAPI } from '@/lib/api';

const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

export default function AdvocateTemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [moderation, setModeration] = useState('');
  const [settings, setSettings] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [rows, settingsData] = await Promise.all([
        adminTemplatesAPI.list({
          authorType: 'advocate',
          search: search || undefined,
          moderation: moderation || undefined,
        }),
        adminPortalAPI.settings(),
      ]);
      setTemplates(Array.isArray(rows) ? rows : []);
      setSettings(settingsData);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load advocate templates');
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
  }, [search, moderation]);

  const moderate = async (row: any, action: 'approve' | 'reject') => {
    try {
      await adminTemplatesAPI.moderate(row.id, {
        action,
        note: action === 'approve' ? 'Approved by administrator' : 'Rejected by administrator',
      });
      setNotice(action === 'approve' ? 'Template approved and listed.' : 'Template rejected and unlisted.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Moderation action failed');
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    try {
      await adminTemplatesAPI.delete(confirmDelete.id);
      setConfirmDelete(null);
      setNotice('Template removed. Payment and audit records were preserved.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete the template');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Advocate Uploaded Templates</h1>
          <p>
            Advocate uploads are free. Every download of an advocate-owned template is charged the platform
            service fee of {settings ? money(settings.advocateTemplateFee) : '…'} — 100% Advocate Desk revenue,
            with no advocate payouts.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="form-input"
            style={{ maxWidth: 300 }}
            placeholder="Search advocate templates…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select className="form-select" style={{ maxWidth: 220 }} value={moderation} onChange={(e) => setModeration(e.target.value)}>
            <option value="">All moderation states</option>
            <option value="pending">Pending review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Template</th>
                <th>Uploaded by</th>
                <th>Platform fee</th>
                <th>Listing</th>
                <th>Downloads</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{row.name}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{row.originalName || 'DOCX'}</div>
                  </td>
                  <td>
                    <div>{row.uploader?.name || '—'}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{row.uploader?.email || ''}</div>
                  </td>
                  <td>{money(row.platformFee ?? settings?.advocateTemplateFee ?? 0)}</td>
                  <td>
                    <span className={`badge ${row.listingStatus === 'LISTED' ? 'badge-active' : row.listingStatus === 'IN_REVIEW' ? 'badge-pending' : row.listingStatus === 'REJECTED' ? 'badge-danger' : 'badge'}`}>
                      {row.listingStatus}
                    </span>
                  </td>
                  <td>{row.downloadCount ?? 0}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {row.moderationStatus !== 'APPROVED' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => moderate(row, 'approve')}>Approve</button>
                      )}
                      {row.moderationStatus !== 'REJECTED' && (
                        <button className="btn btn-ghost btn-sm" onClick={() => moderate(row, 'reject')}>Reject</button>
                      )}
                      <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(row)}>Remove</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!templates.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No advocate-uploaded templates yet.'}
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
            <div className="modal-header"><h2 className="modal-title">Remove advocate template?</h2></div>
            <div className="modal-body">
              <p>Remove “{confirmDelete.name}”? The template is soft-deleted and unlisted. Existing working copies and payment records remain intact.</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={doDelete}>Remove template</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
