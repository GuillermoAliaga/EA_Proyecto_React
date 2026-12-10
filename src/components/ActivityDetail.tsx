import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { activityService } from '../services/activity.service';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';

export function ActivityDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [enrolling, setEnrolling] = useState(false);

  const loadActivity = (activityId: string, signal?: AbortSignal) => {
    activityService
      .getOne(activityId, signal)
      .then((raw) => {
        const parsed = (raw as unknown as { activity?: Activity })?.activity ?? raw;
        setActivity(parsed);
        setError(null);
      })
      .catch((err) => {
        if (!isAbort(err)) {
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    loadActivity(id, controller.signal);
    return () => controller.abort();
  }, [id]);

  const handleEnroll = async () => {
    if (!id) return;
    setEnrolling(true);
    try {
      await activityService.enroll(id);
      showToast('Te has inscrito correctamente en la actividad');
      loadActivity(id);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrolling(false);
    }
  };

  const handleUnenroll = async () => {
    if (!id) return;
    setEnrolling(true);
    try {
      await activityService.unenroll(id);
      showToast('Has cancelado tu inscripción en la actividad');
      loadActivity(id);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrolling(false);
    }
  };

  if (loading) return <p className="muted">Cargando actividad…</p>;

  if (error || !activity) {
    return (
      <section className="kp-form-shell">
        <div className="kp-panel" style={{ display: 'grid', gap: '0.85rem' }}>
          <p role="alert">
            {error ?? 'No se ha encontrado la actividad solicitada o ha sido ocultada.'}
          </p>
          <div className="form-actions">
            <Link to="/activities" className="button secondary">
              Volver a actividades
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isLeisure = activity.category.toUpperCase() === 'LEISURE';
  const enrolledCount = activity.participants?.length ?? 0;
  const maxCount = activity.capacity?.maxParticipants ?? 0;
  const minCount = activity.capacity?.minParticipants ?? 0;
  const isJoined = Boolean(
    user &&
      activity.participants?.some((p) =>
        typeof p === 'string' ? p === user._id : p.userId === user._id,
      ),
  );
  const isFull = enrolledCount >= maxCount || activity.status === 'FULL';

  return (
    <section className="kp-form-shell">
      <div className="kp-page-header">
        <div style={{ display: 'grid', gap: '0.45rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
            <span className={`kp-badge ${isLeisure ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
              {activity.category} · {activity.subcategory}
            </span>
            <span className="kp-price-pill">
              {activity.pricing?.price > 0 ? `${activity.pricing.price} €` : 'Gratis'}
            </span>
            <span className="kp-badge">{activity.status}</span>
          </div>
          <h1 style={{ margin: 0 }}>{activity.title}</h1>
        </div>
      </div>

      <article className="kp-panel" style={{ display: 'grid', gap: '1.1rem' }}>
        <p style={{ margin: 0, lineHeight: 1.6 }}>{activity.description}</p>

        <div className="kp-meta-stack">
          <div className="kp-meta-row">
            <span className="kp-meta-label">
              {activity.location?.isStoreLocation ? 'Tienda' : 'Ubicación'}
            </span>
            <span className="kp-meta-val">
              {activity.location?.addressName ?? 'Sin dirección'}
            </span>
          </div>
          <div className="kp-meta-row">
            <span className="kp-meta-label">Inicio</span>
            <span className="kp-meta-val">
              {activity.schedule?.startTime
                ? new Date(activity.schedule.startTime).toLocaleString()
                : 'Por confirmar'}
            </span>
          </div>
          <div className="kp-meta-row">
            <span className="kp-meta-label">Fin</span>
            <span className="kp-meta-val">
              {activity.schedule?.endTime
                ? new Date(activity.schedule.endTime).toLocaleString()
                : 'Por confirmar'}
            </span>
          </div>
          <div className="kp-meta-row">
            <span className="kp-meta-label">Plazas</span>
            <span className={`kp-badge ${isFull ? '' : 'kp-badge--mint'}`}>
              {enrolledCount} / {maxCount} (mín. {minCount})
            </span>
          </div>
        </div>

        <div className="form-actions">
          {user && isJoined && activity.status !== 'COMPLETED' && activity.status !== 'CANCELLED' && (
            <button type="button" className="danger" disabled={enrolling} onClick={handleUnenroll}>
              {enrolling ? 'Saliendo…' : 'Desapuntarme'}
            </button>
          )}

          {user && !isJoined && !isFull && activity.status === 'OPEN' && (
            <button
              type="button"
              className={isLeisure ? 'leisure' : ''}
              disabled={enrolling}
              onClick={handleEnroll}
            >
              {enrolling ? 'Inscribiendo…' : 'Inscribirme'}
            </button>
          )}

          <Link to="/activities" className="button secondary">
            Ver todas las actividades
          </Link>
        </div>
      </article>
    </section>
  );
}
