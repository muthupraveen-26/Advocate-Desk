'use client';

import { useEffect, useRef, useState } from 'react';
import { adminTemplatesAPI } from '@/lib/api';

const money = (paise: number) => `₹${((Number(paise) || 0) / 100).toFixed(2)}`;

export default function AdminTemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    nameTA: '',
    description: '',
    categoryId: '',
    priceRupees: '',
    isActive: true,
    pricingType: 'FREE',
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [replaceTarget, setReplaceTarget] = useState<any>(null);
  const replaceRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [rows, cats, statsData] = await Promise.all([
        adminTemplatesAPI.list({ authorType: 'admin', search: search || undefined }),
        adminTemplatesAPI.categories(),
        adminTemplatesAPI.stats(),
      ]);
      setTemplates(Array.isArray(rows) ? rows : []);
      setCategories(Array.isArray(cats) ? cats : []);
      setStats(statsData);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load templates');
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
      adminTemplatesAPI
        .list({ authorType: 'admin', search: search || undefined })
        .then((rows) => setTemplates(Array.isArray(rows) ? rows : []))
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose the original .docx file to upload.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('name', form.name);
      body.append('nameTA', form.nameTA);
      body.append('description', form.description);
      body.append('categoryId', form.categoryId);
      body.append('isActive', form.isActive ? 'true' : 'false');
      const price = Math.round(Number(form.priceRupees || 0) * 100);
      body.append('pricingType', price > 0 ? 'PAID' : 'FREE');
      if (price > 0) body.append('price', String(price));
      await adminTemplatesAPI.uploadGlobal(body);
      setUploadOpen(false);
      setForm({ name: '', nameTA: '', description: '', categoryId: '', priceRupees: '', isActive: true, pricingType: 'FREE' });
      if (fileRef.current) fileRef.current.value = '';
      setNotice('Template published to the platform library.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Template upload failed');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (row: any) => {
    setEditing(row);
    setEditForm({
      name: row.name || '',
      nameTA: row.nameTA || '',
      description: row.description || '',
      categoryId: row.categoryId || '',
      priceRupees: row.authorPrice ? (row.authorPrice / 100).toFixed(2) : '',
      isActive: row.isActive,
      pricingType: row.authorPrice ? 'PAID' : 'FREE',
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      const price = Math.round(Number(editForm.priceRupees || 0) * 100);
      await adminTemplatesAPI.update(editing.id, {
        name: editForm.name,
        nameTA: editForm.nameTA,
        description: editForm.description,
        categoryId: editForm.categoryId,
        isActive: editForm.isActive,
        pricingType: price > 0 ? 'PAID' : 'FREE',
        price: price > 0 ? price : undefined,
      });
      setEditing(null);
      setNotice('Template details updated.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update the template');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (row: any) => {
    try {
      await adminTemplatesAPI.update(row.id, { isActive: !row.isActive });
      setNotice(row.isActive ? 'Template unpublished.' : 'Template published.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not change publication status');
    }
  };

  const doReplace = async () => {
    const file = replaceRef.current?.files?.[0];
    if (!replaceTarget || !file) return;
    setSaving(true);
    try {
      const body = new FormData();
      body.append('file', file);
      await adminTemplatesAPI.replace(replaceTarget.id, body);
      setReplaceTarget(null);
      if (replaceRef.current) replaceRef.current.value = '';
      setNotice('Original document replaced. Previous version remains in history.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not replace the document');
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setSaving(true);
    try {
      await adminTemplatesAPI.delete(confirmDelete.id);
      setConfirmDelete(null);
      setNotice('Template deleted. Existing working copies and payments are preserved.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete the template');
    } finally {
      setSaving(false);
    }
  };

  const openPreview = async (row: any) => {
    try {
      const data = await adminTemplatesAPI.preview(row.id);
      setPreview({ ...data, name: row.name });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Preview is unavailable for this file');
    }
  };

  const templateStats = new Map<string, any>(
    (stats?.topTemplates || []).map((row: any) => [row.id, row]),
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Template Management</h1>
          <p>Only platform-owned templates. Published templates appear in advocate search immediately.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setUploadOpen(true)}>
          Add new template
        </button>
      </div>

      {error && <div className="form-error">{error}</div>}
      {notice && <div className="form-hint" style={{ color: 'var(--status-success)' }}>{notice}</div>}

      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div className="stat-card"><div className="stat-card-label">Platform templates</div><div className="stat-card-value gold">{stats.totalTemplates ?? stats.total ?? '—'}</div></div>
          <div className="stat-card"><div className="stat-card-label">Published</div><div className="stat-card-value success">{stats.activeTemplates ?? stats.active ?? '—'}</div></div>
          <div className="stat-card"><div className="stat-card-label">Downloads</div><div className="stat-card-value">{stats.totalDownloads ?? '—'}</div></div>
          <div className="stat-card"><div className="stat-card-label">Download revenue</div><div className="stat-card-value gold">{stats.revenueLabel || money(stats.revenue || 0)}</div></div>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="form-input"
            style={{ maxWidth: 320 }}
            placeholder="Search platform templates…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>
            Refresh
          </button>
        </div>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Template</th>
                <th>Price</th>
                <th>Usage</th>
                <th>Revenue</th>
                <th>Status</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((row) => (
                <tr key={row.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{row.name}</div>
                    {row.nameTA && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--gold-primary)' }}>{row.nameTA}</div>
                    )}
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {row.originalName || row.category || 'DOCX'}
                    </div>
                  </td>
                  <td>{row.authorPrice ? money(row.authorPrice) : 'Free / default fee'}</td>
                  <td>{row.downloadCount ?? 0}</td>
                  <td>
                    {money(templateStats.get(row.id)?.revenue || 0)}
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {templateStats.get(row.id)?.sales || 0} paid
                    </div>
                  </td>
                  <td>
                    <span className={row.isActive ? 'badge badge-active' : 'badge badge-pending'}>
                      {row.isActive ? 'PUBLISHED' : 'UNPUBLISHED'}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {row.updatedAt ? new Date(row.updatedAt).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn btn-ghost btn-sm" onClick={() => openPreview(row)}>Preview</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}>Edit</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => setReplaceTarget(row)}>Replace file</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => togglePublish(row)}>
                        {row.isActive ? 'Unpublish' : 'Publish'}
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(row)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!templates.length && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Loading…' : 'No platform templates yet. Upload the first DOCX above.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {uploadOpen && (
        <div className="modal-overlay" onClick={() => setUploadOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Add platform template</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setUploadOpen(false)}>✕</button>
            </div>
            <form onSubmit={upload}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label required">Template name (English)</label>
                  <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Template name (Tamil)</label>
                  <input className="form-input" lang="ta" placeholder="எ.கா. இடைக்கால தடை உத்தரவுக்கான மனு" value={form.nameTA} onChange={(e) => setForm({ ...form, nameTA: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea className="form-textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Category</label>
                    <select className="form-select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                      <option value="">Uncategorised</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Download price (₹)</label>
                    <input
                      className="form-input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Leave blank for platform default"
                      value={form.priceRupees}
                      onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label required">Original DOCX</label>
                  <input ref={fileRef} className="form-input" type="file" accept=".docx" required />
                </div>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.85rem' }}>
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                  Publish immediately
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setUploadOpen(false)}>Cancel</button>
                <button className="btn btn-primary" disabled={saving}>{saving ? 'Uploading…' : 'Upload & publish'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Edit template</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Name (English)</label>
                <input className="form-input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Name (Tamil)</label>
                <input className="form-input" lang="ta" value={editForm.nameTA || ''} onChange={(e) => setEditForm({ ...editForm, nameTA: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-textarea" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-select" value={editForm.categoryId} onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value })}>
                    <option value="">Uncategorised</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Download price (₹)</label>
                  <input className="form-input" type="number" min="0" step="0.01" value={editForm.priceRupees} onChange={(e) => setEditForm({ ...editForm, priceRupees: e.target.value })} />
                </div>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={!!editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} />
                Published
              </label>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveEdit} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>
        </div>
      )}

      {replaceTarget && (
        <div className="modal-overlay" onClick={() => setReplaceTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Replace original document</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setReplaceTarget(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Replacing “{replaceTarget.name}” never changes existing advocate working copies. A new template version is recorded.
              </p>
              <input ref={replaceRef} className="form-input" type="file" accept=".docx" />
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setReplaceTarget(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={doReplace} disabled={saving}>{saving ? 'Replacing…' : 'Replace file'}</button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Delete template?</h2>
            </div>
            <div className="modal-body">
              <p>Delete “{confirmDelete.name}” from the platform library? This cannot be undone, but existing working copies and payment records are preserved.</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={doDelete} disabled={saving}>{saving ? 'Deleting…' : 'Delete template'}</button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Preview — {preview.name}</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => setPreview(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div dangerouslySetInnerHTML={{ __html: preview.html || '<p>No preview text.</p>' }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
