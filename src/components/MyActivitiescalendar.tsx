import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMyActivities } from '../hooks/useMyActivities';
import type { Activity } from '../models';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function MyActivitiesCalendar() {
  const { activities, loading, error } = useMyActivities();
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => toDateKey(new Date()));

  const activitiesByDay = useMemo(() => {
    const map = new Map<string, Activity[]>();
    for (const act of activities) {
      if (!act.schedule?.startTime) continue;
      const key = toDateKey(new Date(act.schedule.startTime));
      const list = map.get(key) ?? [];
      list.push(act);
      map.set(key, list);
    }
    return map;
  }, [activities]);

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    // Lunes = 0 ... Domingo = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells: Array<Date | null> = [];

    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= lastDay.getDate(); d++) {
      cells.push(new Date(year, month, d));
    }
    return cells;
  }, [currentMonth]);

  const prevMonth = () =>
    setCurrentMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const nextMonth = () =>
    setCurrentMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));

  const monthLabel = currentMonth.toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric',
  });

  const selectedActivities = activitiesByDay.get(selectedDayKey) ?? [];

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h1 style={{ margin: 0 }}>Calendario de mis actividades</h1>
          <small style={{ color: 'var(--muted)' }}>Consulta tus próximas sesiones por fecha</small>
        </div>
        <Link to="/my-activities">
          <button type="button">Ver listado</button>
        </Link>
      </div>

      {loading && <p>Cargando calendario…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <div style={{ padding: '1.5rem', border: '1px solid var(--border)', borderRadius: '8px', backgroundColor: 'var(--surface)', marginBottom: '1rem' }}>
          <p style={{ marginTop: 0 }}>No tienes actividades programadas en tu calendario.</p>
          <Link to="/activities">
            <button type="button">Explorar actividades</button>
          </Link>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Controles del mes */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <button type="button" onClick={prevMonth}>← Anterior</button>
            <strong style={{ textTransform: 'capitalize', fontSize: '1.1rem' }}>{monthLabel}</strong>
            <button type="button" onClick={nextMonth}>Siguiente →</button>
          </div>

          {/* Rejilla del calendario */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: '0.35rem',
              marginBottom: '1.25rem',
            }}
          >
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                style={{
                  textAlign: 'center',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  color: 'var(--muted)',
                  padding: '0.25rem 0',
                }}
              >
                {day}
              </div>
            ))}

            {calendarDays.map((date, idx) => {
              if (!date) {
                return <div key={`empty-${idx}`} style={{ minHeight: '72px' }} />;
              }
              const key = toDateKey(date);
              const dayItems = activitiesByDay.get(key) ?? [];
              const isSelected = key === selectedDayKey;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedDayKey(key)}
                  style={{
                    minHeight: '72px',
                    padding: '0.4rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border)',
                    borderRadius: '6px',
                    backgroundColor: dayItems.length > 0 ? 'var(--surface-alt)' : 'var(--surface)',
                    color: 'var(--text)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontWeight: isSelected ? 700 : 500, fontSize: '0.85rem' }}>
                    {date.getDate()}
                  </span>
                  {dayItems.length > 0 && (
                    <span
                      style={{
                        fontSize: '0.72rem',
                        padding: '0.1rem 0.4rem',
                        borderRadius: '999px',
                        backgroundColor: 'var(--primary)',
                        color: '#ffffff',
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {dayItems.length === 1 ? dayItems[0].title : `${dayItems.length} actividades`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detalle del día seleccionado */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '1rem', backgroundColor: 'var(--surface)' }}>
            <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Actividades del {selectedDayKey}</h2>
            {selectedActivities.length === 0 ? (
              <p style={{ color: 'var(--muted)', marginBottom: 0 }}>No tienes actividades para este día.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.5rem' }}>
                {selectedActivities.map((act) => (
                  <li key={act._id}>
                    <strong>{act.title}</strong> ({act.status}) —{' '}
                    {act.schedule?.startTime
                      ? new Date(act.schedule.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'Sin hora'}{' '}
                    · {act.location?.addressName ?? 'Sin ubicación'}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}