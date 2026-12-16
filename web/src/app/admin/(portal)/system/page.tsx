'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminPortalAPI } from '@/lib/api';

type HealthRow = {
  key: string;
  label: string;
  status: string;
  ok: boolean;
  detail: string;
};

export default function AdminSystemHealthPage() {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [browserSpeech, setBrowserSpeech] = useState<{
    supported: boolean;
    secure: boolean;
    reason: string;
  }>({ supported: false, secure: false, reason: 'Checking browser support…' });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminPortalAPI.systemHealth();
      setReport(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not load system health');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const Recognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const secure =
      Boolean(window.isSecureContext) ||
      ['localhost', '127.0.0.1'].includes(window.location.hostname);
    setBrowserSpeech(
      Recognition && secure
        ? { supported: true, secure, reason: 'Web Speech API available in this browser.' }
        : {
            supported: false,
            secure,
            reason: !Recognition
              ? 'Web Speech API is unavailable in this browser. Use Chrome or Edge.'
              : 'Microphone access requires HTTPS.',
          },
    );
  }, [load]);

  const rows: HealthRow[] = (report?.items || []).map((row: HealthRow) => {
    if (row.key !== 'tamil_dictation' && row.key !== 'english_dictation') return row;
    return {
      ...row,
      status: browserSpeech.supported ? 'Supported' : 'Unsupported',
      ok: browserSpeech.supported,
      detail: browserSpeech.supported
        ? `${row.label === 'Tamil Dictation' ? 'ta-IN' : 'en-IN'} is available in this browser over a secure context. Recognition quality depends on microphone, accent and network; review transcripts before inserting.`
        : browserSpeech.reason,
    };
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>System &amp; Configuration Health</h1>
          <p>
            Live production readiness checks. Third-party services are tested with real connection
            probes; secret values are never displayed.
          </p>
        </div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}>
          {loading ? 'Checking…' : 'Re-run checks'}
        </button>
      </div>

      {error && <div className="form-error">{error}</div>}

      {report && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
          <div className="stat-card">
            <div className="stat-card-label">Environment</div>
            <div className="stat-card-value">{report.environment}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-label">Razorpay mode</div>
            <div className="stat-card-value gold">{report.razorpayMode}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-label">Production ready</div>
            <div className={`stat-card-value ${report.readyForProduction ? 'success' : 'warning'}`}>
              {report.readyForProduction ? 'Yes' : 'No'}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-card-label">Checked at</div>
            <div className="stat-card-value" style={{ fontSize: '0.8rem' }}>
              {new Date(report.checkedAt).toLocaleString('en-IN')}
            </div>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-wrapper">
          <table className="table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td style={{ fontWeight: 600 }}>{row.label}</td>
                  <td>
                    <span className={`badge ${row.ok ? 'badge-active' : 'badge-danger'}`}>
                      {row.status}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{row.detail}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    {loading ? 'Running checks…' : 'No health data available.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 18, marginTop: 18 }}>
        <h2 style={{ fontSize: '1rem', marginBottom: 8 }}>Dictation notes</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.7 }}>
          Tamil (ta-IN) and English India (en-IN) dictation use the browser Web Speech API in Chrome
          or Edge. Recognition requires microphone permission and a secure HTTPS context. Audio is
          processed by the browser vendor and is not stored by Advocate Desk; only transcript length
          and error metadata are logged. If this browser reports Unsupported, use a supported browser
          on HTTPS — the editor will not show an active microphone control.
        </p>
      </div>
    </div>
  );
}