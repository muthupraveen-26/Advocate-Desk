'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  marketplaceTemplatesAPI,
  documentTemplatesAPI,
  documentsAPI,
} from '@/lib/api';
import { formatPracticeDate } from '@/lib/datetime';

/**
 * Legal Template Marketplace.
 *
 * Shows two eligible groups in one place:
 *  - published platform (admin) templates, and
 *  - the signed-in advocate's own personal uploads.
 * Another advocate's personal templates are excluded by the backend query, not
 * by client-side filtering. The exact search match always appears first and is
 * never substituted with generated content.
 */
export default function TemplateMarketplacePage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [exact, setExact] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [ownership, setOwnership] = useState<'all' | 'admin' | 'mine'>('all');

  const [preview, setPreview] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);

  useEffect(() => {
    documentTemplatesAPI.categories().then(setCategories).catch(() => null);
  }, []);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, exact, categoryId, ownership]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await marketplaceTemplatesAPI.search({
        q: search.trim() || undefined,
        exact: exact || undefined,
        categoryId: categoryId || undefined,
        authorType: ownership === 'all' ? undefined : ownership === 'admin' ? 'admin' : 'advocate',
      });
      setTemplates(Array.isArray(rows) ? rows : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load the template marketplace');
      setTemplates([]);
    } finally {
      setLoading(false);
    }
  };

  const openPreview = async (tpl: any) => {
    setPreview({ ...tpl, html: '' });
    setPreviewLoading(true);
    try {
      const data = await documentTemplatesAPI.preview(tpl.id);
      setPreview({ ...tpl, html: data?.html || '' });
    } catch (err: any) {
      setPreview({ ...tpl, html: '' });
    } finally {
      setPreviewLoading(false);
    }
  };

  const useTemplate = async (tpl: any) => {
    setStartingId(tpl.id);
    setError('');
    try {
      const created = await documentsAPI.generate({
        templateId: tpl.id,
        name: tpl.name,
      });
      router.push(`/dashboard/documents/${created.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not create your working copy');
      setStartingId(null);
    }
  };

  const visible = templates;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Legal Template Marketplace</h1>
          <p className="page-subtitle">
            Browse platform templates and your own uploaded templates in one place — search in English or Tamil, open the original, edit your details, preview and download.
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <Link href="/dashboard/templates/mine" className="btn btn-secondary">
            My Templates
          </Link>
        </div>
      </div>

      {error && (
        <div
          style={{
            background: 'rgba(239,83,80,0.12)',
            borderLeft: '4px solid var(--status-danger)',
            borderRadius: 'var(--border-radius)',
            padding: '12px 18px',
            marginBottom: '16px',
            color: 'var(--status-danger)',
            fontSize: '0.875rem',
          }}
        >
          {error}
        </div>
      )}

      {/* Search + filters */}
      <div className="card mb-4" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="search-wrapper" style={{ flex: 1, minWidth: '260px' }}>
            <span className="search-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
            </span>
            <input
              className="search-input"
              placeholder="Search by exact or partial template name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="form-select"
            style={{ width: 'auto' }}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>{cat.nameTA ? `${cat.name} / ${cat.nameTA}` : cat.name}</option>
            ))}
          </select>

          <select
            className="form-select"
            style={{ width: 'auto' }}
            value={ownership}
            onChange={(e) => setOwnership(e.target.value as 'all' | 'admin' | 'mine')}
          >
            <option value="all">All templates</option>
            <option value="admin">Admin templates</option>
            <option value="mine">My templates</option>
          </select>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />
            Exact name only
          </label>
        </div>
      </div>

      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : visible.length === 0 ? (
        <div className="card">
          <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🏛</div>
            <h3>No matching templates</h3>
            <p style={{ color: 'var(--text-muted)' }}>
              {search
                ? 'No uploaded template matches this name. Nothing is generated or substituted automatically.'
                : 'No templates are available yet. Upload one in My Templates or wait for an admin template to be published.'}
            </p>
            <Link href="/dashboard/templates/mine" className="btn btn-primary" style={{ marginTop: '12px' }}>
              Upload a Template
            </Link>
          </div>
        </div>
      ) : (
        <div className="doc-template-grid">
          {visible.map((tpl) => (
            <div key={tpl.id} className="doc-template-card">
              <div className="doc-template-badge-row" style={{ flexWrap: 'wrap', gap: '6px' }}>
                {tpl.isOwner || tpl.ownership === 'PERSONAL' ? (
                  <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>My Template</span>
                ) : (
                  <span className="doc-badge-global">Admin Template</span>
                )}
                <span className={`badge ${tpl.availability === 'ARCHIVED' ? 'badge-pending' : 'badge-success'}`} style={{ fontSize: '0.7rem' }}>
                  {tpl.availability === 'ARCHIVED' ? 'Archived' : 'Available'}
                </span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>v{tpl.version || 1}</span>
              </div>

              <Link href={`/dashboard/templates/${tpl.id}`} style={{ textDecoration: 'none' }}>
                <h3 className="doc-template-name">{tpl.name}</h3>
                {tpl.nameTA && (
                  <div style={{ fontSize: '0.9rem', color: 'var(--gold-primary)', marginTop: '2px', marginBottom: '4px' }}>
                    {tpl.nameTA}
                  </div>
                )}
              </Link>

              <div style={{ fontSize: '0.75rem', color: 'var(--gold-primary)', marginBottom: '6px' }}>
                {tpl.category || 'Other Documents'}
                {tpl.language ? <span style={{ color: 'var(--text-muted)' }}> · {tpl.language}</span> : null}
              </div>

              <p className="doc-template-desc">{tpl.description || 'Original uploaded legal format.'}</p>

              <div className="doc-template-meta" style={{ flexWrap: 'wrap', gap: '6px' }}>
                <span>👤 {tpl.uploader?.name || (tpl.authorType === 'admin' ? 'Advocate Desk' : 'Advocate')}</span>
                <span>· {tpl.downloadCount || 0} downloads</span>
              </div>

              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '6px' }}>
                Uploaded {formatPracticeDate(tpl.uploadedAt || tpl.createdAt)}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px' }}>
                <span className="badge badge-success" style={{ fontSize: '0.75rem' }}>
                  {tpl.priceLabel || 'Free'} to download
                </span>
                {tpl.isOwner && <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>Yours</span>}
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => openPreview(tpl)}
                >
                  👁 Preview
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 2 }}
                  onClick={() => useTemplate(tpl)}
                  disabled={startingId === tpl.id}
                >
                  {startingId === tpl.id ? 'Opening...' : 'Open & Edit →'}
                </button>
              </div>
            </div>
          ))}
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
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
              Owner: {preview.uploader?.name || (preview.authorType === 'admin' ? 'Advocate Desk' : 'Advocate')}
              {' · '}
              {preview.priceLabel || 'Free'} to download
            </div>
            <div
              style={{
                background: '#fff',
                color: '#111',
                padding: '24px',
                borderRadius: 'var(--border-radius-sm)',
                maxHeight: '420px',
                overflowY: 'auto',
                fontFamily: 'Times New Roman, serif',
                fontSize: '0.9rem',
                lineHeight: 1.6,
              }}
              dangerouslySetInnerHTML={
                previewLoading
                  ? { __html: '<em>Loading original document preview…</em>' }
                  : { __html: preview.html || '<em>Preview unavailable.</em>' }
              }
            />
            <div className="modal-actions" style={{ marginTop: '16px', justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)}>Close</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { setPreview(null); useTemplate(preview); }}
                disabled={startingId === preview.id}
              >
                {startingId === preview.id ? 'Opening...' : 'Open & Edit →'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
