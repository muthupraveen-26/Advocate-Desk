'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { documentTemplatesAPI } from '@/lib/api';

const EMPTY_UPLOAD = {
  name: '',
  nameTA: '',
  description: '',
  categoryId: '',
};

export default function MyTemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [upload, setUpload] = useState({ ...EMPTY_UPLOAD });
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [replaceTarget, setReplaceTarget] = useState<any>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);

  const [preview, setPreview] = useState<any>(null);

  useEffect(() => {
    documentTemplatesAPI.categories().then(setCategories).catch(() => null);
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const rows = await documentTemplatesAPI.list({ scope: 'private' });
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load your templates');
    } finally {
      setLoading(false);
    }
  };

  const categoryName = (categoryId: string) =>
    categories.find((c) => c.id === categoryId)?.name || '';

  const submitUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', upload.name || file.name.replace(/\.[^/.]+$/, ''));
      fd.append('nameTA', upload.nameTA);
      fd.append('description', upload.description);
      fd.append('categoryId', upload.categoryId);
      fd.append('category', categoryName(upload.categoryId));
      await documentTemplatesAPI.uploadPrivate(fd);
      setUploadOpen(false);
      setUpload({ ...EMPTY_UPLOAD });
      setFile(null);
      setNotice('Template uploaded. It is private to you and now appears in your own Template Marketplace.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Upload failed');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (tpl: any) => {
    setEditing(tpl);
    setEditForm({
      name: tpl.name || '',
      nameTA: tpl.nameTA || '',
      description: tpl.description || '',
      categoryId: tpl.categoryId || '',
    });
  };

  const submitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      await documentTemplatesAPI.update(editing.id, {
        name: editForm.name,
        nameTA: editForm.nameTA,
        description: editForm.description,
        categoryId: editForm.categoryId || null,
        category: categoryName(editForm.categoryId),
      });
      setEditing(null);
      setNotice('Template details saved.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not save the template');
    } finally {
      setSaving(false);
    }
  };

  const submitReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceTarget || !replaceFile) return;
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', replaceFile);
      fd.append('notes', 'Replaced by owner');
      await documentTemplatesAPI.replace(replaceTarget.id, fd);
      setReplaceTarget(null);
      setReplaceFile(null);
      setNotice('Template file replaced. A new version has been recorded.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not replace the file');
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (tpl: any) => {
    const archiving = tpl.isActive !== false;
    const question = archiving
      ? `Archive “${tpl.name}”? It will be hidden from your marketplace but the record, file and existing working copies are kept. You can restore it later.`
      : `Restore “${tpl.name}” to your marketplace?`;
    if (!confirm(question)) return;
    setError('');
    try {
      await documentTemplatesAPI.update(tpl.id, { isActive: !archiving });
      setNotice(archiving ? 'Template archived. It is hidden from your marketplace.' : 'Template restored to your marketplace.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not update the template');
    }
  };

  const removeTemplate = async (tpl: any) => {
    if (!confirm(`Delete “${tpl.name}”? Existing working copies and purchases are not affected.`)) return;
    setError('');
    try {
      await documentTemplatesAPI.delete(tpl.id);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not delete the template');
    }
  };

  const openPreview = async (tpl: any) => {
    setPreview({ ...tpl, html: '<em>Loading…</em>' });
    try {
      const data = await documentTemplatesAPI.preview(tpl.id);
      setPreview({ ...tpl, html: data?.html || '' });
    } catch {
      setPreview({ ...tpl, html: '<em>Preview unavailable.</em>' });
    }
  };

  const statsById = new Map<string, any>(
    [],
  );

  const query = search.trim().toLowerCase();
  const visible = query
    ? templates.filter(
        (tpl) =>
          String(tpl.name || '').toLowerCase().includes(query) ||
          String(tpl.nameTA || '').toLowerCase().includes(query),
      )
    : templates;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Templates</h1>
          <p className="page-subtitle">
            Upload your own Word templates for free. Uploading never costs anything — the platform service fee is
            shown before any download and is collected by Advocate Desk.
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '10px' }}>
          <Link href="/dashboard/templates" className="btn btn-secondary">Marketplace</Link>
          <button type="button" className="btn btn-primary" onClick={() => setUploadOpen(true)}>
            + Upload Template
          </button>
        </div>
      </div>

      {error && <Notice tone="danger" text={error} />}
      {notice && <Notice tone="success" text={notice} />}

      <div className="card" style={{ padding: '14px 18px', marginBottom: '18px' }}>
        <div className="search-wrapper">
          <span className="search-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </span>
          <input
            className="search-input"
            placeholder="Search my templates by English or Tamil name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Private library summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '22px' }}>
        <Stat label="My templates" value={String(templates.length)} />
        <Stat label="Upload cost" value="Free" />
        <Stat label="Total downloads" value={String(templates.reduce((sum, tpl) => sum + (Number(tpl.downloadCount) || 0), 0))} />
        <Stat label="Platform fee per download" value={templates[0]?.platformFeeLabel || 'Set by admin'} />
      </div>

      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : visible.length === 0 ? (
        <div className="card">
          <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '12px' }}>📄</div>
            <h3>No templates uploaded yet</h3>
            <p style={{ color: 'var(--text-muted)' }}>
              {search ? 'No personal template matches that English or Tamil name.' : 'Upload an original .docx file to reuse it privately.'}
            </p>
            <button type="button" className="btn btn-primary" style={{ marginTop: '12px' }} onClick={() => setUploadOpen(true)}>
              Upload your first template
            </button>
          </div>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Template</th>
                <th>Category</th>
                <th>Privacy</th>
                <th>Downloads</th>
                <th>Platform fee</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((tpl) => {
                return (
                  <tr key={tpl.id}>
                    <td>
                      <Link href={`/dashboard/templates/${tpl.id}`} style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.85rem' }}>
                        {tpl.name}
                      </Link>
                      {tpl.nameTA && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--gold-primary)', marginTop: '2px' }}>
                          {tpl.nameTA}
                        </div>
                      )}
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        v{tpl.version || 1} · {formatSize(tpl.fileSize)} · {tpl.placeholderCount || 0} fields
                      </div>
                    </td>
                    <td><span className="badge badge-info">{tpl.category || '—'}</span></td>
                    <td>
                      <span className={`badge ${tpl.isActive === false ? 'badge-pending' : 'badge-success'}`}>
                        {tpl.isActive === false ? 'ARCHIVED' : 'AVAILABLE'}
                      </span>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        Visible only to you, in My Templates and your marketplace
                      </div>
                    </td>
                    <td>{tpl.downloadCount || 0}</td>
                    <td>{tpl.platformFeeLabel || 'Set by admin'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openPreview(tpl)}>Preview</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(tpl)}>Edit</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReplaceTarget(tpl)}>Replace</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => toggleArchive(tpl)}>
                          {tpl.isActive === false ? 'Restore' : 'Archive'}
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => removeTemplate(tpl)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Upload modal */}
      {uploadOpen && (
        <div className="modal-overlay" onClick={() => setUploadOpen(false)}>
          <div className="modal" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Upload Word Template</h2>
              <button className="modal-close" onClick={() => setUploadOpen(false)}>✕</button>
            </div>
            <form onSubmit={submitUpload}>
              <div className="form-group">
                <label className="form-label required">DOCX file</label>
                <input
                  type="file"
                  accept=".docx"
                  className="form-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    if (f && !upload.name) setUpload((u) => ({ ...u, name: f.name.replace(/\.[^/.]+$/, '') }));
                  }}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label required">Template name (English)</label>
                <input className="form-input" value={upload.name} onChange={(e) => setUpload({ ...upload, name: e.target.value })} required />
              </div>
              <div className="form-group">
                <label className="form-label">Template name (Tamil)</label>
                <input
                  className="form-input"
                  lang="ta"
                  placeholder="எ.கா. இடைக்கால தடை உத்தரவுக்கான மனு"
                  value={upload.nameTA}
                  onChange={(e) => setUpload({ ...upload, nameTA: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label required">Category</label>
                  <select className="form-select" value={upload.categoryId} onChange={(e) => setUpload({ ...upload, categoryId: e.target.value })} required>
                    <option value="">Choose category</option>
                    {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Upload cost</label>
                  <div className="form-input" style={{ display: 'flex', alignItems: 'center', color: 'var(--status-success)' }}>
                    Free — the platform service fee applies only at download.
                  </div>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-textarea" rows={3} value={upload.description} onChange={(e) => setUpload({ ...upload, description: e.target.value })} />
              </div>
              <div className="card" style={{ padding: '10px 12px', fontSize: '0.78rem', color: 'var(--text-muted)', background: 'rgba(197,161,91,0.06)' }}>
                🔒 Personal templates are private to your account. After upload they appear in <strong>your</strong> Template Marketplace and My Templates, but never in another advocate&apos;s marketplace or search. The original file is preserved and editing creates a separate working copy.
              </div>
              <div className="modal-actions" style={{ marginTop: '18px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setUploadOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || !file}>{saving ? 'Uploading...' : 'Upload Template'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit modal */}
      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Edit Template Details</h2>
              <button className="modal-close" onClick={() => setEditing(null)}>✕</button>
            </div>
            <form onSubmit={submitEdit}>
              <div className="form-group">
                <label className="form-label required">Name (English)</label>
                <input className="form-input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
              </div>
              <div className="form-group">
                <label className="form-label">Name (Tamil)</label>
                <input className="form-input" lang="ta" value={editForm.nameTA || ''} onChange={(e) => setEditForm({ ...editForm, nameTA: e.target.value })} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label required">Category</label>
                  <select className="form-select" value={editForm.categoryId} onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value })}>
                    <option value="">Choose category</option>
                    {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Platform fee</label>
                  <div className="form-input" style={{ display: 'flex', alignItems: 'center', color: 'var(--text-muted)' }}>
                    {editing?.platformFeeLabel || 'Set by the administrator'}
                  </div>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-textarea" rows={3} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
              </div>
              <div className="modal-actions" style={{ marginTop: '18px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Replace modal */}
      {replaceTarget && (
        <div className="modal-overlay" onClick={() => setReplaceTarget(null)}>
          <div className="modal" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Replace Original File</h2>
              <button className="modal-close" onClick={() => setReplaceTarget(null)}>✕</button>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '12px' }}>
              The previous file stays available as a template version. Existing working copies are unaffected.
            </p>
            <form onSubmit={submitReplace}>
              <input type="file" accept=".docx" className="form-input" onChange={(e) => setReplaceFile(e.target.files?.[0] || null)} required />
              <div className="modal-actions" style={{ marginTop: '18px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setReplaceTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || !replaceFile}>{saving ? 'Replacing...' : 'Replace File'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview modal */}
      {preview && (
        <div className="modal-overlay" onClick={() => setPreview(null)}>
          <div className="modal" style={{ maxWidth: '760px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Preview — {preview.name}</h2>
              <button className="modal-close" onClick={() => setPreview(null)}>✕</button>
            </div>
            <div
              style={{ background: '#fff', color: '#111', padding: '24px', maxHeight: '440px', overflowY: 'auto', fontFamily: 'Times New Roman, serif', lineHeight: 1.6 }}
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Notice({ tone, text }: { tone: 'danger' | 'success'; text: string }) {
  const color = tone === 'danger' ? 'var(--status-danger)' : 'var(--status-success)';
  return (
    <div style={{ background: 'rgba(255,255,255,0.03)', borderLeft: `4px solid ${color}`, padding: '10px 16px', marginBottom: '14px', color, fontSize: '0.85rem' }}>
      {text}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ padding: '16px 18px' }}>
      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
      <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--gold-shine)', marginTop: '4px' }}>{value}</div>
    </div>
  );
}

function formatSize(bytes: number) {
  if (!bytes) return '—';
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}


