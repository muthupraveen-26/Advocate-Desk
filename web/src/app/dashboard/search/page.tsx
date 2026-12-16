'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { searchAPI } from '@/lib/api';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    if (query.length < 2) { setResults(null); return; }
    const t = setTimeout(doSearch, 350);
    return () => clearTimeout(t);
  }, [query]);

  const doSearch = async () => {
    setLoading(true);
    try {
      const data = await searchAPI.global(query);
      setResults(data);
    } catch {}
    setLoading(false);
  };

  const total = results ? (results.cases?.length + results.clients?.length + results.documents?.length + results.tasks?.length + results.hearings?.length) : 0;

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto' }}>
      <div className="page-header">
        <div><h1 className="page-title">Global Search</h1><p className="page-subtitle">Search across all cases, clients, documents, tasks and hearings</p></div>
      </div>

      {/* Search bar */}
      <div style={{ position: 'relative', marginBottom: '28px' }}>
        <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>
          <SearchSvg />
        </span>
        <input
          ref={inputRef}
          className="form-input"
          style={{ paddingLeft: '48px', fontSize: '1.05rem', height: '52px', borderRadius: '12px' }}
          placeholder="Type to search cases, clients, documents..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        {loading && <div className="spinner" style={{ position: 'absolute', right: '16px', top: '50%', transform: 'translateY(-50%)', width: '18px', height: '18px' }} />}
      </div>

      {query.length >= 2 && results && (
        <div>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '20px' }}>
            {total} result{total !== 1 ? 's' : ''} for "{query}"
          </p>

          {results.cases?.length > 0 && (
            <Section title="Cases" count={results.cases.length}>
              {results.cases.map((c: any) => (
                <Link key={c.id} href={`/dashboard/cases/${c.id}`} className="result-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(197,161,91,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-primary)', flexShrink: 0 }}>
                      <FolderSvg />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{c.caseTitle}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{c.caseNumber} · {c.caseType} · {c.status}</div>
                    </div>
                  </div>
                </Link>
              ))}
            </Section>
          )}

          {results.clients?.length > 0 && (
            <Section title="Clients" count={results.clients.length}>
              {results.clients.map((c: any) => (
                <Link key={c.id} href={`/dashboard/clients/${c.id}`} className="result-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'rgba(197,161,91,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-primary)', fontWeight: 700, fontSize: '0.9rem', flexShrink: 0 }}>
                      {c.name?.charAt(0)}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{c.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{c.phone} {c.email && `· ${c.email}`}</div>
                    </div>
                  </div>
                </Link>
              ))}
            </Section>
          )}

          {results.documents?.length > 0 && (
            <Section title="Documents" count={results.documents.length}>
              {results.documents.map((d: any) => (
                <Link key={d.id} href={`/dashboard/documents/${d.id}`} className="result-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(124,156,191,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-info)', fontSize: '1rem', flexShrink: 0 }}>📄</div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{d.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{d.type}</div>
                    </div>
                  </div>
                </Link>
              ))}
            </Section>
          )}

          {results.tasks?.length > 0 && (
            <Section title="Tasks" count={results.tasks.length}>
              {results.tasks.map((t: any) => (
                <Link key={t.id} href="/dashboard/tasks" className="result-item">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(255,152,0,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--status-warning)', fontSize: '0.9rem', flexShrink: 0 }}>☑</div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>{t.title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t.status}</div>
                    </div>
                  </div>
                </Link>
              ))}
            </Section>
          )}

          {total === 0 && (
            <div className="empty-state">
              <h3>No results found</h3>
              <p>Try a different search term</p>
            </div>
          )}
        </div>
      )}

      {query.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: '3rem', marginBottom: '16px', opacity: 0.4 }}>🔍</div>
          <p>Start typing to search across your entire practice</p>
        </div>
      )}

      <style jsx>{`
        .result-item { display: block; padding: 12px 16px; border-radius: var(--border-radius); border: 1px solid var(--border-secondary); margin-bottom: 6px; text-decoration: none; transition: var(--transition); background: var(--bg-card); }
        .result-item:hover { border-color: var(--gold-border); background: var(--bg-card-hover); }
      `}</style>
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: '24px' }}>
      <div className="section-header" style={{ marginBottom: '10px' }}>
        <h2 style={{ fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{title} ({count})</h2>
        <div className="section-header-line" />
      </div>
      {children}
    </div>
  );
}

const SearchSvg = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>;
const FolderSvg = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>;
