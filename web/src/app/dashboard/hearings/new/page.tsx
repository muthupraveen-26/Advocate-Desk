'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { casesAPI, hearingsAPI } from '@/lib/api';

const HEARING_TYPES = ['REGULAR', 'ARGUMENT', 'EVIDENCE', 'CROSS_EXAMINATION', 'JUDGMENT', 'MENTION', 'OTHER'];

export default function NewHearingPage() {
  return (
    <Suspense fallback={<div className="loading-page"><div className="spinner" /></div>}>
      <NewHearingForm />
    </Suspense>
  );
}

function NewHearingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCaseId = searchParams.get('caseId') || '';

  const [form, setForm] = useState({
    caseId: initialCaseId,
    hearingDate: '',
    hearingType: 'REGULAR',
    purpose: '',
    proceedings: '',
    ordersPassedOn: '',
    nextHearingDate: '',
    privateNotes: '',
  });
  const [cases, setCases] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const c = await casesAPI.list({ limit: 200 }).catch(() => null);
      if (c) setCases(c.data || []);
    };
    load();
  }, []);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.caseId) {
      setError('Please select a case for this hearing');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await hearingsAPI.create(form);
      router.push(`/dashboard/cases/${form.caseId}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to add hearing');
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '860px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Add Hearing</h1>
          <p className="page-subtitle">Record a court hearing and schedule the next date</p>
        </div>
        <Link href="/dashboard/hearings" className="btn btn-secondary">← Back to Hearings</Link>
      </div>

      {error && (
        <div style={{
          background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)',
          borderRadius: 'var(--border-radius)', padding: '12px 16px', marginBottom: '20px',
          color: 'var(--status-danger)', fontSize: '0.875rem'
        }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="card mb-4">
          <div className="section-header"><h2>Hearing Details</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="form-group">
              <label className="form-label required">Case</label>
              <select className="form-select" value={form.caseId} onChange={set('caseId')} required>
                <option value="">Select a case</option>
                {cases.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.caseNumber} — {c.caseTitle}</option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Hearing Date</label>
                <input type="date" className="form-input" value={form.hearingDate} onChange={set('hearingDate')} required />
              </div>
              <div className="form-group">
                <label className="form-label">Hearing Type</label>
                <select className="form-select" value={form.hearingType} onChange={set('hearingType')}>
                  {HEARING_TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Purpose / Stage</label>
              <input className="form-input" placeholder="e.g. Argument stage, Evidence" value={form.purpose} onChange={set('purpose')} />
            </div>

            <div className="form-group">
              <label className="form-label">Proceedings</label>
              <textarea className="form-textarea" rows={3} placeholder="What happened in court today..."
                value={form.proceedings} onChange={set('proceedings')} />
            </div>

            <div className="form-group">
              <label className="form-label">Orders Passed</label>
              <input className="form-input" placeholder="Any orders passed by the court"
                value={form.ordersPassedOn} onChange={set('ordersPassedOn')} />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Next Hearing Date</label>
                <input type="date" className="form-input" value={form.nextHearingDate} onChange={set('nextHearingDate')} />
                <span className="form-hint">This also updates the case&apos;s next hearing date</span>
              </div>
              <div className="form-group">
                <label className="form-label">Private Notes</label>
                <textarea className="form-textarea" rows={2} placeholder="Not visible to clients"
                  value={form.privateNotes} onChange={set('privateNotes')} />
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href="/dashboard/hearings" className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Hearing'}
          </button>
        </div>
      </form>
    </div>
  );
}
