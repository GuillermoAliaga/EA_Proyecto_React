import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { UserPreferences } from '../components/UserPreferences';
import { ToastProvider } from '../context/ToastContext';
import { categoryService } from '../services/category.service';
import { userService } from '../services/user.service';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="mock-map">{children}</div>,
  TileLayer: () => null,
  Marker: () => <div data-testid="mock-marker" />,
  Circle: () => <div data-testid="mock-circle" />,
  useMap: () => ({ getZoom: () => 12, setView: vi.fn() }),
  useMapEvents: () => null,
}));

vi.mock('../services/category.service', () => ({
  categoryService: {
    getAll: vi.fn(),
  },
}));

vi.mock('../services/user.service', () => ({
  userService: {
    getMyPreferences: vi.fn(),
    updateMyPreferences: vi.fn(),
  },
}));

const mockedCategoryService = vi.mocked(categoryService);
const mockedUserService = vi.mocked(userService);

function renderPreferences() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <UserPreferences />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('UserPreferences', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    mockedCategoryService.getAll.mockResolvedValue([
      { name: 'Deporte', slug: 'SPORT', subcategories: [] },
      { name: 'Ocio', slug: 'LEISURE', subcategories: [] },
    ]);
    mockedUserService.getMyPreferences.mockResolvedValue({
      preferences: {
        favoriteCategories: [],
        radiusKm: 10,
      },
    });
    mockedUserService.updateMyPreferences.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('carga las preferencias por defecto y las categorías disponibles', async () => {
    renderPreferences();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Deporte/i })).toBeTruthy();
    });

    const radiusInput = screen.getByLabelText(/Radio máximo/i) as HTMLInputElement;
    expect(radiusInput.value).toBe('10');
    expect(screen.getByText(/0 seleccionadas/i)).toBeTruthy();
  });

  it('fija coordenadas al confirmar una sugerencia de Photon y guarda las preferencias', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [2.1686, 41.3874] },
              properties: {
                name: 'Plaça de Catalunya',
                city: 'Barcelona',
                country: 'España',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    mockedUserService.updateMyPreferences.mockResolvedValueOnce({
      preferences: {
        favoriteCategories: ['SPORT'],
        location: {
          type: 'Point',
          coordinates: [2.1686, 41.3874],
          addressName: 'Plaça de Catalunya, Barcelona, España',
        },
        radiusKm: 25,
      },
    });

    renderPreferences();

    const sportBtn = await screen.findByRole('button', { name: /Deporte/i });
    fireEvent.click(sportBtn);

    fireEvent.change(screen.getByLabelText(/Zona habitual/i), {
      target: { value: 'Plaça de Catalunya' },
    });

    const suggestionBtn = await screen.findByRole('button', {
      name: 'Plaça de Catalunya, Barcelona, España',
    });
    fireEvent.click(suggestionBtn);

    fireEvent.change(screen.getByLabelText(/Radio máximo/i), {
      target: { value: '25' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }));

    await waitFor(() => {
      expect(mockedUserService.updateMyPreferences).toHaveBeenCalledWith({
        favoriteCategories: ['SPORT'],
        radiusKm: 25,
        location: {
          type: 'Point',
          coordinates: [2.1686, 41.3874],
          addressName: 'Plaça de Catalunya, Barcelona, España',
        },
      });
    });

    expect(screen.getByText('Preferencias guardadas correctamente.')).toBeTruthy();
  });

  it('impide guardar cuando el radio es menor o igual a 0 o la dirección no está confirmada', async () => {
    renderPreferences();

    await screen.findByRole('button', { name: /Deporte/i });

    fireEvent.change(screen.getByLabelText(/Radio máximo/i), {
      target: { value: '0' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }));

    expect(mockedUserService.updateMyPreferences).not.toHaveBeenCalled();
    expect(screen.getAllByText(/El radio máximo debe ser mayor o igual a 1 km/i).length).toBeGreaterThan(0);
  });
});
