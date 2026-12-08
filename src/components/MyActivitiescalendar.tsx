import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMyActivities } from '../hooks/useMyActivities';
import { useAuth } from '../context/AuthContext';
import type { Activity } from '../models';

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];


function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface MyActivitiesCalendarProps {
  externalActivities?: Activity[];
  externalLoading?: boolean;
  externalError?: string | null;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
  emptyActionTo?: string;
  emptyActionLabel?: string;
  embedded?: boolean;
}

export function MyActivitiesCalendar({
  externalActivities,
  externalLoading = false,
  externalError = null,
  title = 'Calendario de mis actividades',
  subtitle = 'Consulta tus próximas sesiones por fecha',
  emptyMessage = 'No tienes actividades programadas en tu calendario.',
  emptyActionTo = '/activities',
  emptyActionLabel = 'Explorar actividades',
  embedded = false,
}: MyActivitiesCalendarProps) {
  const hookState = useMyActivities();
  const { user } = useAuth();
  const isControlled = externalActivities !== undefined;
  const activities = isControlled ? externalActivities : hookState.activities;
  const loading = isControlled ? externalLoading : hookState.loading;
  const error = isControlled ? externalError : hookState.error;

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

  const content = (
    <>
      {!embedded && (
        <div className="kp-page-header">
          <div>
            <h1>{title}</h1>
            <small className="kp-section-sub">{subtitle}</small>
          </div>
          <Link to="/my-activities" className="button secondary">
            Ver listado
          </Link>
        </div>
      )}

      {loading && <p className="muted">Cargando calendario…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <div className="kp-panel" style={{ display: 'grid', gap: '0.85rem' }}>
          <p className="muted" style={{ margin: 0 }}>
            {emptyMessage}
          </p>
          <div>
            <Link to={emptyActionTo} className="button">
              {emptyActionLabel}
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <>
          {/* Controles del mes */}
          <div className="kp-cal-nav">
            <button type="button" className="secondary kp-btn-sm" onClick={prevMonth}>
              ← Anterior
            </button>
            <strong className="kp-cal-month">{monthLabel}</strong>
            <button type="button" className="secondary kp-btn-sm" onClick={nextMonth}>
              Siguiente →
            </button>
          </div>

          {/* Rejilla del calendario */}
          <div className="kp-cal-grid">
            {WEEKDAYS.map((day) => (
              <div key={day} className="kp-cal-weekday">
                {day}
              </div>
            ))}

            {calendarDays.map((date, idx) => {
              if (!date) {
                return <div key={`empty-${idx}`} style={{ minHeight: '78px' }} />;
              }
              const key = toDateKey(date);
              const dayItems = activitiesByDay.get(key) ?? [];
              const isSelected = key === selectedDayKey;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedDayKey(key)}
                  className={`kp-cal-day ${dayItems.length > 0 ? 'kp-cal-day--has-events' : ''} ${isSelected ? 'kp-cal-day--selected' : ''}`}
                >
                  <span className="kp-cal-day-num">{date.getDate()}</span>
                  {dayItems.length > 0 && (
                    <span className="kp-cal-chip">
                      {dayItems.length === 1 ? dayItems[0].title : `${dayItems.length} actividades`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detalle del día seleccionado */}
          <div className="kp-panel" style={{ display: 'grid', gap: '0.75rem' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Actividades del {selectedDayKey}</h2>
            {selectedActivities.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No tienes actividades para este día.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.5rem' }}>
                {selectedActivities.map((act) => {
                  const creatorId =
                    typeof act.creatorId === 'string' ? act.creatorId : act.creatorId?._id;
                  const isCreator = Boolean(user && creatorId === user._id);
                  const isParticipant = Boolean(
                    user &&
                      act.participants?.some((p) =>
                        typeof p === 'string' ? p === user._id : p.userId === user._id,
                      ),
                  );

                  return (
                    <li key={act._id}>
                      <strong>{act.title}</strong> ({act.status}){' '}
                      {!isControlled && isCreator && (
                        <span className="kp-badge kp-badge--leisure" style={{ marginLeft: '0.35rem' }}>
                          Organizada por ti
                        </span>
                      )}
                      {!isControlled && isParticipant && (
                        <span className="kp-badge kp-badge--mint" style={{ marginLeft: '0.35rem' }}>
                          Inscrito
                        </span>
                      )}
                      {' — '}
                      {act.schedule?.startTime
                        ? new Date(act.schedule.startTime).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Sin hora'}{' '}
                      · <span className="muted">{act.location?.addressName ?? 'Sin ubicación'}</span>
                      {' · '}
                      <span>
                        {act.participants?.length ?? 0}/{act.capacity?.maxParticipants ?? 0} plazas
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </>
  );

  if (embedded) {
    return <div style={{ display: 'grid', gap: '1rem' }}>{content}</div>;
  }

  return <section className="kp-page">{content}</section>;
}