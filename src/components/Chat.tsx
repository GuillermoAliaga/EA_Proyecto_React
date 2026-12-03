import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { activityService } from '../services/activity.service';
import {
  socketService,
  chatRooms,
  type ChatMessage,
} from '../services/socket.service';
import type { Activity } from '../models';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export function Chat() {
  const { user } = useAuth();
  const currentUserId = user?._id ?? (user as { id?: string } | null)?.id ?? '';

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeRoom, setActiveRoom] = useState<string>(() => chatRooms.general());
  const [activeRoomTitle, setActiveRoomTitle] = useState<string>('Chat general');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');

  const [joinedActivities, setJoinedActivities] = useState<Activity[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [userNames, setUserNames] = useState<Record<string, string>>({});

  const activeRoomRef = useRef<string>(activeRoom);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const requestedMissingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  // Cargar actividades y diccionario inicial de nombres
  useEffect(() => {
    if (!currentUserId || !user) return;
    const controller = new AbortController();

    setUserNames((prev) => ({ ...prev, [currentUserId]: user.name }));

    activityService
      .getAll({ limit: 100 }, controller.signal)
      .then((res) => {
        const namesFromActivities: Record<string, string> = {};
        const mine: Activity[] = [];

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
          }
        }

        setJoinedActivities(mine);
        if (Object.keys(namesFromActivities).length > 0) {
          setUserNames((prev) => ({ ...prev, ...namesFromActivities }));
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [currentUserId, user]);

  // Si entra un usuario nuevo conectado cuyo nombre aún no tenemos, refrescar actividades
  useEffect(() => {
    const unknownIds = onlineUserIds.filter(
      (id) => Boolean(id) && !userNames[id] && !requestedMissingIdsRef.current.has(id),
    );
    if (unknownIds.length === 0) return;

    unknownIds.forEach((id) => requestedMissingIdsRef.current.add(id));

    activityService
      .getAll({ limit: 100 })
      .then((res) => {
        const resolved: Record<string, string> = {};
        for (const act of res.data) {
          if (typeof act.creatorId === 'object' && act.creatorId?._id && act.creatorId?.name) {
            resolved[act.creatorId._id] = act.creatorId.name;
          }
          for (const p of act.participants) {
            if (p.userId && p.name) resolved[p.userId] = p.name;
          }
        }
        if (Object.keys(resolved).length > 0) {
          setUserNames((prev) => ({ ...prev, ...resolved }));
        }
      })
      .catch(() => {});
  }, [onlineUserIds, userNames]);

  // Suscripción principal a Socket.IO y cierre limpio al desmontar
  useEffect(() => {
    setConnectionStatus('connecting');
    setErrorMessage(null);

    const unsubscribe = socketService.subscribe({
      onConnect: () => {
        setConnectionStatus('connected');
        setErrorMessage(null);
        socketService.joinRoom(activeRoomRef.current);
      },
      onDisconnect: () => {
        setConnectionStatus('disconnected');
      },
      onConnectError: (err) => {
        setConnectionStatus('error');
        setErrorMessage(
          err.message || 'No se pudo conectar con el servidor de chat.',
        );
      },
      onHistory: (history) => {
        setMessages(history);
        setErrorMessage(null);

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
      onUsersOnline: (ids) => {
        setOnlineUserIds(Array.isArray(ids) ? ids.filter(Boolean) : []);
      },
      onChatError: (err) => {
        setErrorMessage(err.message);
      },
    });

    return () => {
      unsubscribe();
      socketService.disconnect();
    };
  }, []);

  // Auto-scroll hasta el último mensaje al actualizar la conversación
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSelectRoom = (room: string, title: string) => {
    if (!room || room === activeRoom) return;
    setActiveRoom(room);
    setActiveRoomTitle(title);
    setMessages([]);
    setErrorMessage(null);
    socketService.joinRoom(room);
  };

  const handleSendMessage = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    socketService.sendMessage(activeRoom, trimmed);
    setText('');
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

  return (
    <div className="kp-chat-shell">
      {/* Cabecera e indicador de estado */}
      <div className="card kp-chat-header">
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Chat en tiempo real</h1>
          <p className="muted" style={{ margin: '0.25rem 0 0' }}>
            Habla con la comunidad, con los grupos de tus actividades o por mensaje directo.
          </p>
        </div>

        <span className={`kp-badge ${currentStatus.badgeClass}`}>
          <span className={`kp-pulse-dot ${currentStatus.dotClass}`} aria-hidden="true" />
          {currentStatus.label}
        </span>
      </div>

      {/* Banner de error de conexión o de sala */}
      {errorMessage && (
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
          <span>{errorMessage}</span>
          <button
            type="button"
            className="danger kp-btn-sm"
            onClick={() => setErrorMessage(null)}
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Layout responsive: Salas + Conversación + Usuarios online */}
      <div className="kp-chat-grid">
        {/* Columna izquierda: Salas */}
        <aside className="card kp-chat-sidebar">
          <div>
            <h3>Salas</h3>
            <button
              type="button"
              className={`kp-chat-room-btn ${activeRoom === chatRooms.general() ? 'is-active' : ''}`}
              onClick={() =>
                handleSelectRoom(chatRooms.general(), 'Chat general')
              }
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
                  const isActive = activeRoom === roomId;
                  return (
                    <button
                      key={activity._id}
                      type="button"
                      className={`kp-chat-room-btn ${isActive ? 'is-active' : ''}`}
                      onClick={() => handleSelectRoom(roomId, activity.title)}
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

        {/* Columna central: Hilo de mensajes */}
        <section className="card kp-chat-main">
          <div className="kp-chat-room-bar">
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.02rem' }}>
                {activeRoomTitle}
              </strong>
              <span
                className="muted"
                style={{
                  fontSize: '0.78rem',
                  marginLeft: '0.5rem',
                  wordBreak: 'break-all',
                }}
              >
                ({activeRoom})
              </span>
            </div>
          </div>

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
        </section>

        {/* Columna derecha: Usuarios conectados */}
        <aside className="card kp-chat-sidebar">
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
                  const isActiveDirect = !isMe && activeRoom === directRoom;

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
                            handleSelectRoom(directRoom, `Directo con ${displayName}`)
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
