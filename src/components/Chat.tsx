import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { activityService } from '../services/activity.service';
import { userService, type ChatUser } from '../services/user.service';
import {
  socketService,
  chatRooms,
  type ChatMessage,
} from '../services/socket.service';
import type { Activity } from '../models';
import { errorMessage } from '../utils/api-error';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';
type PanelMode = 'room' | 'inbox';

export function Chat() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const currentUserId = user?._id ?? (user as { id?: string } | null)?.id ?? '';

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [errorMessageBanner, setErrorMessageBanner] = useState<string | null>(null);

  const [panelMode, setPanelMode] = useState<PanelMode>('room');
  const [activeRoom, setActiveRoom] = useState<string>(() => chatRooms.general());
  const [activeRoomTitle, setActiveRoomTitle] = useState<string>('Chat general');
  const [activeDirectFriendId, setActiveDirectFriendId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inboxMessages, setInboxMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');

  const [allActivities, setAllActivities] = useState<Activity[]>([]);
  const [joinedActivities, setJoinedActivities] = useState<Activity[]>([]);
  const [enrolledActivityIds, setEnrolledActivityIds] = useState<Set<string>>(new Set());
  const [enrollingActivityId, setEnrollingActivityId] = useState<string | null>(null);

  const [friends, setFriends] = useState<ChatUser[]>([]);
  const [friendRequests, setFriendRequests] = useState<ChatUser[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<ChatUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedProfile, setSelectedProfile] = useState<ChatUser | null>(null);
  const [friendBusyId, setFriendBusyId] = useState<string | null>(null);

  const [showInvitePicker, setShowInvitePicker] = useState(false);
  const [invitingActivityId, setInvitingActivityId] = useState<string | null>(null);

  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [userNames, setUserNames] = useState<Record<string, string>>({});

  const activeRoomRef = useRef<string>(activeRoom);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  const openActivitiesWithSpots = useMemo(
    () =>
      allActivities
        .filter(
          (act) =>
            !act.deleted &&
            act.status === 'OPEN' &&
            act.participants.length < act.capacity.maxParticipants,
        )
        .sort((a, b) => {
          const aEnrolled = enrolledActivityIds.has(a._id) ? 0 : 1;
          const bEnrolled = enrolledActivityIds.has(b._id) ? 0 : 1;
          return aEnrolled - bEnrolled;
        }),
    [allActivities, enrolledActivityIds],
  );

  // Cargar actividades, amigos, usuarios e inbox inicial
  useEffect(() => {
    if (!currentUserId || !user) return;
    const controller = new AbortController();

    setUserNames((prev) => ({ ...prev, [currentUserId]: user.name }));

    activityService
      .getAll({ limit: 100 }, controller.signal)
      .then((res) => {
        const namesFromActivities: Record<string, string> = {};
        const mine: Activity[] = [];
        const enrolledIds = new Set<string>();

        for (const act of res.data) {
          if (typeof act.creatorId === 'object' && act.creatorId?._id && act.creatorId?.name) {
            namesFromActivities[act.creatorId._id] = act.creatorId.name;
          }
          for (const p of act.participants) {
            if (p.userId && p.name) {
              namesFromActivities[p.userId] = p.name;
            }
          }
          if (!act.deleted && act.participants.some((p) => p.userId === currentUserId)) {
            mine.push(act);
            enrolledIds.add(act._id);
          }
        }

        setAllActivities(res.data);
        setJoinedActivities(mine);
        setEnrolledActivityIds(enrolledIds);
        if (Object.keys(namesFromActivities).length > 0) {
          setUserNames((prev) => ({ ...prev, ...namesFromActivities }));
        }
      })
      .catch(() => {});

    userService
      .getFriends(controller.signal)
      .then((res) => {
        setFriends(res.friends);
        const friendNames: Record<string, string> = {};
        for (const f of res.friends) friendNames[f._id] = f.name;
        if (Object.keys(friendNames).length > 0) {
          setUserNames((prev) => ({ ...prev, ...friendNames }));
        }
      })
      .catch(() => {});

    userService
      .getFriendRequests(controller.signal)
      .then((res) => {
        setFriendRequests(res.requests);
      })
      .catch(() => {});

    userService
      .getInbox(controller.signal)
      .then((res) => {
        setInboxMessages(res.messages);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [currentUserId, user]);

  // Buscar usuarios para añadir como amigos
  useEffect(() => {
    if (!currentUserId) return;
    const controller = new AbortController();

    userService
      .getChatUsers(userSearch, controller.signal)
      .then((res) => {
        setDirectoryUsers(res.users);
        const names: Record<string, string> = {};
        for (const u of res.users) names[u._id] = u.name;
        if (Object.keys(names).length > 0) {
          setUserNames((prev) => ({ ...prev, ...names }));
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [currentUserId, userSearch]);

  // Suscripción principal a Socket.IO y cierre limpio al desmontar
  useEffect(() => {
    setConnectionStatus('connecting');
    setErrorMessageBanner(null);

    const unsubscribe = socketService.subscribe({
      onConnect: () => {
        setConnectionStatus('connected');
        setErrorMessageBanner(null);
        socketService.joinRoom(activeRoomRef.current);
      },
      onDisconnect: () => {
        setConnectionStatus('disconnected');
      },
      onConnectError: (err) => {
        setConnectionStatus('error');
        setErrorMessageBanner(
          err.message || 'No se pudo conectar con el servidor de chat.',
        );
      },
      onHistory: (history) => {
        setMessages(history);
        setErrorMessageBanner(null);

        const historyNames: Record<string, string> = {};
        for (const msg of history) {
          if (msg.user?._id && msg.user?.name) {
            historyNames[msg.user._id] = msg.user.name;
          }
        }
        if (Object.keys(historyNames).length > 0) {
          setUserNames((prev) => ({ ...prev, ...historyNames }));
        }
      },
      onMessage: (message) => {
        if (message.user?._id && message.user?.name) {
          setUserNames((prev) => ({
            ...prev,
            [message.user._id]: message.user.name,
          }));
        }

        if (message.room === activeRoomRef.current) {
          setMessages((prev) => {
            if (prev.some((m) => m._id === message._id)) return prev;
            return [...prev, message];
          });
        }
      },
      onInboxNotification: (message) => {
        setInboxMessages((prev) => {
          if (prev.some((m) => m._id === message._id)) return prev;
          return [message, ...prev];
        });
        showToast(message.text);
      },
      onFriendRequest: (requester) => {
        setFriendRequests((prev) =>
          prev.some((r) => r._id === requester._id) ? prev : [...prev, requester],
        );
        setDirectoryUsers((prev) =>
          prev.map((u) => (u._id === requester._id ? { ...u, requestStatus: 'received' } : u)),
        );
        showToast(`${requester.name} te ha enviado una solicitud de amistad`);
      },
      onFriendAccepted: (newFriend) => {
        setFriends((prev) =>
          prev.some((f) => f._id === newFriend._id)
            ? prev
            : [...prev, newFriend].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setFriendRequests((prev) => prev.filter((r) => r._id !== newFriend._id));
        setDirectoryUsers((prev) =>
          prev.map((u) =>
            u._id === newFriend._id ? { ...u, isFriend: true, requestStatus: 'friends' } : u,
          ),
        );
        setSelectedProfile((prev) =>
          prev && prev._id === newFriend._id
            ? { ...prev, isFriend: true, requestStatus: 'friends' }
            : prev,
        );
        showToast(`${newFriend.name} ha aceptado tu solicitud de amistad`);
      },
      onUsersOnline: (ids) => {
        setOnlineUserIds(Array.isArray(ids) ? ids.filter(Boolean) : []);
      },
      onChatError: (err) => {
        setErrorMessageBanner(err.message);
      },
    });

    return () => {
      unsubscribe();
      socketService.disconnect();
    };
  }, [showToast]);

  // Auto-scroll hasta el último mensaje al actualizar la conversación
  useEffect(() => {
    if (panelMode === 'room') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, panelMode]);

  const handleSelectRoom = (room: string, title: string, directFriendId: string | null = null) => {
    if (!room) return;
    setPanelMode('room');
    setShowInvitePicker(false);
    setActiveDirectFriendId(directFriendId);
    if (room === activeRoom && panelMode === 'room') return;
    setActiveRoom(room);
    setActiveRoomTitle(title);
    setMessages([]);
    setErrorMessageBanner(null);
    socketService.joinRoom(room);
  };

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    socketService.sendMessage(activeRoom, trimmed);
    setText('');
  };

  const handleAddFriend = async (target: ChatUser) => {
    setFriendBusyId(target._id);
    try {
      const res = await userService.addFriend(target._id);

      if (res.status === 'accepted' || res.status === 'already_friends') {
        const addedFriend = res.friend ?? { ...target, isFriend: true, requestStatus: 'friends' as const };
        setFriends((prev) =>
          prev.some((f) => f._id === addedFriend._id)
            ? prev
            : [...prev, addedFriend].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setFriendRequests((prev) => prev.filter((r) => r._id !== target._id));
        setDirectoryUsers((prev) =>
          prev.map((u) =>
            u._id === target._id ? { ...u, isFriend: true, requestStatus: 'friends' } : u,
          ),
        );
        setSelectedProfile((prev) =>
          prev && prev._id === target._id
            ? { ...prev, isFriend: true, requestStatus: 'friends' }
            : prev,
        );
        showToast(`Tú y ${target.name} ya sois amigos`);
      } else {
        setDirectoryUsers((prev) =>
          prev.map((u) =>
            u._id === target._id ? { ...u, isFriend: false, requestStatus: 'sent' } : u,
          ),
        );
        setSelectedProfile((prev) =>
          prev && prev._id === target._id
            ? { ...prev, isFriend: false, requestStatus: 'sent' }
            : prev,
        );
        showToast(`Solicitud de amistad enviada a ${target.name}`);
      }
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setFriendBusyId(null);
    }
  };

  const handleAcceptFriendRequest = async (requester: ChatUser) => {
    setFriendBusyId(requester._id);
    try {
      const res = await userService.acceptFriendRequest(requester._id);
      const addedFriend = res.friend ?? { ...requester, isFriend: true, requestStatus: 'friends' as const };
      setFriends((prev) =>
        prev.some((f) => f._id === addedFriend._id)
          ? prev
          : [...prev, addedFriend].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setFriendRequests((prev) => prev.filter((r) => r._id !== requester._id));
      setDirectoryUsers((prev) =>
        prev.map((u) =>
          u._id === requester._id ? { ...u, isFriend: true, requestStatus: 'friends' } : u,
        ),
      );
      setSelectedProfile((prev) =>
        prev && prev._id === requester._id
          ? { ...prev, isFriend: true, requestStatus: 'friends' }
          : prev,
      );
      showToast(`Ahora tú y ${requester.name} sois amigos`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setFriendBusyId(null);
    }
  };

  const handleRejectFriendRequest = async (requester: ChatUser) => {
    setFriendBusyId(requester._id);
    try {
      await userService.rejectFriendRequest(requester._id);
      setFriendRequests((prev) => prev.filter((r) => r._id !== requester._id));
      setDirectoryUsers((prev) =>
        prev.map((u) =>
          u._id === requester._id ? { ...u, isFriend: false, requestStatus: 'none' } : u,
        ),
      );
      showToast(`Solicitud de ${requester.name} rechazada`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setFriendBusyId(null);
    }
  };

  const handleRemoveFriend = async (friendId: string, name: string) => {
    setFriendBusyId(friendId);
    try {
      await userService.removeFriend(friendId);
      setFriends((prev) => prev.filter((f) => f._id !== friendId));
      setDirectoryUsers((prev) =>
        prev.map((u) =>
          u._id === friendId ? { ...u, isFriend: false, requestStatus: 'none' } : u,
        ),
      );
      setSelectedProfile((prev) =>
        prev && prev._id === friendId
          ? { ...prev, isFriend: false, requestStatus: 'none' }
          : prev,
      );
      showToast(`${name} eliminado de tus amigos`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setFriendBusyId(null);
    }
  };

  const handleEnrollFromMessage = async (activityId: string, title?: string) => {
    setEnrollingActivityId(activityId);
    try {
      await activityService.enroll(activityId);
      setEnrolledActivityIds((prev) => {
        const next = new Set(prev);
        next.add(activityId);
        return next;
      });
      // Refrescar lista de actividades inscritas para mostrar su sala de chat
      const refreshed = await activityService.getAll({ limit: 100 });
      setAllActivities(refreshed.data);
      setJoinedActivities(
        refreshed.data.filter(
          (act) => !act.deleted && act.participants.some((p) => p.userId === currentUserId),
        ),
      );
      showToast(`Te has inscrito en ${title ?? 'la actividad'}`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setEnrollingActivityId(null);
    }
  };

  const handleInviteToActivity = async (activity: Activity) => {
    if (!activeDirectFriendId) return;
    setInvitingActivityId(activity._id);
    try {
      await activityService.inviteFriend(activity._id, activeDirectFriendId);
      setShowInvitePicker(false);
      showToast(`Invitación a ${activity.title} enviada`);
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setInvitingActivityId(null);
    }
  };

  const statusConfig: Record<
    ConnectionStatus,
    { label: string; badgeClass: string; dotClass: string }
  > = {
    connected: { label: 'Conectado', badgeClass: 'kp-badge--mint', dotClass: '' },
    connecting: { label: 'Conectando…', badgeClass: 'kp-badge--warning', dotClass: 'kp-pulse-dot--warning' },
    disconnected: { label: 'Desconectado', badgeClass: '', dotClass: 'kp-pulse-dot--muted' },
    error: { label: 'Error de conexión', badgeClass: 'kp-badge--danger', dotClass: 'kp-pulse-dot--danger' },
  };

  const currentStatus = statusConfig[connectionStatus];

  const renderActivityCard = (msg: ChatMessage) => {
    if (!msg.activity) return null;
    const isEnrolled = enrolledActivityIds.has(msg.activity._id);
    const isEnrolling = enrollingActivityId === msg.activity._id;
    const isMine = currentUserId === msg.user._id;

    return (
      <div className="kp-activity-invite-card">
        <strong>{msg.activity.title}</strong>
        <div className="kp-activity-invite-meta">
          {msg.activity.category && <span>{msg.activity.category}</span>}
          {msg.activity.addressName && <span>📍 {msg.activity.addressName}</span>}
          {msg.activity.startTime && (
            <span>
              🗓️{' '}
              {new Date(msg.activity.startTime).toLocaleDateString([], {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
        <div className="kp-activity-invite-actions">
          <Link
            to={`/activities?search=${encodeURIComponent(msg.activity.title)}`}
            className="button secondary kp-btn-sm"
          >
            Ver actividad
          </Link>
          {!isMine && (
            <button
              type="button"
              className="kp-btn-sm"
              disabled={isEnrolled || isEnrolling}
              onClick={() => handleEnrollFromMessage(msg.activity!._id, msg.activity!.title)}
            >
              {isEnrolled ? 'Ya estás inscrito' : isEnrolling ? 'Inscribiendo…' : 'Inscribirme'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="kp-chat-shell">
      {/* Cabecera e indicador de estado */}
      <div className="card kp-chat-header">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Chat, amigos e invitaciones</h1>
          <p className="muted" style={{ margin: '0.25rem 0 0' }}>
            Conecta con deportistas, chatea directamente, envía invitaciones y revisa tu bandeja de entrada.
          </p>
        </div>

        <span className={`kp-badge ${currentStatus.badgeClass}`}>
          <span className={`kp-pulse-dot ${currentStatus.dotClass}`} aria-hidden="true" />
          {currentStatus.label}
        </span>
      </div>

      {/* Banner de error de conexión o de sala */}
      {errorMessageBanner && (
        <div
          className="alert"
          role="alert"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span>{errorMessageBanner}</span>
          <button
            type="button"
            className="danger kp-btn-sm"
            onClick={() => setErrorMessageBanner(null)}
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Layout responsive: Salas/Inbox + Conversación + Amigos/Buscador */}
      <div className="kp-chat-grid">
        {/* Columna izquierda: Bandeja de entrada y Salas */}
        <aside className="card kp-chat-sidebar">
          <div>
            <h3>Bandeja de entrada</h3>
            <button
              type="button"
              className={`kp-chat-room-btn ${panelMode === 'inbox' ? 'is-active' : ''}`}
              onClick={() => setPanelMode('inbox')}
            >
              Bandeja de entrada ({inboxMessages.length})
            </button>
          </div>

          <div>
            <h3>Salas</h3>
            <button
              type="button"
              className={`kp-chat-room-btn ${
                panelMode === 'room' && activeRoom === chatRooms.general() ? 'is-active' : ''
              }`}
              onClick={() => handleSelectRoom(chatRooms.general(), 'Chat general', null)}
            >
              # General
            </button>
          </div>

          <div>
            <h3>Mis actividades ({joinedActivities.length})</h3>

            {joinedActivities.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
                No estás inscrito en ninguna actividad todavía.
              </p>
            ) : (
              <div className="kp-chat-room-list">
                {joinedActivities.map((activity) => {
                  const roomId = chatRooms.activity(activity._id);
                  const isActive = panelMode === 'room' && activeRoom === roomId;
                  return (
                    <button
                      key={activity._id}
                      type="button"
                      className={`kp-chat-room-btn ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSelectRoom(roomId, activity.title, null)}
                      title={activity.title}
                    >
                      {activity.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Columna central: Bandeja de entrada o Hilo de mensajes */}
        <section className="card kp-chat-main">
          {panelMode === 'inbox' ? (
            <>
              <div className="kp-chat-room-bar">
                <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.02rem' }}>
                  Bandeja de entrada
                </strong>
                <span className="muted" style={{ fontSize: '0.82rem' }}>
                  Avisos de amigos e invitaciones
                </span>
              </div>

              <div className="kp-chat-messages">
                {inboxMessages.length === 0 ? (
                  <p className="muted" style={{ textAlign: 'center', margin: 'auto 0' }}>
                    No tienes avisos ni invitaciones pendientes.
                  </p>
                ) : (
                  inboxMessages.map((msg) => {
                    const time = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div key={msg._id} className="kp-chat-bubble" style={{ maxWidth: '100%' }}>
                        <div className="kp-chat-bubble-meta">
                          <strong>{msg.user.name}</strong>
                          <span>{time}</span>
                        </div>
                        <div className="kp-chat-bubble-text">{msg.text}</div>
                        {renderActivityCard(msg)}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <>
              <div className="kp-chat-room-bar">
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.02rem' }}>
                    {activeRoomTitle}
                  </strong>

                </div>

                {activeDirectFriendId && (
                  <button
                    type="button"
                    className="secondary kp-btn-sm"
                    onClick={() => setShowInvitePicker((prev) => !prev)}
                  >
                    {showInvitePicker ? 'Cerrar' : 'Invitar a actividad'}
                  </button>
                )}
              </div>

              {showInvitePicker && activeDirectFriendId && (
                <div className="kp-invite-picker">
                  <strong style={{ fontSize: '0.86rem' }}>
                    Selecciona una actividad con plazas disponibles:
                  </strong>
                  {openActivitiesWithSpots.length === 0 ? (
                    <span className="muted" style={{ fontSize: '0.84rem' }}>
                      No hay actividades abiertas con plazas disponibles.
                    </span>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {openActivitiesWithSpots.slice(0, 8).map((act) => {
                        const isEnrolled = enrolledActivityIds.has(act._id);
                        return (
                          <button
                            key={act._id}
                            type="button"
                            className={`kp-btn-sm ${
                              isEnrolled ? 'kp-invite-btn--enrolled' : 'secondary'
                            }`}
                            disabled={invitingActivityId === act._id}
                            onClick={() => handleInviteToActivity(act)}
                            title={
                              isEnrolled
                                ? 'Estás inscrito en esta actividad'
                                : 'Actividad disponible'
                            }
                          >
                            {invitingActivityId === act._id
                              ? 'Enviando…'
                              : isEnrolled
                                ? `✓ ${act.title}`
                                : act.title}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Lista de mensajes */}
              <div className="kp-chat-messages">
                {messages.length === 0 ? (
                  <p className="muted" style={{ textAlign: 'center', margin: 'auto 0' }}>
                    Aún no hay mensajes en esta sala. ¡Sé el primero en escribir!
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine = currentUserId === msg.user._id;
                    const time = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    return (
                      <div
                        key={msg._id}
                        className={`kp-chat-bubble ${isMine ? 'kp-chat-bubble--mine' : ''}`}
                      >
                        <div className="kp-chat-bubble-meta">
                          <strong>{isMine ? 'Tú' : msg.user.name}</strong>
                          <span>{time}</span>
                        </div>
                        <div className="kp-chat-bubble-text">{msg.text}</div>
                        {renderActivityCard(msg)}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Formulario de envío */}
              <form onSubmit={handleSendMessage} className="kp-chat-form">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Escribe un mensaje en ${activeRoomTitle}…`}
                  maxLength={2000}
                  disabled={connectionStatus !== 'connected'}
                />
                <button
                  type="submit"
                  disabled={connectionStatus !== 'connected' || !text.trim()}
                >
                  Enviar
                </button>
              </form>
            </>
          )}
        </section>

        {/* Columna derecha: Solicitudes, Amigos, búsqueda de usuarios y conectados */}
        <aside className="card kp-chat-sidebar">
          {friendRequests.length > 0 && (
            <div>
              <h3>Solicitudes ({friendRequests.length})</h3>
              <ul className="kp-chat-room-list">
                {friendRequests.map((reqUser) => (
                  <li key={reqUser._id} className="kp-user-card-mini">
                    <strong style={{ fontSize: '0.86rem' }}>{reqUser.name}</strong>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        className="kp-btn-sm"
                        disabled={friendBusyId === reqUser._id}
                        onClick={() => handleAcceptFriendRequest(reqUser)}
                      >
                        Aceptar
                      </button>
                      <button
                        type="button"
                        className="danger kp-btn-sm"
                        disabled={friendBusyId === reqUser._id}
                        onClick={() => handleRejectFriendRequest(reqUser)}
                      >
                        Rechazar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3>Amigos ({friends.length})</h3>
            {friends.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.84rem', margin: 0 }}>
                Aún no tienes amigos añadidos.
              </p>
            ) : (
              <ul className="kp-chat-room-list">
                {friends.map((friend) => {
                  const directRoom = chatRooms.direct(currentUserId, friend._id);
                  const isActiveDirect = panelMode === 'room' && activeRoom === directRoom;
                  const isOnline = onlineUserIds.includes(friend._id);

                  return (
                    <li key={friend._id} className="kp-friend-row">
                      <button
                        type="button"
                        className={`kp-chat-room-btn ${isActiveDirect ? 'is-active' : ''}`}
                        onClick={() =>
                          handleSelectRoom(directRoom, `Directo con ${friend.name}`, friend._id)
                        }
                        title={`Chatear con ${friend.name}`}
                      >
                        {isOnline && <span className="kp-pulse-dot" aria-hidden="true" />}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {friend.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="danger kp-btn-sm"
                        disabled={friendBusyId === friend._id}
                        onClick={() => handleRemoveFriend(friend._id, friend.name)}
                        title={`Eliminar a ${friend.name}`}
                        aria-label={`Eliminar amigo ${friend.name}`}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <h3>Amplía tu Huddle</h3>
            <input
              type="search"
              placeholder="Busca un Huddler..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              style={{ width: '100%', marginBottom: '0.5rem' }}
            />

            {selectedProfile && (
              <div className="kp-user-card-mini" style={{ marginBottom: '0.6rem' }}>
                <strong>{selectedProfile.name}</strong>
                {selectedProfile.bio && (
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    {selectedProfile.bio}
                  </span>
                )}
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {selectedProfile.isFriend ? (
                    <button
                      type="button"
                      className="secondary kp-btn-sm"
                      onClick={() =>
                        handleSelectRoom(
                          chatRooms.direct(currentUserId, selectedProfile._id),
                          `Directo con ${selectedProfile.name}`,
                          selectedProfile._id,
                        )
                      }
                    >
                      Chatear
                    </button>
                  ) : selectedProfile.requestStatus === 'sent' ? (
                    <button type="button" className="secondary kp-btn-sm" disabled>
                      Solicitud enviada
                    </button>
                  ) : selectedProfile.requestStatus === 'received' ? (
                    <button
                      type="button"
                      className="kp-btn-sm"
                      disabled={friendBusyId === selectedProfile._id}
                      onClick={() => handleAcceptFriendRequest(selectedProfile)}
                    >
                      Aceptar solicitud
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="kp-btn-sm"
                      disabled={friendBusyId === selectedProfile._id}
                      onClick={() => handleAddFriend(selectedProfile)}
                    >
                      {friendBusyId === selectedProfile._id ? 'Enviando…' : 'Enviar solicitud'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary kp-btn-sm"
                    onClick={() => setSelectedProfile(null)}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}

            <ul className="kp-chat-room-list" style={{ maxHeight: '180px', overflowY: 'auto' }}>
              {directoryUsers.map((u) => (
                <li key={u._id} className="kp-friend-row">
                  <button
                    type="button"
                    className="kp-chat-room-btn"
                    onClick={() => setSelectedProfile(u)}
                    title={`Ver perfil de ${u.name}`}
                  >
                    {u.name}
                  </button>
                  {!u.isFriend && u.requestStatus !== 'sent' && u.requestStatus !== 'received' && (
                    <button
                      type="button"
                      className="kp-btn-sm"
                      disabled={friendBusyId === u._id}
                      onClick={() => handleAddFriend(u)}
                      title={`Enviar solicitud a ${u.name}`}
                    >
                      +
                    </button>
                  )}
                  {u.requestStatus === 'sent' && (
                    <span className="muted" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                      Pendiente
                    </span>
                  )}
                  {u.requestStatus === 'received' && (
                    <button
                      type="button"
                      className="kp-btn-sm"
                      disabled={friendBusyId === u._id}
                      onClick={() => handleAcceptFriendRequest(u)}
                      title={`Aceptar solicitud de ${u.name}`}
                    >
                      ✓
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3>Conectados ({onlineUserIds.length})</h3>
            {onlineUserIds.length === 0 ? (
              <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
                Ningún usuario conectado.
              </p>
            ) : (
              <ul className="kp-chat-room-list">
                {onlineUserIds.map((onlineId) => {
                  const isMe = currentUserId === onlineId;
                  const displayName =
                    userNames[onlineId] ?? `Usuario ${onlineId.slice(-4)}`;
                  const directRoom = currentUserId
                    ? chatRooms.direct(currentUserId, onlineId)
                    : '';
                  const isActiveDirect =
                    panelMode === 'room' && !isMe && activeRoom === directRoom;

                  return (
                    <li key={onlineId}>
                      {isMe ? (
                        <div className="kp-online-self">
                          <span className="kp-pulse-dot" aria-hidden="true" />
                          <span>{displayName} (tú)</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!directRoom}
                          className={`kp-chat-room-btn ${isActiveDirect ? 'is-active' : ''}`}
                          onClick={() =>
                            handleSelectRoom(directRoom, `Directo con ${displayName}`, onlineId)
                          }
                          title={`Abrir chat directo con ${displayName}`}
                        >
                          <span className="kp-pulse-dot" aria-hidden="true" />
                          <span
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {displayName}
                          </span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
