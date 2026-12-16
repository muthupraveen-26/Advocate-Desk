'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, documentsAPI, documentTemplatesAPI } from '@/lib/api';

const DEFAULT_CATEGORIES = [
  { name: 'Main Petition', nameTA: 'முதல் மனு', icon: '⚖', description: 'Plaint, main petition, and original civil or criminal proceedings.' },
  { name: 'Interlocutory Application (I.A.)', nameTA: 'இடைக்கால மனு', icon: '📝', description: 'Interim stay, injunction, and interlocutory applications.' },
  { name: 'Affidavit', nameTA: 'உறுதிமொழி', icon: '📜', description: 'Sworn statements and supporting affidavits for court submissions.' },
  { name: 'Counter Affidavit', nameTA: 'எதிர் உறுதிமொழி', icon: '🛡', description: 'Reply affidavits opposing petitions and interlocutory applications.' },
  { name: 'Counter Petition', nameTA: 'எதிர் மனு', icon: '📄', description: 'Formal counter claims, replies, and respondent objections.' },
  { name: 'Written Statement', nameTA: 'எழுத்துப்பூர்வ பதில்', icon: '📑', description: 'Defendant pleadings and written defence statements.' },
  { name: 'Appeal Petition', nameTA: 'மேல்முறையீட்டு மனு', icon: '🏛', description: 'First appeals, second appeals, and criminal appeals.' },
  { name: 'Grounds of Appeal', nameTA: 'மேல்முறையீட்டு காரணங்கள்', icon: '📋', description: 'Legal questions and detailed grounds for appeal.' },
  { name: 'Legal Notice', nameTA: 'சட்ட அறிவிப்பு', icon: '✉', description: 'Statutory demand notices, cheque bounce notices, and civil claims.' },
  { name: 'Reply Notice', nameTA: 'பதில் அறிவிப்பு', icon: '↩', description: 'Formal legal replies countering demand notices.' },
  { name: 'Memo', nameTA: 'குறிப்பு', icon: '📌', description: 'Office memos, calculation memos, and formal court notes.' },
  { name: 'Other Documents', nameTA: 'இதர ஆவணங்கள்', icon: '📁', description: 'Vakalatnama, agreements, authorization letters, and custom drafts.' },
];

export default function NewDocumentPage() {
  return (
    <Suspense fallback={<div className="loading-page"><div className="spinner" /></div>}>
      <NewDocumentWizard />
    </Suspense>
  );
}

function NewDocumentWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') || '';

  // Mode: Template Wizard vs Direct Upload
  const [creationMode, setCreationMode] = useState<'template' | 'upload'>('template');

  // Wizard Steps: 1 = Category, 2 = Template, 3 = Fill Details
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Categories & Templates state
  const [categories, setCategories] = useState<any[]>(DEFAULT_CATEGORIES);
  const [selectedCategory, setSelectedCategory] = useState<any>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<any>(null);
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  // Template Preview
  const [previewTemplate, setPreviewTemplate] = useState<any>(null);

  // Step 3 Form State
  const [docName, setDocName] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState(initialCaseId);
  const [cases, setCases] = useState<any[]>([]);

  // Custom template upload modal
  const [uploadTemplateModalOpen, setUploadTemplateModalOpen] = useState(false);
  const [customTemplateFile, setCustomTemplateFile] = useState<File | null>(null);
  const [customTemplateName, setCustomTemplateName] = useState('');
  const [customTemplateDesc, setCustomTemplateDesc] = useState('');
  const [uploadingCustomTpl, setUploadingCustomTpl] = useState(false);

  // Add Category modal
  const [addCatModalOpen, setAddCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatNameTA, setNewCatNameTA] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Direct upload tab state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDocName, setUploadDocName] = useState('');
  const [uploadDocType, setUploadDocType] = useState('PETITION');

  // General Status
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // Initial loads
  useEffect(() => {
    loadCategories();
    casesAPI.list({ limit: 100 }).then((res) => {
      setCases(res.data || []);
    }).catch(() => null);
  }, []);

  const loadCategories = async () => {
    try {
      const data = await documentTemplatesAPI.categories();
      if (Array.isArray(data) && data.length > 0) {
        setCategories(data);
      }
    } catch {
      // Use defaults
    }
  };

  // Select Category -> Step 2
  const handleSelectCategory = async (cat: any) => {
    setSelectedCategory(cat);
    setCurrentStep(2);
    setLoadingTemplates(true);
    setError('');
    try {
      const res = await documentTemplatesAPI.list({
        category: cat.name,
        categoryId: cat.id,
      });
      setTemplates(res.data || res || []);
    } catch {
      setTemplates([]);
    } finally {
      setLoadingTemplates(false);
    }
  };

  // Select Template -> Step 3
  const handleSelectTemplate = async (tpl: any) => {
    setSelectedTemplate(tpl);
    setDocName(tpl.name || `${selectedCategory?.name || 'Document'} Draft`);
    setCurrentStep(3);
  };

  // When advocate changes the linked case in Step 3
  const handleCaseChange = (newCaseId: string) => {
    setSelectedCaseId(newCaseId);
  };

  // Handle Generate Document — the template is used exactly as uploaded
  // (no auto-fill form); editing happens in the Word editor afterwards.
  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    setGenerating(true);
    setError('');

    try {
      const generated = await documentsAPI.generate({
        templateId: selectedTemplate.id,
        caseId: selectedCaseId || undefined,
        name: docName.trim() || selectedTemplate.name,
      });

      // Redirect directly to the Word Editor!
      router.push(`/dashboard/documents/${generated.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to generate document');
      setGenerating(false);
    }
  };

  // Upload Custom Template (DOCX)
  const handleUploadCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTemplateFile) return;
    setUploadingCustomTpl(true);
    setError('');

    try {
      const fd = new FormData();
      fd.append('file', customTemplateFile);
      fd.append('name', customTemplateName || customTemplateFile.name.replace(/\.[^/.]+$/, ''));
      fd.append('category', selectedCategory?.name || 'Other Documents');
      if (selectedCategory?.id) fd.append('categoryId', selectedCategory.id);
      fd.append('description', customTemplateDesc || 'Advocate custom template');

      const created = await documentTemplatesAPI.uploadPrivate(fd);
      setUploadTemplateModalOpen(false);
      setCustomTemplateFile(null);
      setCustomTemplateName('');
      setCustomTemplateDesc('');

      // Refresh templates and auto-select
      const res = await documentTemplatesAPI.list({
        category: selectedCategory?.name,
        categoryId: selectedCategory?.id,
      });
      setTemplates(res.data || res || []);
      handleSelectTemplate(created);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to upload custom template');
    } finally {
      setUploadingCustomTpl(false);
    }
  };

  // Direct File Upload
  const handleDirectUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setError('Please choose a file to upload');
      return;
    }
    if (!uploadFile.name.toLowerCase().endsWith('.docx')) {
      setError('Only Microsoft Word (.docx) documents can be uploaded. Please choose a .docx file.');
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      fd.append('name', uploadDocName || uploadFile.name);
      fd.append('type', uploadDocType);
      if (selectedCaseId) fd.append('caseId', selectedCaseId);

      const created = await documentsAPI.upload(fd);
      router.push(`/dashboard/documents/${created.id}`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to upload file');
      setGenerating(false);
    }
  };

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      {/* ─── Page Header ────────────────────────────────────────── */}
      <div className="page-header">
        <div>
          <h1 className="page-title">New Legal Document</h1>
          <p className="page-subtitle">
            Create professional, court-ready legal documents from verified templates
          </p>
        </div>
        <Link href="/dashboard/documents" className="btn btn-secondary">
          ← Back to Documents
        </Link>
      </div>

      {error && (
        <div
          style={{
            background: 'rgba(239,83,80,0.12)',
            borderLeft: '4px solid var(--status-danger)',
            borderRadius: 'var(--border-radius)',
            padding: '12px 18px',
            marginBottom: '20px',
            color: 'var(--status-danger)',
            fontSize: '0.875rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{error}</span>
          <button
            onClick={() => setError('')}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* ─── Mode Tabs: Template Wizard vs Direct Upload ────────── */}
      <div className="tabs" style={{ marginBottom: '24px' }}>
        <button
          type="button"
          className={`tab ${creationMode === 'template' ? 'active' : ''}`}
          onClick={() => setCreationMode('template')}
        >
          ✨ Legal Template Generator (Recommended)
        </button>
        <button
          type="button"
          className={`tab ${creationMode === 'upload' ? 'active' : ''}`}
          onClick={() => setCreationMode('upload')}
        >
          📁 Upload Existing File
        </button>
      </div>

      {/* ───────────────────────────────────────────────────────── */}
      {/* DIRECT FILE UPLOAD TAB                                    */}
      {/* ───────────────────────────────────────────────────────── */}
      {creationMode === 'upload' && (
        <div className="card" style={{ maxWidth: '700px' }}>
          <div className="section-header">
            <h2>Upload Document File</h2>
            <div className="section-header-line" />
          </div>
          <form onSubmit={handleDirectUpload} style={{ display: 'grid', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label required">Select DOCX File</label>
              <input
                type="file"
                accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className="form-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setUploadFile(f);
                    if (!uploadDocName) setUploadDocName(f.name.replace(/\.[^/.]+$/, ''));
                  }
                }}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Document Name</label>
              <input
                className="form-input"
                value={uploadDocName}
                onChange={(e) => setUploadDocName(e.target.value)}
                placeholder="e.g. Counter Affidavit in OS 104"
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Document Type</label>
                <select
                  className="form-select"
                  value={uploadDocType}
                  onChange={(e) => setUploadDocType(e.target.value)}
                >
                  <option value="PETITION">Main Petition</option>
                  <option value="AFFIDAVIT">Affidavit</option>
                  <option value="MEMO">Memo</option>
                  <option value="NOTICE">Legal Notice</option>
                  <option value="ORDER">Court Order</option>
                  <option value="OTHER">Other Document</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Link to Case (Optional)</label>
                <select
                  className="form-select"
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                >
                  <option value="">No Case (Independent)</option>
                  {cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.caseNumber} — {c.caseTitle}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '12px' }}>
              <button type="submit" className="btn btn-primary" disabled={generating}>
                {generating ? 'Uploading...' : 'Upload & Open'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────── */}
      {/* 6-STEP TEMPLATE WIZARD                                    */}
      {/* ───────────────────────────────────────────────────────── */}
      {creationMode === 'template' && (
        <>
          {/* Stepper Bar */}
          <div className="doc-wizard-stepper">
            <div
              className={`doc-wizard-step ${currentStep === 1 ? 'active' : currentStep > 1 ? 'completed' : ''}`}
              onClick={() => setCurrentStep(1)}
            >
              <span className="doc-step-num">{currentStep > 1 ? '✓' : '1'}</span>
              <span className="doc-step-title">Select Category</span>
            </div>

            <div className="doc-step-divider" />

            <div
              className={`doc-wizard-step ${currentStep === 2 ? 'active' : currentStep > 2 ? 'completed' : ''}`}
              onClick={() => selectedCategory && setCurrentStep(2)}
            >
              <span className="doc-step-num">{currentStep > 2 ? '✓' : '2'}</span>
              <span className="doc-step-title">Choose Template</span>
            </div>

            <div className="doc-step-divider" />

            <div
              className={`doc-wizard-step ${currentStep === 3 ? 'active' : ''}`}
              onClick={() => selectedTemplate && setCurrentStep(3)}
            >
              <span className="doc-step-num">3</span>
              <span className="doc-step-title">Case &amp; Title</span>
            </div>

            <div className="doc-step-divider" />

            <div className="doc-wizard-step" style={{ opacity: 0.35 }}>
              <span className="doc-step-num">4</span>
              <span className="doc-step-title">Edit in Word Editor</span>
            </div>

            <div className="doc-step-divider" />

            <div className="doc-wizard-step" style={{ opacity: 0.35 }}>
              <span className="doc-step-num">5</span>
              <span className="doc-step-title">Pay ₹10 &amp; Download</span>
            </div>
          </div>

          {/* ─── STEP 1: SELECT CATEGORY ────────────────────────── */}
          {currentStep === 1 && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Step 1: Choose Document Category
                  </h2>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Select the type of court proceeding or legal draft you want to create
                  </p>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAddCatModalOpen(true)}
                  style={{ fontSize: '0.8rem', padding: '6px 14px' }}
                >
                  + Add Category
                </button>
              </div>

              <div className="doc-category-grid">
                {categories.map((cat, idx) => (
                  <div
                    key={cat.id || cat.name || idx}
                    className="doc-category-card"
                    onClick={() => handleSelectCategory(cat)}
                  >
                    <div className="doc-cat-icon-wrap">{cat.icon || '⚖'}</div>
                    <h3 className="doc-cat-title">{cat.name}</h3>
                    {cat.nameTA && <div className="doc-cat-title-ta">{cat.nameTA}</div>}
                    <p className="doc-cat-desc">{cat.description || 'Verified legal format templates'}</p>

                    <div className="doc-cat-footer">
                      <span style={{ fontSize: '0.75rem', color: 'var(--gold-primary)', fontWeight: 600 }}>
                        {cat.templateCount !== undefined ? `${cat.templateCount} Templates` : 'Available'}
                      </span>
                      <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>→</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ─── STEP 2: SELECT TEMPLATE ────────────────────────── */}
          {currentStep === 2 && (
            <div>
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
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setCurrentStep(1)}
                      style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    >
                      ← Categories
                    </button>
                    <span className="badge badge-info">{selectedCategory?.name}</span>
                  </div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                    Step 2: Choose a Template for {selectedCategory?.name}
                  </h2>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    Select an official court format or upload your personal office template
                  </p>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setUploadTemplateModalOpen(true)}
                  style={{ fontSize: '0.85rem', padding: '8px 16px' }}
                >
                  + Upload My Own DOCX Template
                </button>
              </div>

              {loadingTemplates ? (
                <div style={{ padding: '60px', textAlign: 'center' }}>
                  <div className="spinner" />
                  <p style={{ marginTop: '12px', color: 'var(--text-muted)' }}>Loading templates...</p>
                </div>
              ) : templates.length === 0 ? (
                <div className="card" style={{ padding: '50px 20px', textAlign: 'center' }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>📄</div>
                  <h3>No templates in this category yet</h3>
                  <p style={{ color: 'var(--text-muted)', marginBottom: '18px' }}>
                    Upload your first original DOCX template to use for this category
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setUploadTemplateModalOpen(true)}
                  >
                    Upload DOCX Template
                  </button>
                </div>
              ) : (
                <div className="doc-template-grid">
                  {templates.map((tpl) => (
                    <div key={tpl.id} className="doc-template-card">
                      <div className="doc-template-badge-row">
                        <span className={tpl.scope === 'GLOBAL' ? 'doc-badge-global' : 'doc-badge-private'}>
                          {tpl.scope === 'GLOBAL' ? 'Court Standard' : 'My Template'}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          v{tpl.version || 1}
                        </span>
                      </div>

                      <h3 className="doc-template-name">{tpl.name}</h3>
                      <p className="doc-template-desc">{tpl.description || 'Verified legal draft template'}</p>

                      <div className="doc-template-meta">
                        <span>📎 {tpl.originalName || `${tpl.name}.docx`}</span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setPreviewTemplate(tpl)}
                          style={{ flex: 1, fontSize: '0.8rem', padding: '7px' }}
                        >
                          👁 Preview
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => handleSelectTemplate(tpl)}
                          style={{ flex: 2, fontSize: '0.8rem', padding: '7px' }}
                        >
                          Use Template →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ─── STEP 3: FILL DETAILS & CASE LINK ───────────────── */}
          {currentStep === 3 && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCurrentStep(2)}
                  style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                >
                  ← Templates
                </button>
                <span className="badge badge-info">{selectedCategory?.name}</span>
                <span className="badge badge-success">{selectedTemplate?.name}</span>
              </div>

              <div className="two-col" style={{ gap: '24px', alignItems: 'flex-start' }}>
                {/* Form Column */}
                <div className="card" style={{ flex: 2 }}>
                  <div className="section-header">
                    <h2>Step 3: Case &amp; Document Title</h2>
                    <div className="section-header-line" />
                  </div>

                  <form onSubmit={handleGenerate}>
                    <div style={{ display: 'grid', gap: '16px' }}>
                      <div className="form-group">
                        <label className="form-label required">Document Title</label>
                        <input
                          className="form-input"
                          value={docName}
                          onChange={(e) => setDocName(e.target.value)}
                          placeholder="e.g. Affidavit in Support of Injunction"
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Link to Case (optional)</label>
                        <select
                          className="form-select"
                          value={selectedCaseId}
                          onChange={(e) => handleCaseChange(e.target.value)}
                        >
                          <option value="">No Case (Independent Legal Draft)</option>
                          {cases.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.caseNumber} — {c.caseTitle}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div
                        style={{
                          fontSize: '0.85rem',
                          color: 'var(--text-secondary)',
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border-secondary)',
                          borderRadius: 'var(--border-radius)',
                          padding: '12px 16px',
                        }}
                      >
                        The template is used <strong>exactly as uploaded</strong> — content,
                        styles and formatting are preserved untouched. After generating,
                        edit the document in the Word editor by typing or dictating.
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          Master template remains unchanged · Independent document is generated
                        </span>

                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={generating}
                          style={{ padding: '10px 24px', fontSize: '0.95rem', fontWeight: 700 }}
                        >
                          {generating ? 'Generating Document...' : 'Generate & Open in Word Editor →'}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>

                {/* Summary Sidebar */}
                <div className="card" style={{ flex: 1 }}>
                  <div className="section-header">
                    <h2>Template Info</h2>
                    <div className="section-header-line" />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.85rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Category:</span>
                      <div style={{ fontWeight: 600 }}>{selectedCategory?.name}</div>
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Template Name:</span>
                      <div style={{ fontWeight: 600 }}>{selectedTemplate?.name}</div>
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Source Format:</span>
                      <div style={{ color: 'var(--gold-primary)' }}>Microsoft Word DOCX</div>
                    </div>

                    <div style={{ borderTop: '1px solid var(--border-secondary)', paddingTop: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--status-success)', fontWeight: 600 }}>
                        <span>✓</span>
                        <span>Full Word-Style Editor Included</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--status-success)', fontWeight: 600, marginTop: '4px' }}>
                        <span>✓</span>
                        <span>Tamil Marutham &amp; English Dictation</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--status-success)', fontWeight: 600, marginTop: '4px' }}>
                        <span>✓</span>
                        <span>Save &amp; Preview Free of Charge</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--gold-primary)', fontWeight: 600, marginTop: '4px' }}>
                        <span>₹</span>
                        <span>₹10 Fixed Download Fee (DOCX + PDF)</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ─── Upload Custom DOCX Template Modal ───────────────────── */}
      {uploadTemplateModalOpen && (
        <div className="modal-overlay" onClick={() => setUploadTemplateModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '550px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Upload Personal DOCX Template</h2>
              <button className="modal-close" onClick={() => setUploadTemplateModalOpen(false)}>
                ✕
              </button>
            </div>
            <form onSubmit={handleUploadCustomTemplate}>
              <div style={{ display: 'grid', gap: '14px' }}>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Upload your own Word document (.docx). It is used exactly as uploaded —
                  content, styles and formatting are preserved whenever a document is
                  generated from it.
                </p>

                <div className="form-group">
                  <label className="form-label required">DOCX File</label>
                  <input
                    type="file"
                    accept=".docx"
                    className="form-input"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setCustomTemplateFile(f);
                        if (!customTemplateName) {
                          setCustomTemplateName(f.name.replace(/\.[^/.]+$/, ''));
                        }
                      }
                    }}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label required">Template Name</label>
                  <input
                    className="form-input"
                    value={customTemplateName}
                    onChange={(e) => setCustomTemplateName(e.target.value)}
                    placeholder="e.g. Office Standard Affidavit Template"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Description (Optional)</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    value={customTemplateDesc}
                    onChange={(e) => setCustomTemplateDesc(e.target.value)}
                    placeholder="Brief description of this template"
                  />
                </div>
              </div>

              <div className="modal-actions" style={{ marginTop: '20px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setUploadTemplateModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={uploadingCustomTpl}>
                  {uploadingCustomTpl ? 'Uploading...' : 'Save & Use Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Add Category Modal ──────────────────────────────────── */}
      {addCatModalOpen && (
        <div className="modal-overlay" onClick={() => setAddCatModalOpen(false)}>
          <div className="modal" style={{ maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Add Document Category</h2>
              <button className="modal-close" onClick={() => setAddCatModalOpen(false)}>
                ✕
              </button>
            </div>
            <div style={{ display: 'grid', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label required">Category Name (English)</label>
                <input
                  className="form-input"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Insolvency Petition"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tamil Name (Optional)</label>
                <input
                  className="form-input"
                  value={newCatNameTA}
                  onChange={(e) => setNewCatNameTA(e.target.value)}
                  placeholder="e.g. திவால் மனு"
                  style={{ fontFamily: 'var(--font-tamil)' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Description</label>
                <input
                  className="form-input"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Brief description of documents under this category"
                />
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: '20px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAddCatModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (!newCatName.trim()) return;
                  const newCat = {
                    name: newCatName.trim(),
                    nameTA: newCatNameTA.trim() || undefined,
                    description: newCatDesc.trim() || undefined,
                    icon: '📁',
                  };
                  setCategories((prev) => [...prev, newCat]);
                  setAddCatModalOpen(false);
                  setNewCatName('');
                  setNewCatNameTA('');
                  setNewCatDesc('');
                }}
              >
                Add Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Template Preview Modal ──────────────────────────────── */}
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
                'This template is used exactly as uploaded — its content, styles and formatting are preserved in every generated document.'}
            </div>
            <div className="modal-actions" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Used exactly as uploaded · Edit freely in the Word editor
              </span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const t = previewTemplate;
                  setPreviewTemplate(null);
                  handleSelectTemplate(t);
                }}
              >
                Select This Template →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
