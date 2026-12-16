'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { clientsAPI } from '@/lib/api';

export default function NewClientPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const c = await clientsAPI.create(form);
      router.push(`/dashboard/clients/${c.id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create client');
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '680px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Add Client</h1>
          <p className="page-subtitle">Only a name and mobile number are required. Cases can be added later.</p>
        </div>
        <Link href="/dashboard/clients" className="btn btn-secondary">← Back</Link>
      </div>

      {error && (
        <div style={{ background: 'rgba(239,83,80,0.1)', border: '1px solid rgba(239,83,80,0.25)', borderRadius: 'var(--border-radius)', padding: '12px 16px', marginBottom: '20px', color: 'var(--status-danger)', fontSize: '0.875rem' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="card mb-4">
          <div className="section-header"><h2>Client Details</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div className="form-group">
              <label className="form-label required">Client Name</label>
              <input className="form-input" value={form.name} onChange={set('name')} required placeholder="Client full name" autoFocus />
            </div>
            <div className="form-group">
              <label className="form-label required">Mobile Number</label>
              <input className="form-input" value={form.phone} onChange={set('phone')} required placeholder="+91 98765 43210" inputMode="tel" />
            </div>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input type="email" className="form-input" value={form.email} onChange={set('email')} placeholder="Optional" />
            </div>
            <div className="form-group">
              <label className="form-label">Address</label>
              <textarea className="form-textarea" rows={2} value={form.address} onChange={set('address')} placeholder="Optional" />
            </div>
            <div className="form-group">
              <label className="form-label">Notes</label>
              <textarea className="form-textarea" rows={3} value={form.notes} onChange={set('notes')} placeholder="Optional private notes" />
            </div>
            <p className="form-hint">
              Fee status starts as <strong>Pending</strong>. No fee amount is required — you can change it to Received later.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href="/dashboard/clients" className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Client'}
          </button>
        </div>
      </form>
    </div>
  );
}
