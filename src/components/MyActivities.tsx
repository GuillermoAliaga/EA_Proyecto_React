import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMyActivities } from '../hooks/useMyActivities';
import { activityService } from '../services/activity.service';
import { errorMessage } from '../utils/api-error';

export function MyActivities() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { activities, loading, error, reload } = useMyActivities();
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleUnenroll = async (id: string) => {
    setBusyId(id);
    try {
      await activityService.unenroll(id);
      showToast('Has cancelado tu inscripción');
      reload();
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h1 style={{ margin: 0 }}>Mis actividades</h1>
          <small style={{ color: 'var(--muted)' }}>Actividades creadas o en las que participas</small>
        </div>
        <Link to="/my-activities/calendar">
          <button type="button">Ver en calendario</button>
        </Link>
      </div>

      {loading && <p>Cargando tus actividades…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <div style={{ padding: '1.5rem', border: '1px solid var(--border)', borderRadius: '8px', backgroundColor: 'var(--surface)' }}>
          <p style={{ marginTop: 0 }}>Aún no tienes actividades creadas ni inscripciones activas.</p>
          <Link to="/activities">
            <button type="button">Explorar actividades</button>
          </Link>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {activities.map((a) => {
            const creatorId = typeof a.creatorId === 'string' ? a.creatorId : a.creatorId?._id;
            const isCreator = user?._id === creatorId;
            const canUnenroll = !isCreator && a.status !== 'COMPLETED' && a.status !== 'CANCELLED';

            return (
              <article
                key={a._id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  padding: '1rem',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div>
                    <h2 style={{ margin: '0 0 0.25rem 0' }}>{a.title}</h2>
                    <small style={{ color: 'var(--muted)' }}>
                      {a.category} · {a.subcategory} · Estado: <strong>{a.status}</strong> ·{' '}
                      <strong>{isCreator ? 'Organizador' : 'Inscrito'}</strong>
                    </small>
                  </div>
                  <span style={{ fontWeight: 'bold' }}>
                    {a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}
                  </span>
                </div>

                <p style={{ margin: '0.75rem 0' }}>{a.description}</p>

                <div style={{ fontSize: '0.9rem', color: 'var(--muted)', display: 'grid', gap: '0.25rem' }}>
                  <div>
                    <strong style={{ color: 'var(--text)' }}>Ubicación:</strong> {a.location?.addressName ?? 'Sin dirección'}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--text)' }}>Fecha:</strong>{' '}
                    {a.schedule?.startTime ? new Date(a.schedule.startTime).toLocaleString() : '—'}
                  </div>
                </div>

                {canUnenroll && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <button
                      type="button"
                      className="danger"
                      disabled={busyId === a._id}
                      onClick={() => handleUnenroll(a._id)}
                    >
                      {busyId === a._id ? 'Saliendo…' : 'Desapuntarme'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}