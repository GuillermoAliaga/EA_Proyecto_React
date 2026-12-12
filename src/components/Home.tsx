import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityService } from '../services/activity.service';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ActivitiesMap } from './ActivitiesMap';
import { MyActivitiesCalendar } from './MyActivitiescalendar';
import type { Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';

const SUBCATEGORY_LABELS: Record<string, string> = {
  BASKETBALL: 'Baloncesto',
  RUNNING: 'Running',
  ARCADE: 'Arcade & Lucha',
  TCG_BOARDGAMES: 'TCG y Juegos de Mesa',
};

function getCreatorId(activity: Activity): string {
  if (!activity.creatorId) return '';
  return typeof activity.creatorId === 'string'
    ? activity.creatorId
    : activity.creatorId._id;
}

export function Home() {
  const { user, canPublishActivities } = useAuth();
  const { showToast } = useToast();

  const isStoreHost = user?.role === 'STORE_HOST';

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapCategory, setMapCategory] = useState<'ALL' | 'SPORT' | 'LEISURE'>('ALL');
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  const loadActivities = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    activityService
      .getAll({ page: 1, limit: 50 }, signal)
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

  // --- Métricas y datos específicos de STORE_HOST ---
  const myHostedActivities = useMemo(() => {
    if (!user) return [];
    return activities.filter((a) => getCreatorId(a) === user._id);
  }, [activities, user]);

  const storeStats = useMemo(() => {
    const active = myHostedActivities.filter(
      (a) => a.status === 'OPEN' || a.status === 'FULL',
    );
    const totalEnrolled = active.reduce(
      (acc, a) => acc + (a.participants?.length ?? 0),
      0,
    );
    const totalCapacity = active.reduce(
      (acc, a) => acc + (a.capacity?.maxParticipants ?? 0),
      0,
    );
    const occupancyRate =
      totalCapacity > 0 ? Math.round((totalEnrolled / totalCapacity) * 100) : 0;

    const estimatedRevenue = myHostedActivities
      .filter((a) => a.status !== 'CANCELLED')
      .reduce(
        (acc, a) => acc + (a.participants?.length ?? 0) * (a.pricing?.price ?? 0),
        0,
      );

    const bySubcategory = myHostedActivities.reduce<Record<string, { count: number; enrolled: number }>>(
      (acc, a) => {
        const key = a.subcategory || 'OTHER';
        if (!acc[key]) acc[key] = { count: 0, enrolled: 0 };
        acc[key].count += 1;
        acc[key].enrolled += a.participants?.length ?? 0;
        return acc;
      },
      {},
    );

    return {
      activeCount: active.length,
      totalEnrolled,
      occupancyRate,
      estimatedRevenue,
      bySubcategory: Object.entries(bySubcategory),
    };
  }, [myHostedActivities]);

  // --- Métricas y datos de jugador (USER / ADMIN) ---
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

  // =========================================================================
  // VISTA DE TIENDA / ORGANIZADOR (STORE_HOST)
  // =========================================================================
  if (isStoreHost) {
    return (
      <section className="kp-page">
        {/* Hero Panel Tienda */}
        <div className="kp-hero">
          <div className="kp-hero-top">
            <div className="kp-hero-copy">
              <div>
                <span className="kp-badge kp-badge--leisure">
                  <span className="kp-pulse-dot" aria-hidden="true" />
                  Panel de Tienda Organizadora
                </span>
              </div>
              <h1 className="kp-hero-title">
                {user?.name ?? 'Mi Tienda'}
              </h1>
              <p className="kp-hero-desc">
                Controla la ocupación de tus torneos y actividades, supervisa los mínimos de participación y gestiona tu calendario de actividades en tienda.
              </p>
            </div>

            <div className="kp-hero-actions">
              {canPublishActivities && (
                <Link to="/activities/new" className="button leisure">
                  + Crear nueva actividad
                </Link>
              )}
              <Link to="/activities" className="button secondary">
                Ver catálogo público
              </Link>
              <Link to="/chat" className="button secondary">
                Abrir chat
              </Link>
            </div>
          </div>

          {/* KPIs de gestión de tienda */}
          <div className="kp-stat-grid">
            <div className="kp-stat-card">
              <div className="kp-stat-label">Actividades activas</div>
              <div className="kp-stat-value kp-stat-value--leisure">
                {loading ? '—' : storeStats.activeCount}
              </div>
            </div>

            <div className="kp-stat-card">
              <div className="kp-stat-label">Asistentes inscritos</div>
              <div className="kp-stat-value kp-stat-value--mint">
                {loading ? '—' : storeStats.totalEnrolled}
              </div>
            </div>

            <div className="kp-stat-card">
              <div className="kp-stat-label">Ocupación media</div>
              <div className="kp-stat-value kp-stat-value--sport">
                {loading ? '—' : `${storeStats.occupancyRate}%`}
              </div>
            </div>
          </div>
        </div>

        {/* Analítica y Gráficas de la Tienda */}
        <div className="kp-section">
          <div className="kp-section-head">
            <div>
              <h2>Rendimiento y ocupación de actividades</h2>
              <small className="kp-section-sub">
                Seguimiento de plazas cubiertas respecto al mínimo y máximo de cada actividad.
              </small>
            </div>
          </div>

          {error && <div className="alert" role="alert">{error}</div>}

          {!loading && !error && myHostedActivities.length === 0 ? (
            <div className="kp-panel" style={{ display: 'grid', gap: '0.75rem' }}>
              <p className="muted" style={{ margin: 0 }}>
                Todavía no has publicado ninguna actividad como tienda.
              </p>
              <div>
                <Link to="/activities/new" className="button leisure">
                  Publicar mi primera actividad
                </Link>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                gap: '1rem',
              }}
            >
              {/* Gráfica 1: Barras de ocupación por actividad */}
              <div className="kp-panel" style={{ display: 'grid', gap: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Ocupación por actividades</strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>Inscritos / Máx.</span>
                </div>

                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {myHostedActivities.slice(0, 6).map((act) => {
                    const enrolled = act.participants?.length ?? 0;
                    const max = act.capacity?.maxParticipants || 1;
                    const min = act.capacity?.minParticipants ?? 0;
                    const pct = Math.min(100, Math.round((enrolled / max) * 100));
                    const minPct = Math.min(100, Math.round((min / max) * 100));
                    const meetsMin = enrolled >= min;

                    return (
                      <div key={act._id} style={{ display: 'grid', gap: '0.3rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {act.title}
                          </span>
                          <span style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                            {enrolled}/{max} ({pct}%)
                          </span>
                        </div>

                        <div
                          style={{
                            position: 'relative',
                            height: '10px',
                            borderRadius: '999px',
                            backgroundColor: 'rgba(148, 163, 184, 0.22)',
                            overflow: 'hidden',
                          }}
                          title={`Mínimo requerido: ${min} · Inscritos: ${enrolled} · Máximo: ${max}`}
                        >
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              borderRadius: '999px',
                              backgroundColor:
                                act.status === 'CANCELLED'
                                  ? '#dc2626'
                                  : meetsMin
                                    ? '#16a34a'
                                    : '#f59e0b',
                              transition: 'width 0.3s ease',
                            }}
                          />
                          {min > 0 && (
                            <div
                              style={{
                                position: 'absolute',
                                left: `${minPct}%`,
                                top: 0,
                                bottom: 0,
                                width: '2px',
                                backgroundColor: 'currentColor',
                                opacity: 0.65,
                              }}
                            />
                          )}
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem' }} className="muted">
                          <span>Mínimo: {min} {meetsMin ? '✓ cubierto' : '· pendiente'}</span>
                          <span>{act.status}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Gráfica 2: Distribución por categoría e ingresos estimados */}
              <div className="kp-panel" style={{ display: 'grid', gap: '0.85rem', alignContent: 'start' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Desglose por temática</strong>
                  <span className="kp-price-pill">
                    Ingresos est.: {storeStats.estimatedRevenue.toFixed(2)} €
                  </span>
                </div>

                <div style={{ display: 'grid', gap: '0.7rem' }}>
                  {storeStats.bySubcategory.map(([subcat, data]) => {
                    const share =
                      myHostedActivities.length > 0
                        ? Math.round((data.count / myHostedActivities.length) * 100)
                        : 0;

                    return (
                      <div key={subcat} style={{ display: 'grid', gap: '0.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                          <span>{SUBCATEGORY_LABELS[subcat] ?? subcat}</span>
                          <span className="muted">
                            {data.count} {data.count === 1 ? 'actividad' : 'actividades'} · {data.enrolled} inscritos
                          </span>
                        </div>
                        <div
                          style={{
                            height: '8px',
                            borderRadius: '999px',
                            backgroundColor: 'rgba(148, 163, 184, 0.22)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${share}%`,
                              height: '100%',
                              borderRadius: '999px',
                              backgroundColor: '#7c3aed',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Calendario reutilizado con las actividades de la tienda */}
        <div className="kp-section">
          <div className="kp-section-head">
            <div>
              <h2>Agenda de actividades de la tienda</h2>
              <small className="kp-section-sub">
                Selecciona un día para consultar los horarios y el aforo de tus sesiones.
              </small>
            </div>
          </div>

          <MyActivitiesCalendar
            embedded
            externalActivities={myHostedActivities}
            externalLoading={loading}
            externalError={error}
            emptyMessage="Aún no tienes actividades programadas en tu calendario de tienda."
            emptyActionTo="/activities/new"
            emptyActionLabel="+ Crear actividad"
          />
        </div>

        {/* Listado de actividades publicadas por la tienda */}
        <div className="kp-section">
          <div className="kp-section-head">
            <div>
              <h2>Mis actividades publicadas</h2>
              <small className="kp-section-sub">
                Listado de actividades organizadas por tu tienda y participantes inscritos.
              </small>
            </div>
          </div>

          {!loading && !error && myHostedActivities.length > 0 && (
            <div className="kp-cards-grid">
              {myHostedActivities.map((a) => {
                const enrolledCount = a.participants?.length ?? 0;
                const maxCount = a.capacity?.maxParticipants ?? 0;
                const minCount = a.capacity?.minParticipants ?? 0;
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
                          <span className="kp-meta-label">Fecha</span>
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
                          <span className="kp-meta-label">Aforo</span>
                          <span className={`kp-badge ${enrolledCount >= minCount ? 'kp-badge--mint' : ''}`}>
                            {enrolledCount}/{maxCount} (mín. {minCount})
                          </span>
                        </div>
                        <div className="kp-meta-row">
                          <span className="kp-meta-label">Estado</span>
                          <span className="kp-meta-val">{a.status}</span>
                        </div>
                      </div>

                      {/* Lista rápida de inscritos */}
                      {a.participants && a.participants.length > 0 && (
                        <div style={{ fontSize: '0.8rem' }} className="muted">
                          <strong>Inscritos:</strong>{' '}
                          {a.participants
                            .map((p) => (typeof p === 'string' ? p : p.name))
                            .join(', ')}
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

  // =========================================================================
  // VISTA ESTÁNDAR DE JUGADOR (USER / ADMIN)
  // =========================================================================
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

          <Link to="/my-activities" className="kp-stat-card" style={{ textDecoration: 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <span className="kp-stat-label">Mis actividades</span>
              <span style={{ color: 'var(--primary-soft)', fontSize: '0.82rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                Ver →
              </span>
            </div>
            <div className="kp-stat-value kp-stat-value--sport">
              {loading ? '—' : myJoinedActivities.length}
            </div>
          </Link>

          <div className="kp-stat-card">
            <div className="kp-stat-label">En tiendas locales</div>
            <div className="kp-stat-value kp-stat-value--leisure">
              {loading ? '—' : storeHostedCount}
            </div>
          </div>
        </div>
      </div>

      {/* Mapa interactivo de actividades */}
      <div className="kp-section">
        <div className="kp-section-head">
          <div>
            <h2>Mapa de quedadas y actividades</h2>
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

                    {user && (
                      <div className="kp-activity-footer" style={{ paddingTop: '0.65rem' }}>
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