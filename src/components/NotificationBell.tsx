import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { NotificationItem, NotificationType } from '../models';
import { notificationService } from '../services/notification.service';
import { errorMessage, isAbort } from '../utils/api-error';

const TYPE_META: Record<NotificationType, { icon: string; badgeClass: string; label: string }> = {
  ACTIVITY_REPORTED: {
    icon: '⚠️',
    badgeClass: 'kp-notif-icon--warning',
    label: 'Denuncia',
  },
  ACTIVITY_AUTO_HIDDEN: {
    icon: '🚫',
    badgeClass: 'kp-notif-icon--danger',
    label: 'Ocultada',
  },
  ACTIVITY_INVITE: {
    icon: '✉️',
    badgeClass: 'kp-notif-icon--leisure',
    label: 'Invitación',
  },
  FRIEND_JOINED_ACTIVITY: {
    icon: '👥',
    badgeClass: 'kp-notif-icon--mint',
    label: 'Amigos',
  },
  ACTIVITY_RECOMMENDED: {
    icon: '✨',
    badgeClass: 'kp-notif-icon--sport',
    label: 'Recomendación',
  },
  FRIEND_REQUEST: {
    icon: '🤝',
    badgeClass: 'kp-notif-icon--mint',
    label: 'Solicitud de amistad',
  },
  ACTIVITY_NEW_PARTICIPANT: {
    icon: '🎉',
    badgeClass: 'kp-notif-icon--mint',
    label: 'Nuevo participante',
  },
  STORE_HOST_REQUEST: {
    icon: '🏪',
    badgeClass: 'kp-notif-icon--warning',
    label: 'Solicitud de tienda',
  },
  STORE_HOST_APPROVED: {
    icon: '✅',
    badgeClass: 'kp-notif-icon--mint',
    label: 'Tienda aprobada',
  },
  STORE_HOST_REJECTED: {
    icon: '❌',
    badgeClass: 'kp-notif-icon--danger',
    label: 'Solicitud rechazada',
  },
};

function formatRelativeTime(isoDate: string): string {
  const dateMs = new Date(isoDate).getTime();
  if (Number.isNaN(dateMs)) return '';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - dateMs) / 1000));
  if (diffSeconds < 60) return 'Ahora';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `Hace ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;

  const diffDays = Math.floor(diffHours / 24);
  return `Hace ${diffDays} d`;
}

function getRelatedActivityId(item: NotificationItem): string | null {
  if (!item.relatedActivityId) return null;
  if (typeof item.relatedActivityId === 'string') return item.relatedActivityId;
  return item.relatedActivityId._id ?? null;
}

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback((signal?: AbortSignal) => {
    notificationService
      .getAll(signal)
      .then((res) => {
        setNotifications(res.notifications ?? []);
        setUnreadCount(res.unreadCount ?? 0);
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
  }, []);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetchNotifications(controller.signal);

    const handleFocus = () => {
      fetchNotifications();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      controller.abort();
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, fetchNotifications]);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const sortedNotifications = useMemo(
    () =>
      [...notifications].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [notifications],
  );

  if (!user) return null;

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      setLoading(true);
      fetchNotifications();
    }
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        const res = await notificationService.markAsRead(item._id);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, read: true } : n)),
        );
        setUnreadCount(res.unreadCount);
      } catch (err) {
        setError(errorMessage(err));
      }
    }

    setOpen(false);
    const activityId = getRelatedActivityId(item);
    if (activityId) {
      navigate(`/activities/${activityId}`);
    } else if (item.type === 'FRIEND_REQUEST') {
      navigate('/chat');
    } else if (item.type === 'STORE_HOST_APPROVED' || item.type === 'STORE_HOST_REJECTED') {
      navigate('/');
    }
  };

  const handleMarkAllAsRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="nav-notif-wrap" ref={containerRef}>
      <button
        type="button"
        className={`nav-btn nav-notif-btn ${open ? 'is-open' : ''}`}
        aria-label="Notificaciones"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={handleToggle}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="nav-notif-badge" aria-label={`${unreadCount} notificaciones no leídas`}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="kp-notif-dropdown" role="region" aria-label="Centro de notificaciones">
          <div className="kp-notif-header">
            <strong>Notificaciones</strong>
            <button
              type="button"
              className="kp-notif-mark-all"
              disabled={markingAll || unreadCount === 0}
              onClick={handleMarkAllAsRead}
            >
              {markingAll ? 'Marcando…' : 'Marcar todas como leídas'}
            </button>
          </div>

          {error && (
            <p role="alert" style={{ margin: '0.5rem' }}>
              {error}
            </p>
          )}

          {loading && notifications.length === 0 ? (
            <p className="kp-notif-empty">Cargando notificaciones…</p>
          ) : sortedNotifications.length === 0 ? (
            <p className="kp-notif-empty">No tienes notificaciones por ahora.</p>
          ) : (
            <div className="kp-notif-list">
              {sortedNotifications.map((item) => {
                const meta = TYPE_META[item.type] ?? TYPE_META.ACTIVITY_RECOMMENDED;
                return (
                  <button
                    key={item._id}
                    type="button"
                    className={`kp-notif-item ${!item.read ? 'kp-notif-item--unread' : ''}`}
                    onClick={() => handleNotificationClick(item)}
                  >
                    <span className={`kp-notif-icon ${meta.badgeClass}`} aria-hidden="true">
                      {meta.icon}
                    </span>
                    <span className="kp-notif-content">
                      <span className="kp-notif-top">
                        <span className="kp-notif-title">{item.title}</span>
                        {!item.read && (
                          <span className="kp-notif-dot" aria-label="No leída" />
                        )}
                      </span>
                      <span className="kp-notif-message">{item.message}</span>
                      <span className="kp-notif-meta">
                        <span>{meta.label}</span>
                        <span>·</span>
                        <span>{formatRelativeTime(item.createdAt)}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
