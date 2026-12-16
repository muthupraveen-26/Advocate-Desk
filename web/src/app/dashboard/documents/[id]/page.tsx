'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { documentsAPI } from '@/lib/api';
import WordEditor from '@/components/documents/WordEditor';

export default function DocumentDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [doc, setDoc] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (id) load();
  }, [id]);

  const load = async () => {
    setLoading(true);
    try {
      const data = await documentsAPI.get(id as string);
      setDoc(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Document not found');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-page">
        <div className="spinner" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="empty-state" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <h3>{error || 'Document not found'}</h3>
        <p style={{ color: 'var(--text-muted)', marginBottom: '16px' }}>
          This document could not be located or may have been deleted.
        </p>
        <Link href="/dashboard/documents" className="btn btn-primary">
          Back to Documents
        </Link>
      </div>
    );
  }

  return (
    <div>
      <WordEditor
        documentId={id as string}
        initialDocument={doc}
        onSaved={(updated) => setDoc((prev: any) => ({ ...prev, ...updated }))}
      />
    </div>
  );
}
