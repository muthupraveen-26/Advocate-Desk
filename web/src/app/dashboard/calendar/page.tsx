'use client';

import { useState, useEffect } from 'react';
import { calendarAPI } from '@/lib/api';
import Link from 'next/link';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Calendar dates are practice (Asia/Kolkata) dates, never the browser's. */
const practiceKey = (value: Date | string) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const get = (t: string) => parts.find(p => p.type === t)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

const pad = (n: number) => String(n).padStart(2, '0');

const practiceTime = (value: string) =>
  new Date(value).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit',
  });

const eventColor = (type: string) => ({
  HEARING: 'var(--gold-primary)',
  TASK: 'var(--status-warning)',
  REMINDER: 'var(--status-info)',
  DEADLINE: 'var(--status-danger)',
  OTHER: 'var(--text-muted)',
}[type] || 'var(--gold-primary)');

const eventLabel = (type: string) => ({
  HEARING: 'Court hearing',
  TASK: 'Task',
  REMINDER: 'Reminder',
  DEADLINE: 'Deadline',
  OTHER: 'Event',
}[type] || 'Event');

export default function CalendarPage() {
  const [current, setCurrent] = useState<Date | null>(null);
  const [todayKey, setTodayKey] = useState('');
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState('');
  const [onlyHearings, setOnlyHearings] = useState(false);

  // Read the current date after mounting so prerendering stays deterministic.
  useEffect(() => {
    const now = new Date();
    setCurrent(now);
    setTodayKey(practiceKey(now));
    setSelectedKey(practiceKey(now));
  }, []);

  useEffect(() => { if (current) loadEvents(); }, [current]);

  const loadEvents = async () => {
    if (!current) return;
    setLoading(true);
    const year = current.getFullYear();
    const month = current.getMonth();
    // Asia/Kolkata month boundaries (UTC+05:30), not the server/browser zone.
    const from = new Date(`${year}-${pad(month + 1)}-01T00:00:00+05:30`).toISOString();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const to = new Date(`${year}-${pad(month + 1)}-${pad(lastDay)}T23:59:59+05:30`).toISOString();
    try {
      const data = await calendarAPI.events({ from, to });
      setEvents(Array.isArray(data) ? data : []);
    } catch {
      setEvents([]);
    }
    setLoading(false);
  };

  if (!current) {
    return <div className="loading-page"><div className="spinner" /></div>;
  }

  const year = current.getFullYear();
  const month = current.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const visibleEvents = onlyHearings ? events.filter(e => e.eventType === 'HEARING') : events;

  const keyForDay = (day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

  const getEventsForDay = (day: number) => {
    const key = keyForDay(day);
    return visibleEvents.filter(e => practiceKey(e.startDate) === key);
  };

  const selectDay = (day: number) => setSelectedKey(keyForDay(day));

  const selectedEvents = visibleEvents.filter(e => practiceKey(e.startDate) === selectedKey);
  const selectedDate = selectedKey ? new Date(`${selectedKey}T12:00:00+05:30`) : null;

  const prevMonth = () => setCurrent(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrent(new Date(year, month + 1, 1));
  const goToday = () => {
    const now = new Date();
    setCurrent(now);
    setSelectedKey(practiceKey(now));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Calendar</h1>
          <p className="page-subtitle">Task due dates, reminders and court hearings in Asia/Kolkata time</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-secondary" onClick={goToday}>Today</button>
          <Link href="/dashboard/tasks/new" className="btn btn-primary">+ Add Task</Link>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: '20px', alignItems: 'flex-start' }} className="calendar-layout">
        <div className="card" style={{ padding: '0' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border-primary)' }}>
            <button className="btn btn-ghost btn-sm" onClick={prevMonth}>← Prev</button>
            <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>{MONTHS[month]} {year}</h2>
            <button className="btn btn-ghost btn-sm" onClick={nextMonth}>Next →</button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 16px 0', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
              {[['HEARING', 'Hearings'], ['TASK', 'Tasks'], ['REMINDER', 'Reminders']].map(([type, label]) => (
                <span key={type} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: eventColor(type) }} />
                  {label}
                </span>
              ))}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={onlyHearings} onChange={e => setOnlyHearings(e.target.checked)} style={{ accentColor: 'var(--gold-primary)' }} />
              Hearings only
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', padding: '8px 12px 0' }}>
            {DAYS.map(d => (
              <div key={d} style={{ textAlign: 'center', fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '8px 4px' }}>{d}</div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', padding: '4px 12px 16px', gap: '2px' }}>
            {Array.from({ length: firstDay }).map((_, i) => <div key={`empty-${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
              const dayKey = keyForDay(day);
              const dayEvents = getEventsForDay(day);
              const isSelected = selectedKey === dayKey;
              const isToday = todayKey === dayKey;
              return (
                <div key={day}
                  onClick={() => selectDay(day)}
                  style={{
                    minHeight: '78px', padding: '6px', borderRadius: '8px', cursor: 'pointer',
                    background: isSelected ? 'rgba(197,161,91,0.1)' : isToday ? 'rgba(197,161,91,0.06)' : 'transparent',
                    border: `1px solid ${isSelected ? 'var(--gold-primary)' : isToday ? 'var(--gold-border)' : 'transparent'}`,
                    transition: 'var(--transition)'
                  }}
                >
                  <div style={{
                    width: '26px', height: '26px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.82rem', fontWeight: isToday ? 700 : 400,
                    background: isToday ? 'var(--gold-primary)' : 'transparent',
                    color: isToday ? '#111' : 'var(--text-primary)',
                  }}>{day}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '4px' }}>
                    {dayEvents.slice(0, 3).map(ev => (
                      <div key={ev.id} style={{
                        fontSize: '0.64rem', fontWeight: 500, padding: '1px 4px',
                        borderRadius: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                        background: `${eventColor(ev.eventType)}22`, color: eventColor(ev.eventType),
                      }}>
                        {ev.eventType === 'HEARING' ? '⚖ ' : ev.eventType === 'REMINDER' ? '🔔 ' : '• '}
                        {ev.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)', paddingLeft: '4px' }}>+{dayEvents.length - 3} more</div>}
                  </div>
                </div>
              );
            })}
          </div>

          {loading && (
            <div style={{ padding: '0 16px 16px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>Loading events…</div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {selectedDate && (
            <div className="card">
              <div className="section-header">
                <h2 style={{ fontSize: '0.9rem' }}>
                  {selectedDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })}
                </h2>
                <div className="section-header-line" />
              </div>
              {selectedEvents.length === 0 ? (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '18px 0' }}>No events on this date</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedEvents.map(ev => (
                    <div key={ev.id} style={{
                      padding: '10px 12px', borderRadius: 'var(--border-radius)',
                      border: `1px solid ${eventColor(ev.eventType)}33`,
                      background: `${eventColor(ev.eventType)}0A`,
                      borderLeft: `3px solid ${eventColor(ev.eventType)}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{ev.title}</div>
                        <span style={{ fontSize: '0.64rem', color: eventColor(ev.eventType), fontWeight: 700, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
                          {eventLabel(ev.eventType)}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {ev.allDay ? 'All day' : practiceTime(ev.startDate)}
                        {ev.clientName ? ` · ${ev.clientName}` : ''}
                      </div>
                      {ev.description && <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '3px' }}>{ev.description}</div>}
                      {ev.courtName && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{ev.courtName}</div>}

                      <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                        {ev.eventType === 'HEARING' && ev.caseId && (
                          <Link href={`/dashboard/cases/${ev.caseId}`} className="btn btn-ghost btn-sm">Open Case</Link>
                        )}
                        {(ev.eventType === 'TASK' || ev.eventType === 'REMINDER') && ev.taskId && (
                          <>
                            <Link href={`/dashboard/tasks/${ev.taskId}/edit`} className="btn btn-ghost btn-sm">Edit / Reschedule</Link>
                            {ev.caseId && <Link href={`/dashboard/cases/${ev.caseId}`} className="btn btn-ghost btn-sm">Case</Link>}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <Link
                href={`/dashboard/tasks/new?date=${selectedKey}`}
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '12px', width: '100%' }}
              >
                + Create task on this date
              </Link>
            </div>
          )}

          <div className="card">
            <div className="section-header"><h2>Calendar Sources</h2><div className="section-header-line" /></div>
            <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
              Hearings come from each case&apos;s next hearing date. Editing a case or task updates this calendar immediately — nothing is duplicated.
            </p>
            {[['HEARING', 'Court hearings'], ['TASK', 'Task due dates'], ['REMINDER', 'Task reminders']].map(([type, label]) => (
              <div key={type} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '5px 0' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: eventColor(type), flexShrink: 0 }} />
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
