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
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <div>
          <h1 style={{ margin: 0 }}>Actividades</h1>
          <small style={{ color: 'var(--muted)' }}>Total: {totalDocs}</small>
        </div>
        {canPublishActivities && (
          <Link to="/activities/new">
            <button type="button">Nueva actividad</button>
          </Link>
        )}
      </div>

      {/* Buscador y filtros */}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '1rem' }}>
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
      </div>

      {loading && <p>Cargando…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && activities.length === 0 && (
        <p>No hay actividades disponibles.</p>
      )}

      {!loading && !error && activities.length > 0 && (
        <>
          <div style={{ display: 'grid', gap: '1rem', marginBottom: '1rem' }}>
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
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '1rem',
                    backgroundColor: 'var(--surface)',
                    color: 'var(--text)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                    <div>
                      <h2 style={{ margin: '0 0 0.25rem 0' }}>{a.title}</h2>
                      <small style={{ color: 'var(--muted)' }}>
                        {a.category} · {a.subcategory} · {a.modality} · Estado: <strong>{a.status}</strong>
                      </small>
                    </div>
                    <span style={{ fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                      {a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}
                    </span>
                  </div>

                  <p style={{ margin: '0.75rem 0' }}>{a.description}</p>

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
                            <span
                              style={{
                                padding: '0.35rem 0.75rem',
                                backgroundColor: '#dcfce7',
                                color: '#166534',
                                borderRadius: '4px',
                                fontSize: '0.9rem',
                                fontWeight: 500,
                              }}
                            >
                              Inscrito
                            </span>

                            {a.status !== 'COMPLETED' && a.status !== 'CANCELLED' && (
                              <button
                                type="button"
                                className="danger"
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
                              disabled={enrollingId === a._id}
                              onClick={() => handleEnroll(a._id)}
                            >
                              {enrollingId === a._id ? 'Inscribiendo…' : 'Inscribirme'}
                            </button>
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