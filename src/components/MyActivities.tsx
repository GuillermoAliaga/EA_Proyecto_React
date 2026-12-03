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
    <section className="kp-page">
      <div className="kp-page-header">
        <div>
          <h1>Mis actividades</h1>
          <small className="kp-section-sub">Actividades creadas o en las que participas</small>
        </div>
        <Link to="/my-activities/calendar" className="button leisure">
          Ver en calendario
        </Link>
      </div>

      {loading && <p className="muted">Cargando tus actividades…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <div className="kp-panel" style={{ display: 'grid', gap: '0.85rem' }}>
          <p className="muted" style={{ margin: 0 }}>
            Aún no tienes actividades creadas ni inscripciones activas.
          </p>
          <div>
            <Link to="/activities" className="button">Explorar actividades</Link>
          </div>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <div className="kp-activities-grid">
          {activities.map((a) => {
            const creatorId = typeof a.creatorId === 'string' ? a.creatorId : a.creatorId?._id;
            const isCreator = user?._id === creatorId;
            const canUnenroll = !isCreator && a.status !== 'COMPLETED' && a.status !== 'CANCELLED';
            const isLeisure = a.category.toUpperCase() === 'LEISURE';

            return (
              <article
                key={a._id}
                className={`kp-activity-card ${isLeisure ? 'kp-activity-card--leisure' : ''}`}
              >
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <div className="kp-activity-top">
                    <div className="kp-activity-badges">
                      <span className={`kp-badge ${isLeisure ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
                        {a.category} · {a.subcategory}
                      </span>
                      <span className={`kp-badge ${isCreator ? 'kp-badge--leisure' : 'kp-badge--mint'}`}>
                        {isCreator ? 'Organizador' : 'Inscrito'}
                      </span>
                      <span className="kp-badge">{a.status}</span>
                    </div>
                    <span className="kp-price-pill">
                      {a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}
                    </span>
                  </div>

                  <h2 className="kp-activity-title" style={{ fontSize: '1.22rem' }}>{a.title}</h2>
                  <p className="kp-activity-desc">{a.description}</p>
                </div>

                <div style={{ display: 'grid', gap: '0.8rem' }}>
                  <div className="kp-meta-stack">
                    <div className="kp-meta-row">
                      <span className="kp-meta-label">Ubicación</span>
                      <span className="kp-meta-val">{a.location?.addressName ?? 'Sin dirección'}</span>
                    </div>
                    <div className="kp-meta-row">
                      <span className="kp-meta-label">Fecha</span>
                      <span className="kp-meta-val">
                        {a.schedule?.startTime ? new Date(a.schedule.startTime).toLocaleString() : '—'}
                      </span>
                    </div>
                  </div>

                  {canUnenroll && (
                    <div className="kp-activity-footer">
                      <button
                        type="button"
                        className="danger kp-btn-sm"
                        disabled={busyId === a._id}
                        onClick={() => handleUnenroll(a._id)}
                      >
                        {busyId === a._id ? 'Saliendo…' : 'Desapuntarme'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
