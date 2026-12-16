'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { courtsAPI, casesAPI } from '@/lib/api';

export default function CourtsPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [cases, setCases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [casesLoading, setCasesLoading] = useState(false);
  const [showAddCourt, setShowAddCourt] = useState(false);
  const [courtForm, setCourtForm] = useState({ name: '', location: '', categoryId: '' });

  useEffect(() => { loadCategories(); }, []);

  const loadCategories = async () => {
    try {
      const data = await courtsAPI.categories();
      setCategories(data || []);
    } catch {}
    setLoading(false);
  };

  const loadCasesByCategory = async (catId: string) => {
    setSelected(catId);
    setCasesLoading(true);
    try {
      const data = await casesAPI.list({ courtCategoryId: catId, limit: 50 });
      setCases(data.data || []);
    } catch {}
    setCasesLoading(false);
  };

  const handleAddCourt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await courtsAPI.createCourt(courtForm);
      setShowAddCourt(false);
      setCourtForm({ name: '', location: '', categoryId: '' });
      loadCategories();
    } catch {}
  };

  const fmt = (d: string) => !d ? '—' : new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const set = (k: string) => (e: any) => setCourtForm(p => ({ ...p, [k]: e.target.value }));

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Court Folders</h1>
          <p className="page-subtitle">Organize cases by court type</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAddCourt(true)}>+ Add Court</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '20px', alignItems: 'flex-start' }}>
        {/* Category list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {categories.map(cat => (
            <div key={cat.id}
              onClick={() => loadCasesByCategory(cat.id)}
              className={`folder-card ${selected === cat.id ? 'folder-card-active' : ''}`}
              style={{ borderColor: selected === cat.id ? 'var(--gold-primary)' : undefined, background: selected === cat.id ? 'rgba(197,161,91,0.06)' : undefined }}
            >
              <div className="folder-icon">
                <FolderIcon />
              </div>
              <div className="folder-info" style={{ flex: 1, minWidth: 0 }}>
                <h3>{cat.name}</h3>
                {cat.nameTA && <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{cat.nameTA}</p>}
                <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem', marginTop: '2px' }}>
                  {cat._count?.courts || 0} court{cat._count?.courts !== 1 ? 's' : ''}
                </p>
              </div>
              {selected === cat.id && (
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--gold-primary)', flexShrink: 0 }} />
              )}
            </div>
          ))}
        </div>

        {/* Cases in selected category */}
        <div>
          {!selected ? (
            <div className="card">
              <div className="empty-state">
                <div className="empty-state-icon"><FolderIcon /></div>
                <h3>Select a court folder</h3>
                <p>Click a court category on the left to view cases in that court</p>
              </div>
            </div>
          ) : casesLoading ? (
            <div className="loading-page"><div className="spinner" /></div>
          ) : (
            <div>
              <div className="page-header" style={{ marginBottom: '16px' }}>
                <div>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {categories.find(c => c.id === selected)?.name}
                  </h2>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{cases.length} cases</p>
                </div>
                <Link href={`/dashboard/cases/new?categoryId=${selected}`} className="btn btn-primary btn-sm">+ Add Case</Link>
              </div>

              {cases.length === 0 ? (
                <div className="empty-state">
                  <h3>No cases in this court folder</h3>
                  <Link href="/dashboard/cases/new" className="btn btn-primary" style={{ marginTop: '12px' }}>Add Case</Link>
                </div>
              ) : (
                <div className="table-wrapper">
                  <table className="table">
                    <thead>
                      <tr><th>Case Number</th><th>Title</th><th>Status</th><th>Next Hearing</th><th></th></tr>
                    </thead>
                    <tbody>
                      {cases.map((c: any) => (
                        <tr key={c.id}>
                          <td style={{ fontWeight: 600, color: 'var(--gold-primary)' }}>{c.caseNumber}</td>
                          <td className="truncate" style={{ maxWidth: '220px' }}>{c.caseTitle}</td>
                          <td><span className={`badge ${c.status === 'ACTIVE' ? 'badge-active' : c.status === 'PENDING' ? 'badge-pending' : 'badge-disposed'}`}>{c.status}</span></td>
                          <td style={{ color: c.nextHearingDate ? 'var(--gold-primary)' : 'var(--text-muted)', fontWeight: c.nextHearingDate ? 500 : 400 }}>{fmt(c.nextHearingDate)}</td>
                          <td><Link href={`/dashboard/cases/${c.id}`} className="btn btn-ghost btn-sm">Open →</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Court Modal */}
      {showAddCourt && (
        <div className="modal-overlay" onClick={() => setShowAddCourt(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Add Court</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowAddCourt(false)}>✕</button>
            </div>
            <form onSubmit={handleAddCourt}>
              <div className="modal-body" style={{ display: 'grid', gap: '14px' }}>
                <div className="form-group">
                  <label className="form-label required">Court Name</label>
                  <input className="form-input" value={courtForm.name} onChange={set('name')} required placeholder="e.g. Chennai High Court" />
                </div>
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={courtForm.location} onChange={set('location')} placeholder="City, District" />
                </div>
                <div className="form-group">
                  <label className="form-label required">Court Type / Category</label>
                  <select className="form-select" value={courtForm.categoryId} onChange={set('categoryId')} required>
                    <option value="">Select category</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddCourt(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Add Court</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const FolderIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
  </svg>
);
