import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { activityService } from '../services/activity.service';
import { categoryService, type CategoryItem } from '../services/category.service';
import { userService, type ChatUser } from '../services/user.service';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { useListControls } from '../hooks/useListControls';
import { Pagination } from './Pagination';
import { ConfirmModal } from './ConfirmModal';
import { ACTIVITY_STATUSES, CATEGORIES, type Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';
import { trackSiteSearch } from '../services/matomo.service';

const PAGE_SIZE = 10;

export function ActivitiesList() {
  const { user, canPublishActivities } = useAuth();
  const { showToast } = useToast();
  const { search, page, setSearch, setPage } = useListControls();
  
  const isStoreHost = user?.role === 'STORE_HOST';

  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);

  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(() =>
    CATEGORIES.map((slug) => ({ name: slug, slug, subcategories: [] })),
  );
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [pendingStatusAction, setPendingStatusAction] = useState<{
    id: string;
    title: string;
    nextStatus: 'COMPLETED' | 'CANCELLED';
  } | null>(null);
  const [friends, setFriends] = useState<ChatUser[]>([]);
  const [inviteActivityId, setInviteActivityId] = useState<string | null>(null);
  const [invitingFriendId, setInvitingFriendId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    userService
      .getFriends(controller.signal)
      .then((res) => setFriends(res.friends))
      .catch(() => {});
    return () => controller.abort();
  }, [user]);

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
    page: onlyMine ? 1 : page,
    limit: onlyMine ? 100 : PAGE_SIZE,
    search,
    category: category ? category.toUpperCase() : '',
    status,
    showDeleted: false,
  });

  const visibleActivities = useMemo(() => {
    if (!onlyMine || !user) return activities;
    return activities.filter((a) => {
      const creatorId = typeof a.creatorId === 'string' ? a.creatorId : a.creatorId?._id;
      return creatorId === user._id;
    });
  }, [activities, onlyMine, user]);

   const displayedTotal = onlyMine ? visibleActivities.length : totalDocs;
useEffect(() => {
  const term = search.trim();
  if (loading || error || term.length < 2) return;

  const timer = setTimeout(() => {
    trackSiteSearch(
      term,
      category ? category.toUpperCase() : undefined,
      displayedTotal,
    );
  }, 600);

  return () => clearTimeout(timer);
}, [search, category, displayedTotal, loading, error]);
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

  const confirmStatusChange = async () => {
    if (!pendingStatusAction) return;
    const { id, nextStatus } = pendingStatusAction;
    const label = nextStatus === 'COMPLETED' ? 'finalizada' : 'cancelada';

    setUpdatingStatusId(id);
    try {
      await activityService.update(id, { status: nextStatus });
      showToast(`Actividad marcada como ${label}`);
      setPendingStatusAction(null);
      reload();
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleInviteFriend = async (activityId: string, activityTitle: string, friend: ChatUser) => {
    setInvitingFriendId(friend._id);
    try {
      await activityService.inviteFriend(activityId, friend._id);
      showToast(`Invitación a ${activityTitle} enviada a ${friend.name}`);
      setInviteActivityId(null);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setInvitingFriendId(null);
    }
  };

  return (
    <section className="kp-page">
      <div className="kp-page-header">
        <div>
          <h1>{isStoreHost ? 'Catálogo de actividades' : 'Actividades'}</h1>
          <small className="kp-section-sub">
            {onlyMine
              ? `${isStoreHost ? 'Mis actividades mostradas' : 'Organizadas por mí'}: ${displayedTotal}`
              : `Total disponibles: ${displayedTotal}`}
          </small>
        </div>
        {canPublishActivities && (
          <Link to="/activities/new" className={`button ${isStoreHost ? 'leisure' : ''}`}>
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

        {user && (
          <div className="kp-segmented" role="group" aria-label="Filtrar por autoría">
            <button
              type="button"
              className={!onlyMine ? 'active' : ''}
              onClick={() => {
                setOnlyMine(false);
                setPage(1);
              }}
            >
              Todas
            </button>
            <button
              type="button"
              className={onlyMine ? 'active seg-leisure' : ''}
              onClick={() => {
                setOnlyMine(true);
                setPage(1);
              }}
            >
              {isStoreHost ? 'Mis actividades' : 'Organizadas por mí'}
            </button>
          </div>
        )}
      </div>

      {loading && <p className="muted">Cargando…</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && visibleActivities.length === 0 && (
        <div className="kp-panel">
          <p className="muted" style={{ margin: 0 }}>
            {onlyMine
              ? 'No tienes actividades propias que coincidan con estos filtros.'
              : 'No hay actividades disponibles.'}
          </p>
        </div>
      )}

      {!loading && !error && visibleActivities.length > 0 && (
        <>
          <div className="kp-activities-grid">
            {visibleActivities.map((a) => {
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
              const isLeisure = a.category.toUpperCase() === 'LEISURE';

              const canManageMine = isMine && !isClosedStatus;
              const canShowEnrollBlock = Boolean(user) && !isStoreHost && !isMine;
              const canShowInviteButton = Boolean(user) && !isFull && !isClosedStatus && a.status === 'OPEN';
              const canShowReportButton = Boolean(user) && !isMine;
              const hasFooterActions =
                canManageMine ||
                (canShowEnrollBlock && (isJoined || (!isUnavailable && a.status === 'OPEN'))) ||
                canShowInviteButton ||canShowReportButton;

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
                        <span className="kp-badge">{a.modality}</span>
                        <span className={`kp-badge ${a.status === 'OPEN' ? 'kp-badge--mint' : ''}`}>
                          {a.status}
                        </span>
                        {isMine && (
                          <span className="kp-badge kp-badge--leisure">
                            Organizada por ti
                          </span>
                        )}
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
                        <span className="kp-meta-label">Horario</span>
                        <span className="kp-meta-val">
                          {a.schedule?.startTime ? new Date(a.schedule.startTime).toLocaleString() : '—'}
                          {a.schedule?.endTime ? ` — ${new Date(a.schedule.endTime).toLocaleString()}` : ''}
                        </span>
                      </div>
                      <div className="kp-meta-row">
                        <span className="kp-meta-label">Plazas</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                          <span className={`kp-badge ${isFull || isClosedStatus ? '' : 'kp-badge--mint'}`}>
                            {!isFull && !isClosedStatus && <span className="kp-pulse-dot" aria-hidden="true" />}
                            {enrolledCount} / {maxCount} plazas
                          </span>
                          {isLastSpots && (
                            <span className="kp-badge kp-badge--warning">Últimas plazas</span>
                          )}
                          {isClosedStatus && (
                            <span className="kp-badge kp-badge--danger">
                              Esta actividad ya no está disponible
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {hasFooterActions && (
                      <div className="kp-activity-footer">
                        <div className="kp-activity-actions">
                          {/* Gestión del creador (Editar / Finalizar / Cancelar) */}
                          {canManageMine && (
                            <>
                              <Link
                                to={`/activities/${a._id}/edit`}
                                className="button secondary kp-btn-sm"
                              >
                                Editar
                              </Link>
                              <button
                                type="button"
                                className="kp-btn-sm"
                                disabled={updatingStatusId === a._id}
                                onClick={() =>
                                  setPendingStatusAction({ id: a._id, title: a.title, nextStatus: 'COMPLETED' })
                                }
                              >
                                Finalizar
                              </button>
                              <button
                                type="button"
                                className="danger kp-btn-sm"
                                disabled={updatingStatusId === a._id}
                                onClick={() =>
                                  setPendingStatusAction({ id: a._id, title: a.title, nextStatus: 'CANCELLED' })
                                }
                              >
                                Cancelar
                              </button>
                            </>
                          )}

                          {/* Acción de inscripción (solo jugadores que no son el creador) */}
                          {canShowEnrollBlock && (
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

                        {/* Invitar amigo si hay plazas disponibles */}
                        {canShowInviteButton && (
                          <button
                            type="button"
                            className="secondary kp-btn-sm"
                            onClick={() =>
                              setInviteActivityId((prev) => (prev === a._id ? null : a._id))
                            }
                          >
                            Invitar amigo
                          </button>
                        )}

                        {/* Denunciar: no en mis propias actividades */}
                        {canShowReportButton && (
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
      )}
                    {inviteActivityId === a._id && (
                      <div className="kp-user-card-mini">
                        <strong style={{ fontSize: '0.84rem' }}>
                          Invitar a un amigo a {a.title}
                        </strong>
                        {friends.length === 0 ? (
                          <span className="muted" style={{ fontSize: '0.82rem' }}>
                            No tienes amigos añadidos.{' '}
                            <Link to="/chat">Añade amigos en Chat</Link>
                          </span>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                            {friends.map((friend) => (
                              <button
                                key={friend._id}
                                type="button"
                                className="kp-btn-sm"
                                disabled={invitingFriendId === friend._id}
                                onClick={() => handleInviteFriend(a._id, a.title, friend)}
                              >
                                {invitingFriendId === friend._id ? 'Enviando…' : friend.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {!onlyMine && (
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </>
      )}

      <ConfirmModal
        open={Boolean(pendingStatusAction)}
        title={
          pendingStatusAction?.nextStatus === 'COMPLETED'
            ? 'Finalizar actividad'
            : 'Cancelar actividad'
        }
        message={
          pendingStatusAction?.nextStatus === 'COMPLETED'
            ? `¿Confirmas que "${pendingStatusAction?.title}" ha finalizado? Se cerrarán las inscripciones.`
            : `¿Seguro que quieres cancelar "${pendingStatusAction?.title}"? Los participantes inscritos dejarán de verla como activa.`
        }
        confirmText={
          pendingStatusAction?.nextStatus === 'COMPLETED' ? 'Sí, finalizar' : 'Sí, cancelar actividad'
        }
        cancelText="Volver"
        busy={Boolean(updatingStatusId)}
        onConfirm={confirmStatusChange}
        onCancel={() => !updatingStatusId && setPendingStatusAction(null)}
      />
    </section>
  );
}