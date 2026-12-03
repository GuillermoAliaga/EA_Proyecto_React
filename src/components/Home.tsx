import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityService } from '../services/activity.service';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ActivitiesMap } from './ActivitiesMap';
import type { Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';

const SUBCATEGORY_LABELS: Record<string, string> = {
  BASKETBALL: 'Baloncesto',
  RUNNING: 'Running',
  ARCADE: 'Arcade & Lucha',
  TCG_BOARDGAMES: 'TCG y Juegos de Mesa',
};

export function Home() {
  const { user, canPublishActivities } = useAuth();
  const { showToast } = useToast();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapCategory, setMapCategory] = useState<'ALL' | 'SPORT' | 'LEISURE'>('ALL');
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  const loadActivities = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    activityService
      .getAll({ page: 1, limit: 30 }, signal)
      .then((res) => {
        const list = (res as { items?: Activity[]; docs?: Activity[]; data?: Activity[] }).items
          ?? (res as { docs?: Activity[] }).docs
          ?? (res as { data?: Activity[] }).data
          ?? [];
        setActivities(list);
      })
      .catch((err) => {
        if (!isAbort(err)) setError(errorMessage(err));
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadActivities(controller.signal);
    return () => controller.abort();
  }, [loadActivities]);

  const handleEnroll = async (id: string) => {
    setEnrollingId(id);
    try {
      await activityService.enroll(id);
      showToast('Te has inscrito correctamente en la actividad');
      loadActivities();
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrollingId(null);
    }
  };

  const handleUnenroll = async (id: string) => {
    setEnrollingId(id);
    try {
      await activityService.unenroll(id);
      showToast('Has cancelado tu inscripción en la actividad');
      loadActivities();
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrollingId(null);
    }
  };

  const openActivities = useMemo(
    () => activities.filter((a) => a.status === 'OPEN'),
    [activities],
  );

  const myJoinedActivities = useMemo(() => {
    if (!user) return [];
    return activities.filter((a) =>
      a.participants?.some((p) =>
        typeof p === 'string' ? p === user._id : p.userId === user._id,
      ),
    );
  }, [activities, user]);

  const storeHostedCount = useMemo(
    () => activities.filter((a) => a.location?.isStoreLocation).length,
    [activities],
  );

  const mapActivities = useMemo(() => {
    if (mapCategory === 'ALL') return activities;
    return activities.filter((a) => a.category.toUpperCase() === mapCategory);
  }, [activities, mapCategory]);

  const featuredActivities = useMemo(
    () => (openActivities.length > 0 ? openActivities : activities).slice(0, 4),
    [openActivities, activities],
  );

  return (
    <section className="kp-page">
      {/* Hero / Bienvenida */}
      <div className="kp-hero">
        <div className="kp-hero-top">
          <div className="kp-hero-copy">
            <div>
              <span className="kp-badge kp-badge--mint">
                <span className="kp-pulse-dot" aria-hidden="true" />
                Comunidad · Deporte y Ocio Presencial
              </span>
            </div>
            <h1 className="kp-hero-title">
              Hola, {user?.name ?? 'jugador'}
            </h1>
            <p className="kp-hero-desc">
              Encuentra partidas de arcade, torneos de cartas y juegos de mesa, quedadas de running o partidos de baloncesto cerca de ti, tanto al aire libre como en tiendas colaboradoras.
            </p>
          </div>

          <div className="kp-hero-actions">
            <Link to="/activities" className="button">
              Explorar actividades
            </Link>
            <Link to="/my-activities" className="button secondary">
              Mis actividades
            </Link>
            <Link to="/chat" className="button secondary">
              Abrir chat
            </Link>
            {canPublishActivities && (
              <Link to="/activities/new" className="button leisure">
                + Publicar actividad
              </Link>
            )}
          </div>
        </div>

        {/* Tarjetas de resumen rápido */}
        <div className="kp-stat-grid">
          <div className="kp-stat-card">
            <div className="kp-stat-label">Actividades abiertas</div>
            <div className="kp-stat-value kp-stat-value--mint">
              {loading ? '—' : openActivities.length}
            </div>
          </div>

          <div className="kp-stat-card">
            <div className="kp-stat-label">
              {isAdmin ? 'Total publicadas' : 'Tus inscripciones'}
            </div>
            <div className="kp-stat-value kp-stat-value--sport">
              {loading ? '—' : isAdmin ? activities.length : myJoinedActivities.length}
          <Link
            to="/my-activities"
            style={{
              display: 'block',
              textDecoration: 'none',
              color: 'inherit',
              padding: '0.9rem 1rem',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--surface-alt)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--muted)' }}>
              <span>Mis actividades</span>
              <span style={{ color: 'var(--primary)', fontWeight: 600 }}>Ver →</span>
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: '0.2rem' }}>
              {loading ? '—' : myJoinedActivities.length}
            </div>
          </Link>

          <div className="kp-stat-card">
            <div className="kp-stat-label">En tiendas locales</div>
            <div className="kp-stat-value kp-stat-value--leisure">
              {loading ? '—' : storeHostedCount}
            </div>
          </div>

          {isAdmin && (
            <div className="kp-stat-card">
              <div className="kp-stat-label">Gestión rápida</div>
              <div className="kp-stat-links">
                <Link to="/users">Usuarios</Link>
                <Link to="/reports">Reportes</Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mapa interactivo de actividades */}
      <div className="kp-section">
        <div className="kp-section-head">
          <div>
            <h2>Mapa de quedadas y eventos</h2>
            <small className="kp-section-sub">
              Pulsa sobre cualquier marcador para ver los detalles, plazas e inscribirte.
            </small>
          </div>

          {/* Filtro rápido del mapa */}
          <div className="kp-segmented" role="group" aria-label="Filtrar mapa por categoría">
            <button
              type="button"
              className={mapCategory === 'ALL' ? 'active' : ''}
              onClick={() => setMapCategory('ALL')}
            >
              Todas ({activities.length})
            </button>
            <button
              type="button"
              className={mapCategory === 'SPORT' ? 'active seg-sport' : ''}
              onClick={() => setMapCategory('SPORT')}
            >
              Deporte
            </button>
            <button
              type="button"
              className={mapCategory === 'LEISURE' ? 'active seg-leisure' : ''}
              onClick={() => setMapCategory('LEISURE')}
            >
              Ocio
            </button>
          </div>
        </div>

        {error ? (
          <div className="alert" role="alert">{error}</div>
        ) : (
          <ActivitiesMap
            activities={mapActivities}
            currentUserId={user?._id}
            enrollingId={enrollingId}
            onEnroll={handleEnroll}
            onUnenroll={handleUnenroll}
          />
        )}
      </div>

      {/* Próximas actividades destacadas */}
      <div className="kp-section">
        <div className="kp-section-head">
          <div>
            <h2>Próximas actividades</h2>
            <small className="kp-section-sub">
              Quedadas activas y eventos destacados en tu comunidad.
            </small>
          </div>
          <Link to="/activities" className="button secondary kp-btn-sm">
            Ver todas →
          </Link>
        </div>

        {loading && <p className="muted">Cargando actividades…</p>}

        {!loading && !error && featuredActivities.length === 0 && (
          <p className="muted">Aún no hay actividades publicadas.</p>
        )}

        {!loading && !error && featuredActivities.length > 0 && (
          <div className="kp-cards-grid">
            {featuredActivities.map((a) => {
              const enrolledCount = a.participants?.length ?? 0;
              const maxCount = a.capacity?.maxParticipants ?? 0;
              const isJoined = Boolean(
                user &&
                  a.participants?.some((p) =>
                    typeof p === 'string' ? p === user._id : p.userId === user._id,
                  ),
              );
              const isFull = enrolledCount >= maxCount || a.status === 'FULL';
              const isLeisure = a.category.toUpperCase() === 'LEISURE';

              return (
                <article
                  key={a._id}
                  className={`kp-activity-card ${isLeisure ? 'kp-activity-card--leisure' : ''}`}
                >
                  <div style={{ display: 'grid', gap: '0.55rem' }}>
                    <div className="kp-activity-top">
                      <span className={`kp-badge ${isLeisure ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
                        {SUBCATEGORY_LABELS[a.subcategory] ?? a.subcategory}
                      </span>
                      <span className="kp-price-pill">
                        {a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}
                      </span>
                    </div>

                    <h3 className="kp-activity-title">{a.title}</h3>

                    <p className="kp-activity-desc kp-activity-desc--clamp">
                      {a.description}
                    </p>
                  </div>

                  <div style={{ display: 'grid', gap: '0.75rem' }}>
                    <div className="kp-meta-stack">
                      <div className="kp-meta-row">
                        <span className="kp-meta-label">
                          {a.location?.isStoreLocation ? 'Tienda' : 'Lugar'}
                        </span>
                        <span className="kp-meta-val">
                          {a.location?.addressName ?? 'Sin dirección'}
                        </span>
                      </div>
                      <div className="kp-meta-row">
                        <span className="kp-meta-label">Horario</span>
                        <span className="kp-meta-val">
                          {a.schedule?.startTime
                            ? new Date(a.schedule.startTime).toLocaleDateString([], {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Por confirmar'}
                        </span>
                      </div>
                      <div className="kp-meta-row">
                        <span className="kp-meta-label">Plazas</span>
                        <span className={`kp-badge ${isFull ? '' : 'kp-badge--mint'}`}>
                          {!isFull && <span className="kp-pulse-dot" aria-hidden="true" />}
                          {enrolledCount}/{maxCount} plazas
                        </span>
                      </div>
                    </div>

                    {user && !isAdmin && (
                      <div className="kp-activity-footer" style={{ paddingTop: '0.65rem' }}>
                    {user && (
                      <div>
                        {isJoined ? (
                          <div className="kp-activity-actions" style={{ justifyContent: 'space-between' }}>
                            <span className="kp-badge kp-badge--mint">
                              <span className="kp-pulse-dot" aria-hidden="true" />
                              Inscrito
                            </span>

                            {a.status !== 'COMPLETED' && a.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                className="danger kp-btn-sm"
                                disabled={enrollingId === a._id}
                                onClick={() => handleUnenroll(a._id)}
                              >
                                {enrollingId === a._id ? 'Saliendo…' : 'Desapuntarme'}
                              </button>
                            )}
                          </div>
                        ) : (
                          !isFull &&
                          a.status === 'OPEN' && (
                            <button
                              type="button"
                              className={isLeisure ? 'leisure' : ''}
                              disabled={enrollingId === a._id}
                              onClick={() => handleEnroll(a._id)}
                              style={{ width: '100%' }}
                            >
                              {enrollingId === a._id ? 'Inscribiendo…' : 'Inscribirme'}
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
