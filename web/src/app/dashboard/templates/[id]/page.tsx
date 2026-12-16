'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { documentTemplatesAPI, documentsAPI } from '@/lib/api';
import { formatPracticeDate } from '@/lib/datetime';

export default function TemplateDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = String(params?.id || '');

  const [template, setTemplate] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [html, setHtml] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Incorrect legal content');
  const [reportDetails, setReportDetails] = useState('');
  const [reportMessage, setReportMessage] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    documentTemplatesAPI
      .get(id)
      .then((data) => {
        setTemplate(data);
        return documentTemplatesAPI.preview(id);
      })
      .then((preview) => setHtml(preview?.html || ''))
      .catch((err) => setError(err?.response?.data?.message || 'Template not found'))
      .finally(() => setLoading(false));
  }, [id]);

  const useTemplate = async () => {
    if (!template) return;
    setOpening(true);
    setError('');
    try {
      const created = await documentsAPI.generate({ templateId: template.id, name: template.name });
      router.push(`/dashboard/documents/${created.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not create the working copy');
      setOpening(false);
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportMessage('');
    try {
      await documentTemplatesAPI.report(id, { reason: reportReason, details: reportDetails });
      setReportOpen(false);
      setReportDetails('');
      setReportMessage('Thank you — your report has been sent to the platform administrator.');
    } catch (err: any) {
      setReportMessage(err?.response?.data?.message || 'Could not submit the report');
    }
  };

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;

  if (!template) {
    return (
      <div className="card">
        <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
          <h3>Template not available</h3>
          <p style={{ color: 'var(--text-muted)' }}>{error || 'It may have been unpublished or removed.'}</p>
          <Link href="/dashboard/templates" className="btn btn-primary" style={{ marginTop: '12px' }}>
            ← Back to Marketplace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <div className="page-header">
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
            <Link href="/dashboard/templates" style={{ color: 'var(--gold-primary)' }}>Marketplace</Link>
            {' / '}
            {template.category || 'Other Documents'}
          </div>
          <h1 className="page-title">{template.name}</h1>
          {template.nameTA && (
            <p style={{ fontSize: '1.05rem', color: 'var(--gold-primary)', marginTop: '4px', marginBottom: '2px' }}>
              {template.nameTA}
            </p>
          )}
          <p className="page-subtitle">
            {template.description || 'Original legal template uploaded to Advocate Desk.'}
          </p>
        </div>
        <div className="page-actions" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {!template.isOwner && (
            <button type="button" className="btn btn-secondary" onClick={() => setReportOpen(true)}>
              ⚑ Report
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={useTemplate} disabled={opening}>
            {opening ? 'Opening editor...' : 'Open & Edit →'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ color: 'var(--status-danger)', marginBottom: '14px', fontSize: '0.85rem' }}>{error}</div>
      )}
      {reportMessage && (
        <div className="card" style={{ padding: '12px 18px', marginBottom: '14px', fontSize: '0.85rem', color: 'var(--status-success)' }}>
          {reportMessage}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 320px', gap: '20px', alignItems: 'start' }}>
        <div className="card" style={{ padding: '20px' }}>
          <div className="section-header" style={{ marginBottom: '12px' }}>
            <div>
              <h2>Original Document Preview</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                The original upload is never modified. Opening it creates your own independent working copy.
              </p>
            </div>
            <div className="section-header-line" />
          </div>
          <div
            style={{
              background: '#fff',
              color: '#111',
              padding: '28px',
              borderRadius: 'var(--border-radius-sm)',
              maxHeight: '640px',
              overflowY: 'auto',
              fontFamily: 'Times New Roman, serif',
              fontSize: '0.92rem',
              lineHeight: 1.65,
            }}
            dangerouslySetInnerHTML={{ __html: previewLoading ? '<em>Loading…</em>' : html || '<em>Preview unavailable.</em>' }}
          />
        </div>

        <div className="card" style={{ padding: '20px' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '14px' }}>Template Details</h2>
          <dl style={{ display: 'grid', gap: '10px', fontSize: '0.84rem' }}>
            <Row label="Uploaded by" value={template.uploader?.name || (template.authorType === 'admin' ? 'Advocate Desk' : 'Advocate')} />
            <Row label="Template type" value={template.ownership === 'ADMIN' || template.authorType === 'admin' ? 'Admin Template' : 'My Template'} />
            <Row label="Category" value={template.category || 'Other Documents'} />
            <Row label="Language" value={template.language || 'English'} />
            <Row label="Uploaded on" value={formatPracticeDate(template.uploadedAt || template.createdAt)} />
            <Row label="Download price" value={template.priceLabel || 'Free'} />
            <Row label="File size" value={formatSize(template.fileSize)} />
            <Row label="Version" value={`v${template.version || 1}`} />
            <Row label="Downloads" value={String(template.downloadCount || 0)} />
            <Row label="Status" value={template.availability === 'ARCHIVED' ? 'ARCHIVED' : template.listingStatus || (template.isActive ? 'LISTED' : 'UNPUBLISHED')} />
            {template.moderationNote && <Row label="Moderation note" value={template.moderationNote} />}
          </dl>

          <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '16px 0' }} />

          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--text-secondary)' }}>How it works</strong>
            <ol style={{ paddingLeft: '18px', marginTop: '8px' }}>
              <li>Open the template to create your private working copy.</li>
              <li>Edit names, court details, case numbers and any other text in the Word editor.</li>
              <li>Preview the finished document.</li>
              <li>Pay the displayed download price (verified on the server).</li>
              <li>Download the final editable Word document.</li>
            </ol>
          </div>

          {template.isOwner && (
            <Link href="/dashboard/templates/mine" className="btn btn-secondary btn-sm" style={{ width: '100%', justifyContent: 'center', marginTop: '14px' }}>
              Manage this template
            </Link>
          )}
        </div>
      </div>

      {reportOpen && (
        <div className="modal-overlay" onClick={() => setReportOpen(false)}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Report Template</h2>
              <button className="modal-close" onClick={() => setReportOpen(false)}>✕</button>
            </div>
            <form onSubmit={submitReport}>
              <div className="form-group">
                <label className="form-label required">Reason</label>
                <select className="form-select" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
                  <option>Incorrect legal content</option>
                  <option>Plagiarised content</option>
                  <option>Offensive or inappropriate content</option>
                  <option>Broken or unreadable file</option>
                  <option>Wrong template / misleading name</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Details</label>
                <textarea className="form-textarea" rows={4} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} />
              </div>
              <div className="modal-actions" style={{ marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setReportOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Submit Report</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt style={{ color: 'var(--text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0, color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>{value}</dd>
    </>
  );
}

function formatSize(bytes: number) {
  if (!bytes) return '—';
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
