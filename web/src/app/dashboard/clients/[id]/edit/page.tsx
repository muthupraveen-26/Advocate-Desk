'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { clientsAPI } from '@/lib/api';

export default function EditClientPage() {
  const { id } = useParams();
  const router = useRouter();
  const [form, setForm] = useState({
    name: '', phone: '', whatsapp: '', email: '', address: '', notes: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { loadClient(); }, [id]);

  const loadClient = async () => {
    try {
      const client = await clientsAPI.get(id as string);
      setForm({
        name: client.name || '',
        phone: client.phone || '',
        whatsapp: client.whatsapp || '',
        email: client.email || '',
        address: client.address || '',
        notes: client.notes || '',
      });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Client not found');
    }
    setLoading(false);
  };

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(p => ({ ...p, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await clientsAPI.update(id as string, form);
      router.push(`/dashboard/clients/${id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update client');
      setSaving(false);
    }
  };

  if (loading) return <div className="loading-page"><div className="spinner" /></div>;

  return (
    <div style={{ maxWidth: '700px' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Edit Client</h1>
          <p className="page-subtitle">Update client contact details</p>
        </div>
        <Link href={`/dashboard/clients/${id}`} className="btn btn-secondary">← Back to Client</Link>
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
          <div className="section-header"><h2>Personal Details</h2><div className="section-header-line" /></div>
          <div style={{ display: 'grid', gap: '14px' }}>
            <div className="form-group">
              <label className="form-label required">Full Name</label>
              <input className="form-input" value={form.name} onChange={set('name')} required />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label required">Mobile Number</label>
                <input className="form-input" value={form.phone} onChange={set('phone')} required />
              </div>
              <div className="form-group">
                <label className="form-label">WhatsApp Number</label>
                <input className="form-input" value={form.whatsapp} onChange={set('whatsapp')} />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input type="email" className="form-input" value={form.email} onChange={set('email')} />
            </div>
            <div className="form-group">
              <label className="form-label">Address</label>
              <textarea className="form-textarea" rows={2} value={form.address} onChange={set('address')} />
            </div>
          </div>
        </div>

        <div className="card mb-4">
          <div className="section-header"><h2>Notes</h2><div className="section-header-line" /></div>
          <textarea className="form-textarea" rows={3} value={form.notes} onChange={set('notes')} placeholder="Private notes about this client" />
        </div>

        <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
          <Link href={`/dashboard/clients/${id}`} className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
