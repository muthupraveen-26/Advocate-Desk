'use client';

import { useState, useEffect } from 'react';
import { hearingsAPI } from '@/lib/api';
import Link from 'next/link';

export default function HearingsPage() {
  const [hearings, setHearings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('upcoming');
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => { setNow(new Date()); }, []);
  useEffect(() => { load(); }, [filter]);

  const load = async () => {
    setLoading(true);
    try {
      const data = await hearingsAPI.list({ upcoming: filter === 'upcoming' ? 'true' : 'false', limit: 60 });
      setHearings(Array.isArray(data) ? data : []);
    } catch {}
    setLoading(false);
  };

  const fmt = (d: string) => !d ? '—' : new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const fmtShort = (d: string) => !d ? '—' : new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

  if (!now) return <div className="loading-page"><div className="spinner" /></div>;

  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(today); nextWeek.setDate(nextWeek.getDate() + 7);

  const grouped = filter === 'upcoming' ? {
    'Today': hearings.filter(h => new Date(h.hearingDate || h.nextHearingDate) >= today && new Date(h.hearingDate || h.nextHearingDate) < tomorrow),
    'Tomorrow': hearings.filter(h => new Date(h.hearingDate || h.nextHearingDate) >= tomorrow && new Date(h.hearingDate || h.nextHearingDate) < new Date(tomorrow.getTime() + 86400000)),
    'This Week': hearings.filter(h => new Date(h.hearingDate || h.nextHearingDate) >= new Date(tomorrow.getTime() + 86400000) && new Date(h.hearingDate || h.nextHearingDate) <= nextWeek),
    'Later': hearings.filter(h => new Date(h.hearingDate || h.nextHearingDate) > nextWeek),
  } : { 'Past Hearings': hearings };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Hearings</h1>
          <p className="page-subtitle">{hearings.length} hearings {filter === 'upcoming' ? 'upcoming' : 'past'}</p>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: '24px' }}>
        <button className={`tab ${filter === 'upcoming' ? 'active' : ''}`} onClick={() => setFilter('upcoming')}>Upcoming</button>
        <button className={`tab ${filter === 'past' ? 'active' : ''}`} onClick={() => setFilter('past')}>Past Hearings</button>
      </div>

      {loading ? (
        <div className="loading-page"><div className="spinner" /></div>
      ) : hearings.length === 0 ? (
        <div className="empty-state">
          <h3>No {filter === 'upcoming' ? 'upcoming' : 'past'} hearings</h3>
          <p>Add hearings to cases to see them here</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
          {Object.entries(grouped).filter(([, items]) => items.length > 0).map(([group, items]) => (
            <div key={group}>
              <div className="section-header">
                <h2 style={{ fontSize: '0.85rem', color: group === 'Today' ? 'var(--status-success)' : group === 'Tomorrow' ? 'var(--gold-primary)' : 'var(--text-secondary)' }}>
                  {group} ({items.length})
                </h2>
                <div className="section-header-line" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {(items as any[]).map(h => (
                  <Link key={h.id} href={`/dashboard/cases/${h.case?.id}`} style={{ textDecoration: 'none' }}>
                    <div className="card" style={{
                      display: 'flex', alignItems: 'center', gap: '16px', padding: '14px 18px',
                      borderLeft: `3px solid ${group === 'Today' ? 'var(--status-success)' : group === 'Tomorrow' ? 'var(--gold-primary)' : 'var(--border-primary)'}`
                    }}>
                      <div style={{ textAlign: 'center', minWidth: '52px' }}>
                        <div style={{ fontSize: '1.4rem', fontWeight: 800, color: group === 'Today' ? 'var(--status-success)' : 'var(--gold-primary)', lineHeight: 1 }}>
                          {new Date(h.hearingDate || h.nextHearingDate).getDate()}
                        </div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {new Date(h.hearingDate || h.nextHearingDate).toLocaleString('en', { month: 'short' })}
                        </div>
                      </div>
                      <div style={{ width: '1px', height: '36px', background: 'var(--border-primary)' }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {h.case?.caseTitle || h.caseTitle}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {h.case?.caseNumber} · {h.case?.court?.name || 'Court'}
                        </div>
                        {h.purpose && <div style={{ fontSize: '0.78rem', color: 'var(--gold-primary)', marginTop: '4px' }}>{h.purpose}</div>}
                      </div>
                      {h.hearingType && (
                        <span className="badge badge-info">{h.hearingType.replace(/_/g, ' ')}</span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
