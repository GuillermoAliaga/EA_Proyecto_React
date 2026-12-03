import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityService } from '../services/activity.service';
import { categoryService, type CategoryItem } from '../services/category.service';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { useListControls } from '../hooks/useListControls';
import { Pagination } from './Pagination';
import { ACTIVITY_STATUSES, CATEGORIES, type Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';

const PAGE_SIZE = 10;

type ConfirmAction =
  | { type: 'archive'; id: string; title: string }
  | { type: 'restore'; id: string; title: string }
  | { type: 'delete'; id: string; title: string }
  | { type: 'bulk-archive'; ids: string[] }
  | { type: 'bulk-delete'; ids: string[] };

export function ActivitiesList() {
  const { user, canPublishActivities } = useAuth();
  const { showToast } = useToast();
  const { search, page, setSearch, setPage } = useListControls();

  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');

  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(() =>
    CATEGORIES.map((slug) => ({ name: slug, slug, subcategories: [] })),
  );
  const [enrollingId, setEnrollingId] = useState<string | null>(null);

  // Cargar catálogo dinámico de categorías normalizado en mayúsculas
  useEffect(() => {
    const controller = new AbortController();
    categoryService
      .getAll(controller.signal)
      .then((items) => {
        if (items.length > 0) {
          setCategoriesList(
            items.map((c) => ({ ...c, name: c.name.trim().toUpperCase() })),
          );
        }
      })
      .catch((e) => {
        if (!isAbort(e)) showToast(errorMessage(e));
      });
    return () => controller.abort();
  }, [showToast]);

  const {
    items: activities,
    totalDocs,
    totalPages,
    loading,
    error,
    reload,
  } = usePaginatedList<Activity>(activityService.getAll, {
    page,
    limit: PAGE_SIZE,
    search,
    category: category ? category.toUpperCase() : '',
    status,
    showDeleted: false,
  });

  const handleEnroll = async (id: string) => {
    setEnrollingId(id);
    try {
      await activityService.enroll(id);
      showToast('Te has inscrito correctamente en la actividad');
      reload();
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
      reload();
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrollingId(null);
    }
  };

  return (
    <section className="kp-page">
      <div className="kp-page-header">
        <div>
          <h1>Actividades</h1>
          <small className="kp-section-sub">Total disponibles: {totalDocs}</small>
        </div>
        {canPublishActivities && (
          <Link to="/activities/new" className="button">
            + Nueva actividad
          </Link>
        )}
      </div>

      {/* Buscador y filtros */}
      <div className="kp-toolbar">
        <input
          type="search"
          placeholder="Buscar actividades…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          aria-label="Filtrar por categoría"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todas las categorías</option>
          {categoriesList.map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>

        <select
          aria-label="Filtrar por estado"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Todos los estados</option>
          {ACTIVITY_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        {isAdmin && (
          <label className="kp-check-label">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => {
                setShowArchived(e.target.checked);
                setPage(1);
              }}
            />
            Ver archivadas
          </label>
        )}
      </div>

      {/* Barra de acciones en lote (solo ADMIN) */}
      {isAdmin && !loading && !error && activities.length > 0 && (
        <div className="kp-bulk-bar">
          <label className="kp-check-label">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(e) => toggleAll(allCurrentIds, e.target.checked)}
            />
            Seleccionar todas ({selectedIds.length} seleccionadas)
          </label>

          {selectedIds.length > 0 && (
            <>
              {!showArchived && (
                <button
                  type="button"
                  className="leisure kp-btn-sm"
                  onClick={() => setConfirmAction({ type: 'bulk-archive', ids: selectedIds })}
                >
                  Archivar seleccionadas ({selectedIds.length})
                </button>
              )}
              <button
                type="button"
                className="danger-solid kp-btn-sm"
                onClick={() => setConfirmAction({ type: 'bulk-delete', ids: selectedIds })}
              >
                Eliminar seleccionadas ({selectedIds.length})
              </button>
            </>
          )}
        </div>
      )}

      {loading && <p className="muted">Cargando…</p>}
      </div>

      {loading && <p>Cargando…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <div className="kp-panel">
          <p className="muted" style={{ margin: 0 }}>No hay actividades disponibles.</p>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <>
          <div className="kp-activities-grid">
            {activities.map((a) => {
              const enrolledCount = a.participants?.length ?? 0;
              const maxCount = a.capacity?.maxParticipants ?? 0;
              const isJoined = Boolean(
                user &&
                  a.participants?.some((p) =>
                    typeof p === 'string' ? p === user._id : p.userId === user._id,
                  ),
              );
              const creatorId = typeof a.creatorId === 'string' ? a.creatorId : a.creatorId?._id;
              const isMine = Boolean(user) && creatorId === user?._id;
              const isFull = enrolledCount >= maxCount || a.status === 'FULL';
              const isUnavailable = isFull || a.status === 'COMPLETED' || a.status === 'CANCELLED';
              const isLeisure = a.category.toUpperCase() === 'LEISURE';
const isClosedStatus = a.status === 'COMPLETED' || a.status === 'CANCELLED';
const isUnavailable = isFull || isClosedStatus;
const isLastSpots =
  a.status === 'OPEN' &&
  !isFull &&
  maxCount > 0 &&
  maxCount - enrolledCount <= 3;

              return (
                <article
                  key={a._id}
                  className={`kp-activity-card ${isLeisure ? 'kp-activity-card--leisure' : ''}`}
                >
                  <div style={{ display: 'grid', gap: '0.65rem' }}>
                    <div className="kp-activity-top">
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', minWidth: 0 }}>
                        {isAdmin && (
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${a.title}`}
                            checked={selected.has(a._id)}
                            onChange={() => toggle(a._id)}
                            style={{ marginTop: '0.2rem', flexShrink: 0 }}
                          />
                        )}
                        <div className="kp-activity-badges">
                          <span className={`kp-badge ${isLeisure ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
                            {a.category} · {a.subcategory}
                          </span>
                          <span className="kp-badge">{a.modality}</span>
                          <span className={`kp-badge ${a.status === 'OPEN' ? 'kp-badge--mint' : ''}`}>
                            {a.status}
                          </span>
                          {a.deleted && <span className="kp-badge kp-badge--danger">Archivada</span>}
                        </div>
                      </div>

                      <span className="kp-price-pill">
                        {a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}
                      </span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div>
                      <h2 style={{ margin: '0 0 0.25rem 0' }}>{a.title}</h2>
                      <small style={{ color: 'var(--muted)' }}>
                        {a.category} · {a.subcategory} · {a.modality} · Estado: <strong>{a.status}</strong>
                      </small>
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
                        <span className="kp-meta-label">Horario</span>
                        <span className="kp-meta-val">
                          {a.schedule?.startTime ? new Date(a.schedule.startTime).toLocaleString() : '—'}
                          {a.schedule?.endTime ? ` — ${new Date(a.schedule.endTime).toLocaleString()}` : ''}
                        </span>
                      </div>
                      <div className="kp-meta-row">
                        <span className="kp-meta-label">Plazas</span>
                        <span className={`kp-badge ${isFull ? '' : 'kp-badge--mint'}`}>
                          {!isFull && <span className="kp-pulse-dot" aria-hidden="true" />}
                          {enrolledCount} / {maxCount} plazas
                        </span>
                      </div>
                    </div>

                    <div className="kp-activity-footer">
                      <div className="kp-activity-actions">
                        {/* Acción de inscripción (solo rol USER, el backend rechaza ADMIN con 403) */}
                        {user && !isAdmin && !showArchived && (
                  <div style={{ fontSize: '0.9rem', color: 'var(--muted)', display: 'grid', gap: '0.25rem' }}>
                    <div>
                      <strong style={{ color: 'var(--text)' }}>Ubicación:</strong> {a.location?.addressName ?? 'Sin dirección'}
                    </div>
                    <div>
                      <strong style={{ color: 'var(--text)' }}>Horario:</strong>{' '}
                      {a.schedule?.startTime ? new Date(a.schedule.startTime).toLocaleString() : '—'}
                      {a.schedule?.endTime ? ` — ${new Date(a.schedule.endTime).toLocaleString()}` : ''}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
  <span>
    <strong style={{ color: 'var(--text)' }}>Plazas:</strong> {enrolledCount} / {maxCount}
  </span>
  {isLastSpots && (
    <span
      style={{
        padding: '0.15rem 0.5rem',
        backgroundColor: '#fef3c7',
        color: '#92400e',
        border: '1px solid #f59e0b',
        borderRadius: '999px',
        fontSize: '0.75rem',
        fontWeight: 600,
      }}
    >
      Últimas plazas
    </span>
  )}
  {isClosedStatus && (
    <span
      style={{
        padding: '0.15rem 0.5rem',
        backgroundColor: '#fee2e2',
        color: '#991b1b',
        border: '1px solid #ef4444',
        borderRadius: '999px',
        fontSize: '0.75rem',
        fontWeight: 600,
      }}
    >
      Esta actividad ya no está disponible
    </span>
  )}
</div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '1rem' }}>
                    {/* Acción de inscripción (USER y ADMIN) */}
                    {user && (
                      <>
                        {isJoined ? (
                          <>
                            {isJoined ? (
                              <>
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
                              </>
                            ) : (
                              !isUnavailable &&
                              a.status === 'OPEN' && (
                                <button
                                  type="button"
                                  className={`kp-btn-sm ${isLeisure ? 'leisure' : ''}`}
                                  disabled={enrollingId === a._id}
                                  onClick={() => handleEnroll(a._id)}
                                >
                                  {enrollingId === a._id ? 'Inscribiendo…' : 'Inscribirme'}
                                </button>
                              )
                            )}
                          </>
                        )}

                        {/* Acciones exclusivas de ADMIN */}
                        {isAdmin && (
                          <>
                            {!a.deleted && (
                              <Link to={`/activities/${a._id}/edit`} className="button secondary kp-btn-sm">
                                Editar
                              </Link>
                            )}

                            {!a.deleted ? (
                              <button
                                type="button"
                                className="leisure kp-btn-sm"
                                onClick={() => setConfirmAction({ type: 'archive', id: a._id, title: a.title })}
                              >
                                Archivar
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="mint kp-btn-sm"
                                onClick={() => setConfirmAction({ type: 'restore', id: a._id, title: a.title })}
                              >
                                Restaurar
                              </button>
                            )}

                            <button
                              type="button"
                              className="danger-solid kp-btn-sm"
                              onClick={() => setConfirmAction({ type: 'delete', id: a._id, title: a.title })}
                            >
                              Eliminar
                            </button>
                          </>
                        )}

                        {/* Denunciar: no en archivadas ni en mis propias actividades */}
                        {user && !a.deleted && !isMine && (
                          <Link
                            to={`/reports/new?targetType=ACTIVITY&targetId=${a._id}&title=${encodeURIComponent(a.title)}`}
                            className="button secondary kp-btn-sm"
                            style={{ marginLeft: 'auto' }}
                          >
                            Denunciar
                          </Link>
                        )}
                      </div>
                    </div>
                          )
                        )}
                      </>
                    )}

                    {/* Denunciar: no en mis propias actividades */}
                    {user && !isMine && (
                      <Link
                        to={`/reports/new?targetType=ACTIVITY&targetId=${a._id}&title=${encodeURIComponent(a.title)}`}
                      >
                        <button type="button">Denunciar</button>
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </>
      )}
    </section>
  );
}
