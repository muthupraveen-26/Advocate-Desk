'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { authAPI } from '@/lib/api';

function VerifyEmailForm() {
  const params = useSearchParams();
  const [state, setState] = useState<'checking' | 'done' | 'error'>('checking');
  const [message, setMessage] = useState('Verifying your email address…');

  useEffect(() => {
    const token = params.get('token') || '';
    if (!token) {
      setState('error');
      setMessage('This verification link is missing its token.');
      return;
    }
    let cancelled = false;
    authAPI
      .verifyEmail(token)
      .then((data) => {
        if (cancelled) return;
        setState('done');
        setMessage(data?.message || 'Email address verified.');
      })
      .catch((err: any) => {
        if (cancelled) return;
        const raw = err?.response?.data?.message;
        setState('error');
        setMessage(
          Array.isArray(raw)
            ? raw[0]
            : raw || 'This verification link is invalid or has expired.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  return (
    <div className="card" style={{ width: '100%', maxWidth: 460, padding: 32, textAlign: 'center' }}>
      <img
        src="/brand/advocate-desk-mark.svg"
        alt="Advocate Desk"
        width={52}
        height={52}
        style={{ borderRadius: 13, margin: '0 auto 18px', display: 'block' }}
      />
      <h1 style={{ fontSize: '1.2rem', marginBottom: 10 }}>Email verification</h1>
      <p
        style={{
          color:
            state === 'done'
              ? 'var(--status-success)'
              : state === 'error'
                ? 'var(--status-danger)'
                : 'var(--text-muted)',
          marginBottom: 20,
          fontSize: '0.9rem',
        }}
      >
        {message}
      </p>
      <Link href="/dashboard/settings" className="btn btn-primary" style={{ width: '100%' }}>
        Go to settings
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <Suspense fallback={<div className="card" style={{ padding: 32 }}>Loading…</div>}>
        <VerifyEmailForm />
      </Suspense>
    </div>
  );
}
