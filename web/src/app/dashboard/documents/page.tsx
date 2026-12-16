'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  documentsAPI,
  documentTemplatesAPI,
  documentPaymentsAPI,
} from '@/lib/api';
import { openRazorpayCheckout } from '@/lib/razorpay';

const DOC_TYPES = [
  'ALL',
  'MAIN_PETITION',
  'PETITION',
  'AFFIDAVIT',
  'COUNTER_AFFIDAVIT',
  'WRITTEN_STATEMENT',
  'APPEAL',
  'NOTICE',
  'MEMO',
  'OTHER',
];

export default function DocumentsPage() {
  const [tab, setTab] = useState<'documents' | 'templates' | 'payments'>('documents');

  // Documents State
  const [docs, setDocs] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>({});
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');

  // Templates State
  const [templates, setTemplates] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('ALL');
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templateSearch, setTemplateSearch] = useState('');

  // Payment History State
  const [payments, setPayments] = useState<any[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [receiptModalPayment, setReceiptModalPayment] = useState<any>(null);

  // Template Preview Modal
  const [previewTemplate, setPreviewTemplate] = useState<any>(null);

  // Upload Template Modal
  const [uploadTplModal, setUploadTplModal] = useState(false);
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('Affidavit');
  const [tplDesc, setTplDesc] = useState('');
  const [uploadingTpl, setUploadingTpl] = useState(false);

  // ₹10 Download Payment Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [targetPayDoc, setTargetPayDoc] = useState<any>(null);
  const [pendingFormat, setPendingFormat] = useState<'docx' | 'pdf'>('docx');
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [payAmountLabel, setPayAmountLabel] = useState('₹10.00');
  const [paymentSuccess, setPaymentSuccess] = useState<any>(null);

  // Document rename / delete
  const [renameDoc, setRenameDoc] = useState<any>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteDoc, setDeleteDoc] = useState<any>(null);
  const [docActionBusy, setDocActionBusy] = useState(false);
  const [docNotice, setDocNotice] = useState('');

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const data = await documentsAPI.list({
        type: type !== 'ALL' ? type : undefined,
        search: search || undefined,
        isTemplate: false,
      });
      setDocs(data.data || []);
      setMeta(data.meta || {});
    } catch {
      setDocs([]);
    } finally {
      setLoadingDocs(false);
    }
  }, [type, search]);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const [cats, tpls] = await Promise.all([
        documentTemplatesAPI.categories(),
        documentTemplatesAPI.list({
          category: selectedCatFilter !== 'ALL' ? selectedCatFilter : undefined,
          search: templateSearch || undefined,
        }),
      ]);
      setCategories(cats || []);
      setTemplates(tpls.data || tpls || []);
    } catch {
      setTemplates([]);
    } finally {
      setLoadingTemplates(false);
    }
  }, [selectedCatFilter, templateSearch]);

  const loadPayments = useCallback(async () => {
    setLoadingPayments(true);
    try {
      const history = await documentPaymentsAPI.history();
      setPayments(Array.isArray(history) ? history : []);
    } catch {
      setPayments([]);
    } finally {
      setLoadingPayments(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'documents') {
      const t = setTimeout(loadDocuments, 250);
      return () => clearTimeout(t);
    } else if (tab === 'templates') {
      loadTemplates();
    } else if (tab === 'payments') {
      loadPayments();
    }
  }, [tab, loadDocuments, loadTemplates, loadPayments]);

  const submitRename = async () => {
    if (!renameDoc) return;
    const name = renameValue.trim();
    if (!name) return;
    setDocActionBusy(true);
    try {
      await documentsAPI.update(renameDoc.id, { name });
      setRenameDoc(null);
      setDocNotice('Document renamed.');
      await loadDocuments();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Could not rename the document');
    } finally {
      setDocActionBusy(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteDoc) return;
    setDocActionBusy(true);
    try {
      await documentsAPI.delete(deleteDoc.id);
      setDeleteDoc(null);
      setDocNotice('Document deleted. Your paid transaction records are preserved.');
      await loadDocuments();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Could not delete the document');
    } finally {
      setDocActionBusy(false);
    }
  };

  const fmtSize = (bytes: number) =>
    !bytes
      ? '—'
      : bytes > 1024 * 1024
      ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  const fmtDate = (d: string) =>
    !d
      ? '—'
      : new Date(d).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });

  const getMimeIcon = (mime: string) => {
    if (mime?.includes('pdf')) return '📄';
    if (mime?.includes('word') || mime?.includes('doc')) return '📝';
    if (mime?.includes('image')) return '🖼';
    return '📎';
  };

  // Download logic with ₹10 check
  const handleDocumentDownload = async (doc: any, format: 'docx' | 'pdf') => {
    setErrorMsg('');
    if (doc.isGenerated && doc.paymentStatus !== 'PAID') {
      setTargetPayDoc(doc);
      setPendingFormat(format);
      setPayModalOpen(true);
      loadPayAmount(doc.id);
      return;
    }

    try {
      const blob =
        format === 'pdf'
          ? await documentsAPI.downloadPdf(doc.id)
          : await documentsAPI.download(doc.id, 'docx');
      saveBlob(blob, `${(doc.name || 'document').replace(/[^A-Za-z0-9_-]+/g, '_')}.${format}`);
    } catch (err: any) {
      if (err?.response?.status === 402) {
        setTargetPayDoc(doc);
        setPendingFormat(format);
        setPayModalOpen(true);
        setPayAmountLabel(err?.response?.data?.amountLabel || '₹10.00');
      } else {
        alert(err?.response?.data?.message || 'Download failed');
      }
    }
  };

  const loadPayAmount = async (documentId: string) => {
    try {
      const status = await documentPaymentsAPI.documentStatus(documentId);
      setPayAmountLabel(status?.priceLabel || status?.amountLabel || '₹10.00');
    } catch {
      setPayAmountLabel('₹10.00');
    }
  };

  const downloadConfirmedPayment = async () => {
    if (!paymentSuccess) return;
    try {
      const blob =
        paymentSuccess.format === 'pdf'
          ? await documentsAPI.downloadPdf(paymentSuccess.documentId)
          : await documentsAPI.download(paymentSuccess.documentId, 'docx');
      const safe = (paymentSuccess.documentName || 'document').replace(/[^A-Za-z0-9_-]+/g, '_');
      saveBlob(blob, `${safe}.${paymentSuccess.format || 'docx'}`);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Could not download the document.');
    }
  };

  const downloadPurchased = async (payment: any) => {    try {
      const blob = await documentsAPI.download(payment.documentId, 'docx');
      saveBlob(blob, `${(payment.documentName || 'document').replace(/[^A-Za-z0-9_-]+/g, '_')}.docx`);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Could not download this purchased document.');
    }
  };

  const saveBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Pay ₹10 for download
  const handlePayAndDownload = async () => {
    if (!targetPayDoc) return;
    setPaymentProcessing(true);
    setErrorMsg('');

    try {
      const order = await documentPaymentsAPI.createOrder(targetPayDoc.id);

      if (order.alreadyPaid) {
        setPayModalOpen(false);
        setPaymentProcessing(false);
        handleDocumentDownload(targetPayDoc, pendingFormat);
        loadDocuments();
        return;
      }

      if (!order.keyId) {
        throw new Error(
          'Razorpay keys are not configured in api/.env. Please configure RAZORPAY_KEY_ID.'
        );
      }

      await openRazorpayCheckout({
        keyId: order.keyId,
        orderId: order.orderId,
        amount: order.amount || 1000,
        currency: order.currency || 'INR',
        documentId: targetPayDoc.id,
        documentName: targetPayDoc.name,
        onSuccess: async (res) => {
          try {
            const verified = await documentPaymentsAPI.verify({
              documentId: targetPayDoc.id,
              razorpay_order_id: res.razorpay_order_id,
              razorpay_payment_id: res.razorpay_payment_id,
              razorpay_signature: res.razorpay_signature,
            });

            if (verified.verified) {
              setPayModalOpen(false);
              setPaymentProcessing(false);
              loadDocuments();
              // Show the official confirmation screen. The download stays
              // locked until this server-verified success response arrives.
              setPaymentSuccess({
                documentId: targetPayDoc.id,
                documentName: verified.documentName || targetPayDoc.name,
                paymentId: verified.paymentId || res.razorpay_payment_id,
                orderId: verified.orderId || res.razorpay_order_id,
                amount: verified.amount,
                amountLabel: verified.amountLabel || payAmountLabel,
                paidAt: verified.paidAt || new Date().toISOString(),
                format: pendingFormat,
              });
            } else {
              setErrorMsg('Payment verification failed on the server.');
              setPaymentProcessing(false);
            }
          } catch (verErr: any) {
            setErrorMsg(verErr?.response?.data?.message || 'Payment verification failed');
            setPaymentProcessing(false);
          }
        },
        onDismiss: () => {
          // Closing the checkout is not a failure. If the user completed the
          // payment, the webhook/reconciliation will still confirm it.
          setPaymentProcessing(false);
          setErrorMsg(
            'Checkout was closed before payment completed. If money was debited, Razorpay will confirm it automatically. You can retry safely.',
          );
        },
        onError: (err) => {
          const msg =
            err instanceof Error
              ? err.message
              : typeof err === 'object' && err !== null && 'description' in err && typeof (err as { description?: unknown }).description === 'string'
                ? (err as { description: string }).description
                : 'Payment was cancelled or encountered an error';
          setErrorMsg(msg);
          setPaymentProcessing(false);
        },
      });
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to initiate payment');
      setPaymentProcessing(false);
    }
  };

  // Upload Template
  const handleUploadTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplFile) return;
    setUploadingTpl(true);
    try {
      const fd = new FormData();
      fd.append('file', tplFile);
      fd.append('name', tplName || tplFile.name.replace(/\.[^/.]+$/, ''));
      fd.append('category', tplCategory);
      const matchedCategory = categories.find((c) => c.name === tplCategory);
      if (matchedCategory?.id) fd.append('categoryId', matchedCategory.id);
      fd.append('description', tplDesc);

      // Advocate uploads are always private. Publishing to the global
      // marketplace template library is an administrator-only operation in the
      // dedicated Admin Portal.
      await documentTemplatesAPI.uploadPrivate(fd);

      setUploadTplModal(false);
      setTplFile(null);
      setTplName('');
      setTplDesc('');
      loadTemplates();
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Failed to upload template');
    } finally {
      setUploadingTpl(false);
    }
  };

  return (
    <div>
      {/* ─── Top Page Header ────────────────────────────────────────── */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Legal Documents &amp; Templates</h1>
          <p className="page-subtitle">
            Template-based document creation, Word-style editing, and securely paid downloads
          </p>
        </div>

        <div className="page-actions">
          <Link href="/dashboard/documents/new" className="btn btn-primary">
            <PlusIcon /> Create Document
          </Link>
        </div>
      </div>

      {/* ─── Navigation Tabs ────────────────────────────────────────── */}
      <div className="tabs" style={{ marginBottom: '20px' }}>
        <button
          type="button"
          className={`tab ${tab === 'documents' ? 'active' : ''}`}
          onClick={() => setTab('documents')}
        >
          📄 My Documents ({meta.total || docs.length})
        </button>
        <button
          type="button"
          className={`tab ${tab === 'templates' ? 'active' : ''}`}
          onClick={() => setTab('templates')}
        >
          🏛 Legal Template Library
        </button>
        <button
          type="button"
          className={`tab ${tab === 'payments' ? 'active' : ''}`}
          onClick={() => setTab('payments')}
        >
          💳 Purchases &amp; Downloads
        </button>
      </div>

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 1: MY DOCUMENTS                                          */}
      {/* ───────────────────────────────────────────────────────────── */}
      {tab === 'documents' && (
        <>
          {docNotice && (
            <div className="form-hint" style={{ color: 'var(--status-success)', marginBottom: 10 }}>
              {docNotice}
            </div>
          )}
          <div className="card mb-4" style={{ padding: '14px 20px' }}>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="search-wrapper" style={{ flex: 1, minWidth: '220px' }}>
                <span className="search-icon">
                  <SearchSvg />
                </span>
                <input
                  className="search-input"
                  placeholder="Search by document name or case..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                className="form-select"
                style={{ width: 'auto' }}
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'ALL' ? 'All Document Types' : t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loadingDocs ? (
            <div className="loading-page">
              <div className="spinner" />
            </div>
          ) : docs.length === 0 ? (
            <div className="card">
              <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
                <div style={{ fontSize: '3rem', marginBottom: '12px' }}>📄</div>
                <h3>No documents created yet</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>
                  Generate a court-ready document from our pre-stored legal template library
                </p>
                <Link href="/dashboard/documents/new" className="btn btn-primary">
                  Start Document Creation Wizard
                </Link>
              </div>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Type / Category</th>
                    <th>Linked Case</th>
                    <th>Status &amp; Payment</th>
                    <th>Size</th>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span style={{ fontSize: '1.3rem' }}>{getMimeIcon(d.mimeType)}</span>
                          <div>
                            <Link
                              href={`/dashboard/documents/${d.id}`}
                              style={{
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                fontSize: '0.875rem',
                                textDecoration: 'none',
                              }}
                            >
                              {d.name}
                            </Link>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              {d.originalName} · v{d.currentVersion || 1}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="badge badge-info">{d.category || d.type?.replace(/_/g, ' ')}</span>
                      </td>

                      <td>
                        {d.caseId ? (
                          <Link
                            href={`/dashboard/cases/${d.caseId}`}
                            style={{ color: 'var(--gold-primary)', fontSize: '0.82rem' }}
                          >
                            View Case
                          </Link>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Independent</span>
                        )}
                      </td>

                      <td>
                        {d.isGenerated ? (
                          <span
                            className={`badge ${d.paymentStatus === 'PAID' ? 'badge-success' : 'badge-warning'}`}
                            style={{ fontSize: '0.7rem' }}
                          >
                            {d.paymentStatus === 'PAID' ? '✓ PAID' : 'DRAFT · UNPAID'}
                          </span>
                        ) : (
                          <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>
                            UPLOADED
                          </span>
                        )}
                      </td>

                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{fmtSize(d.fileSize)}</td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{fmtDate(d.createdAt)}</td>

                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{ display: 'inline-flex', gap: '6px' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Link
                            href={`/dashboard/documents/${d.id}`}
                            className="btn btn-secondary btn-sm"
                            title="Open in Microsoft Word-Style Editor"
                          >
                            ✏ Edit
                          </Link>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleDocumentDownload(d, 'docx')}
                            title="Download DOCX"
                          >
                            DOCX
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleDocumentDownload(d, 'pdf')}
                            title="Download PDF"
                          >
                            PDF
                          </button>

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => {
                              setRenameDoc(d);
                              setRenameValue(d.name || '');
                            }}
                            title="Rename document"
                          >
                            Rename
                          </button>

                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteDoc(d)}
                            title="Delete document"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 2: CENTRAL TEMPLATE LIBRARY                              */}
      {/* ───────────────────────────────────────────────────────────── */}
      {tab === 'templates' && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '16px',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div className="search-wrapper" style={{ flex: 1, minWidth: '240px' }}>
              <span className="search-icon">
                <SearchSvg />
              </span>
              <input
                className="search-input"
                placeholder="Search legal templates..."
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setUploadTplModal(true)}
              style={{ fontSize: '0.85rem' }}
            >
              + Upload DOCX Template
            </button>
          </div>

          {/* Category Filter Pills */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              overflowX: 'auto',
              paddingBottom: '12px',
              marginBottom: '16px',
            }}
          >
            <button
              type="button"
              className={`btn ${selectedCatFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
              onClick={() => setSelectedCatFilter('ALL')}
            >
              All Categories
            </button>
            {categories.map((c) => (
              <button
                key={c.id || c.name}
                type="button"
                className={`btn ${selectedCatFilter === c.name ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setSelectedCatFilter(c.name)}
              >
                {c.name} {c.templateCount !== undefined ? `(${c.templateCount})` : ''}
              </button>
            ))}
          </div>

          {loadingTemplates ? (
            <div className="loading-page">
              <div className="spinner" />
            </div>
          ) : templates.length === 0 ? (
            <div className="card">
              <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
                <div style={{ fontSize: '3rem', marginBottom: '12px' }}>🏛</div>
                <h3>No templates found</h3>
                <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>
                  Upload your office legal templates to reuse across multiple cases
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setUploadTplModal(true)}
                >
                  Upload Original DOCX Template
                </button>
              </div>
            </div>
          ) : (
            <div className="doc-template-grid">
              {templates.map((tpl) => (
                <div key={tpl.id} className="doc-template-card">
                  <div className="doc-template-badge-row">
                    <span className={tpl.scope === 'GLOBAL' ? 'doc-badge-global' : 'doc-badge-private'}>
                      {tpl.scope === 'GLOBAL' ? 'Court Standard' : 'Personal Template'}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      v{tpl.version || 1}
                    </span>
                  </div>

                  <h3 className="doc-template-name">{tpl.name}</h3>
                  <div style={{ fontSize: '0.75rem', color: 'var(--gold-primary)', marginBottom: '6px' }}>
                    {tpl.category}
                  </div>
                  <p className="doc-template-desc">{tpl.description || 'Court-tested legal format'}</p>

                  <div className="doc-template-meta">
                    <span>⚡ {tpl.placeholderCount || 0} Auto-fill fields</span>
                    <span>· {fmtSize(tpl.fileSize)}</span>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPreviewTemplate(tpl)}
                      style={{ flex: 1 }}
                    >
                      👁 Preview
                    </button>

                    <Link
                      href={`/dashboard/documents/new?templateId=${tpl.id}`}
                      className="btn btn-primary btn-sm"
                      style={{ flex: 2, textAlign: 'center' }}
                    >
                      Generate Draft →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 3: PAYMENT HISTORY                                        */}
      {/* ───────────────────────────────────────────────────────────── */}
      {tab === 'payments' && (
        <>
          <div className="card mb-4">
            <div className="section-header">
              <div>
                <h2>Purchases &amp; Download History</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Every verified download payment, its receipt reference and re-download access
                </p>
              </div>
              <div className="section-header-line" />
            </div>

            {loadingPayments ? (
              <div className="loading-page">
                <div className="spinner" />
              </div>
            ) : payments.length === 0 ? (
              <div className="empty-state" style={{ padding: '50px 20px', textAlign: 'center' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>💳</div>
                <h3>No payment records found</h3>
                <p style={{ color: 'var(--text-muted)' }}>
                  When you pay to download a generated document, your transaction receipts and re-download access appear here.
                </p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Amount Paid</th>
                      <th>Transaction / Razorpay ID</th>
                      <th>Order ID</th>
                      <th>Payment Date</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.documentName || 'Legal Document'}</strong>
                          {p.sourceTemplateName && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              from “{p.sourceTemplateName}”
                            </div>
                          )}
                        </td>
                        <td>
                          <span style={{ color: 'var(--gold-shine)', fontWeight: 700 }}>
                            {p.amountLabel || `₹${(p.amount / 100).toFixed(2)}`}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                          {p.paymentId || 'Pending'}
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {p.orderId}
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>{fmtDate(p.paidAt || p.createdAt)}</td>
                        <td>
                          <span
                            className={`badge ${
                              p.status === 'SUCCESSFUL'
                                ? 'badge-success'
                                : p.status === 'REFUNDED'
                                  ? 'badge-info'
                                  : p.status === 'FAILED' || p.status === 'CANCELLED'
                                    ? 'badge-danger'
                                    : 'badge-warning'
                            }`}
                          >
                            {p.status === 'SUCCESSFUL' ? 'SUCCESSFUL' : p.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            {p.downloadAvailable && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => downloadPurchased(p)}
                              >
                                Download
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setReceiptModalPayment(p)}
                            >
                              🧾 Receipt
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ─── Upload DOCX Template Modal ─────────────────────────────── */}
      {uploadTplModal && (
        <div className="modal-overlay" onClick={() => setUploadTplModal(false)}>
          <div className="modal" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Upload Legal Template (DOCX)</h2>
              <button className="modal-close" onClick={() => setUploadTplModal(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={handleUploadTemplate}>
              <div style={{ display: 'grid', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label required">DOCX Template File</label>
                  <input
                    type="file"
                    accept=".docx"
                    className="form-input"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setTplFile(f);
                        if (!tplName) setTplName(f.name.replace(/\.[^/.]+$/, ''));
                      }
                    }}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label required">Template Name</label>
                  <input
                    className="form-input"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="e.g. Standard High Court Vakalatnama"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label required">Document Category</label>
                  <select
                    className="form-select"
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value)}
                  >
                    {(categories.length ? categories : [{ id: 'other', name: 'Other Documents' }]).map((cat: any) => (
                      <option key={cat.id} value={cat.name}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="Brief description of this legal format"
                  />
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: '20px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setUploadTplModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={uploadingTpl}>
                  {uploadingTpl ? 'Uploading...' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Template Preview Modal ─────────────────────────────────── */}
      {previewTemplate && (
        <div className="modal-overlay" onClick={() => setPreviewTemplate(null)}>
          <div className="modal" style={{ maxWidth: '700px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Template Preview — {previewTemplate.name}</h2>
              <button className="modal-close" onClick={() => setPreviewTemplate(null)}>
                ✕
              </button>
            </div>
            <div
              style={{
                background: '#fff',
                color: '#111',
                padding: '24px',
                borderRadius: 'var(--border-radius-sm)',
                maxHeight: '400px',
                overflowY: 'auto',
                fontFamily: 'Times New Roman, serif',
                whiteSpace: 'pre-wrap',
                fontSize: '0.9rem',
                lineHeight: 1.6,
              }}
            >
              {previewTemplate.previewText ||
                'This original DOCX template retains original layout, font formatting, and court margins.'}
            </div>
            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {previewTemplate.placeholderCount || 0} Auto-fill fields
              </span>
              <Link
                href={`/dashboard/documents/new?templateId=${previewTemplate.id}`}
                className="btn btn-primary"
              >
                Use This Template →
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ─── ₹10 Pay-Per-Document Razorpay Modal ────────────────────── */}
      {payModalOpen && targetPayDoc && (
        <div className="payment-modal-overlay">
          <div className="payment-modal-card">
            <button
              onClick={() => setPayModalOpen(false)}
              style={{
                position: 'absolute',
                top: '16px',
                right: '16px',
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '1.2rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>

            <div className="payment-seal-badge">⚖</div>
            <span className="payment-amount-tag">Official Legal Document Download</span>
            <div className="payment-amount-display">{payAmountLabel}</div>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
              One-time fee for <strong>{targetPayDoc.name}</strong>
            </p>

            <div className="payment-features-list">
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>
                  Unlocks <strong>both DOCX and PDF</strong> downloads
                </span>
              </div>
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>No monthly subscription required</span>
              </div>
              <div className="payment-feature-item">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Edit &amp; re-download anytime without paying twice</span>
              </div>
            </div>

            {errorMsg && (
              <div
                style={{
                  background: 'rgba(239,83,80,0.12)',
                  color: 'var(--status-danger)',
                  fontSize: '0.8rem',
                  padding: '8px 12px',
                  borderRadius: 'var(--border-radius-sm)',
                  marginBottom: '14px',
                }}
              >
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={handlePayAndDownload}
              disabled={paymentProcessing}
              style={{
                width: '100%',
                padding: '14px',
                fontSize: '1.05rem',
                fontWeight: 700,
                justifyContent: 'center',
              }}
            >
              {paymentProcessing ? 'Connecting to Razorpay...' : `Pay ${payAmountLabel} & Unlock Download`}
            </button>
          </div>
        </div>
      )}

      {/* ─── Payment success confirmation ──────────────────────────── */}
      {paymentSuccess && (
        <div className="modal-overlay" onClick={() => setPaymentSuccess(null)}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Payment Successful</h2>
              <button className="modal-close" onClick={() => setPaymentSuccess(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div style={{ textAlign: 'center', marginBottom: 18 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: '50%',
                    background: 'rgba(56,142,60,0.14)',
                    color: 'var(--status-success)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.7rem',
                    fontWeight: 700,
                  }}
                >
                  ✓
                </div>
                <p style={{ marginTop: 10, color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                  Your payment was verified by Razorpay. The document download is now unlocked.
                </p>
              </div>

              <div style={{ display: 'grid', gap: 10, fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Document</span>
                  <strong style={{ textAlign: 'right' }}>{paymentSuccess.documentName}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Amount paid</span>
                  <strong>{paymentSuccess.amountLabel || `₹${((Number(paymentSuccess.amount) || 0) / 100).toFixed(2)}`}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Razorpay Payment ID</span>
                  <span style={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'right' }}>{paymentSuccess.paymentId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Razorpay Order ID</span>
                  <span style={{ fontFamily: 'monospace', wordBreak: 'break-all', textAlign: 'right' }}>{paymentSuccess.orderId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ color: 'var(--text-muted)' }}>Date &amp; time</span>
                  <span>{new Date(paymentSuccess.paidAt).toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setPaymentSuccess(null)}>Close</button>
              <button className="btn btn-primary" onClick={downloadConfirmedPayment}>
                Download {String(paymentSuccess.format || 'docx').toUpperCase()}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Rename / Delete document modals ───────────────────────── */}
      {renameDoc && (
        <div className="modal-overlay" onClick={() => setRenameDoc(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Rename document</h2>
              <button className="modal-close" onClick={() => setRenameDoc(null)}>✕</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label required">Document name</label>
                <input className="form-input" value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setRenameDoc(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={submitRename} disabled={docActionBusy || !renameValue.trim()}>
                {docActionBusy ? 'Saving…' : 'Save name'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteDoc && (
        <div className="modal-overlay" onClick={() => setDeleteDoc(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Delete document?</h2>
              <button className="modal-close" onClick={() => setDeleteDoc(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p>
                Are you sure you want to delete <strong>{deleteDoc.name}</strong>? This action cannot be undone.
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Your paid transaction records and download history are kept for audit and reporting. The original
                template is never deleted.
              </p>
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setDeleteDoc(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={submitDelete} disabled={docActionBusy}>
                {docActionBusy ? 'Deleting…' : 'Delete document'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Receipt Modal ─────────────────────────────────────────── */}
      {receiptModalPayment && (
        <div className="modal-overlay" onClick={() => setReceiptModalPayment(null)}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Payment Receipt</h2>
              <button className="modal-close" onClick={() => setReceiptModalPayment(null)}>
                ✕
              </button>
            </div>
            <div
              style={{
                background: '#fff',
                color: '#111',
                padding: '24px',
                borderRadius: 'var(--border-radius-sm)',
                border: '1px solid #ddd',
                fontFamily: 'Inter, sans-serif',
              }}
            >
              <div style={{ textAlign: 'center', borderBottom: '1px solid #eee', paddingBottom: '12px' }}>
                <h3 style={{ fontSize: '1.1rem', margin: 0, color: '#111' }}>ADVOCATE DESK</h3>
                <p style={{ fontSize: '0.75rem', color: '#666' }}>Digital Law Office Ecosystem · Receipt</p>
              </div>

              <div style={{ display: 'grid', gap: '8px', fontSize: '0.82rem', margin: '16px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#666' }}>Document:</span>
                  <strong>{receiptModalPayment.documentName || 'Legal Document'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#666' }}>Payment ID:</span>
                  <span style={{ fontFamily: 'monospace' }}>{receiptModalPayment.paymentId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#666' }}>Order ID:</span>
                  <span style={{ fontFamily: 'monospace' }}>{receiptModalPayment.orderId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#666' }}>Date:</span>
                  <span>{new Date(receiptModalPayment.paidAt || receiptModalPayment.createdAt).toLocaleString('en-IN')}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '1px dashed #ccc',
                    paddingTop: '10px',
                    marginTop: '6px',
                    fontSize: '1rem',
                  }}
                >
                  <span>Amount Paid:</span>
                  <strong style={{ color: '#2E7D32' }}>
                    ₹{(receiptModalPayment.amount / 100).toFixed(2)}
                  </strong>
                </div>
              </div>

              <div style={{ textAlign: 'center', fontSize: '0.72rem', color: '#888', marginTop: '14px' }}>
                Status: {receiptModalPayment.status} (Verified by Razorpay) · Unlocks both DOCX &amp; PDF formats
              </div>
              <div style={{ textAlign: 'center', fontSize: '0.7rem', color: '#999', marginTop: '6px' }}>
                Payment confirmation record only. This is not a tax invoice.
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: '16px', justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                🖨 Print Receipt
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setReceiptModalPayment(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PlusIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

const SearchSvg = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.35-4.35" />
  </svg>
);
