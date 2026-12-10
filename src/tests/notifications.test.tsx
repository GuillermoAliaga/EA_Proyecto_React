import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NotificationBell } from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { notificationService } from '../services/notification.service';
import type { NotificationItem } from '../models';

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../services/notification.service', () => ({
  notificationService: {
    getAll: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

const mockedUseAuth = vi.mocked(useAuth);
const mockedNotificationService = vi.mocked(notificationService);

const SAMPLE_NOTIFICATIONS: NotificationItem[] = [
  {
    _id: 'notif-old',
    recipientId: 'user-1',
    type: 'ACTIVITY_RECOMMENDED',
    title: 'Actividad recomendada',
    message: 'Pachanga 3v3 cerca de tu zona',
    relatedActivityId: { _id: 'act-1', title: 'Pachanga 3v3' },
    read: true,
    createdAt: '2026-12-09T10:00:00.000Z',
  },
  {
    _id: 'notif-new',
    recipientId: 'user-1',
    type: 'ACTIVITY_INVITE',
    title: 'Invitación a una actividad',
    message: 'Ana te ha invitado a Running Matinal',
    relatedActivityId: { _id: 'act-2', title: 'Running Matinal' },
    read: false,
    createdAt: '2026-12-10T10:00:00.000Z',
  },
];

function renderBell() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <div>
              <NotificationBell />
              <button type="button">Elemento externo</button>
            </div>
          }
        />
        <Route path="/activities/:id" element={<div>Detalle de actividad</div>} />
        <Route path="/chat" element={<div>Vista Chat</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('NotificationBell', () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: { _id: 'user-1', name: 'Marc R.', email: 'marc@test.com', role: 'USER' },
      loading: false,
      isAdmin: false,
      canPublishActivities: true,
      login: vi.fn(),
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
    });
    mockedNotificationService.getAll.mockResolvedValue({
      notifications: SAMPLE_NOTIFICATIONS,
      unreadCount: 1,
    });
    mockedNotificationService.markAsRead.mockResolvedValue({
      notification: { ...SAMPLE_NOTIFICATIONS[1], read: true },
      unreadCount: 0,
    });
    mockedNotificationService.markAllAsRead.mockResolvedValue({
      updatedCount: 1,
      unreadCount: 0,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('muestra el badge numérico con las notificaciones no leídas', async () => {
    renderBell();

    await waitFor(() => {
      expect(screen.getByLabelText('1 notificaciones no leídas').textContent).toBe('1');
    });
  });

  it('despliega el listado ordenado descendentemente y diferencia las no leídas', async () => {
    renderBell();

    await waitFor(() => {
      expect(screen.getByLabelText('1 notificaciones no leídas')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));

    const region = await screen.findByRole('region', { name: 'Centro de notificaciones' });
    const titles = Array.from(region.querySelectorAll('.kp-notif-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Invitación a una actividad', 'Actividad recomendada']);
    expect(screen.getAllByLabelText('No leída')).toHaveLength(1);
  });

  it('marca como leída una notificación al pulsarla y navega al detalle de la actividad', async () => {
    renderBell();

    await waitFor(() => {
      expect(screen.getByLabelText('1 notificaciones no leídas')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    const inviteBtn = await screen.findByText('Invitación a una actividad');
    fireEvent.click(inviteBtn);

    await waitFor(() => {
      expect(mockedNotificationService.markAsRead).toHaveBeenCalledWith('notif-new');
    });
    await waitFor(() => {
      expect(screen.getByText('Detalle de actividad')).toBeTruthy();
    });
  });

  it('marca todas como leídas y cierra al hacer clic fuera', async () => {
    renderBell();

    await waitFor(() => {
      expect(screen.getByLabelText('1 notificaciones no leídas')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    const markAllBtn = await screen.findByRole('button', { name: 'Marcar todas como leídas' });
    fireEvent.click(markAllBtn);

    await waitFor(() => {
      expect(mockedNotificationService.markAllAsRead).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByLabelText(/notificaciones no leídas/)).toBeNull();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Elemento externo' }));
    expect(screen.queryByRole('region', { name: 'Centro de notificaciones' })).toBeNull();
  });

  it('muestra un mensaje informativo cuando la bandeja está vacía', async () => {
    mockedNotificationService.getAll.mockResolvedValue({
      notifications: [],
      unreadCount: 0,
    });

    renderBell();

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    expect(await screen.findByText('No tienes notificaciones por ahora.')).toBeTruthy();
  });

  it('marca como leída una solicitud de amistad y navega al chat', async () => {
    const friendRequestNotif: NotificationItem = {
      _id: 'notif-friend-1',
      recipientId: 'user-1',
      type: 'FRIEND_REQUEST',
      title: 'Nueva solicitud de amistad',
      message: 'Carlos quiere agregarte como amigo.',
      read: false,
      createdAt: '2026-12-10T10:30:00.000Z',
    };

    mockedNotificationService.getAll.mockResolvedValue({
      notifications: [friendRequestNotif],
      unreadCount: 1,
    });
    mockedNotificationService.markAsRead.mockResolvedValueOnce({
      notification: { ...friendRequestNotif, read: true },
      unreadCount: 0,
    });

    renderBell();

    fireEvent.click(screen.getByRole('button', { name: 'Notificaciones' }));
    const friendBtn = await screen.findByText('Nueva solicitud de amistad');
    fireEvent.click(friendBtn);

    await waitFor(() => {
      expect(mockedNotificationService.markAsRead).toHaveBeenCalledWith('notif-friend-1');
    });
    await waitFor(() => {
      expect(screen.getByText('Vista Chat')).toBeTruthy();
    });
  });
});
