import { useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Activity } from '../models';

const DEFAULT_CENTER: [number, number] = [41.3874, 2.1686]; // Barcelona

const MARKER_COLORS = {
  default: '#3b82f6',   // Azul: abierta con plazas
  joined: '#16a34a',    // Verde: usuario inscrito
  full: '#6b7280',      // Gris: completa / sin plazas
  cancelled: '#dc2626', // Rojo: cancelada
} as const;

type MarkerVariant = keyof typeof MARKER_COLORS;

function createPinIcon(variant: MarkerVariant): L.DivIcon {
  const fill = MARKER_COLORS[variant];
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="40" viewBox="0 0 28 40">
      <path d="M14 0C6.27 0 0 6.27 0 14c0 10.5 14 26 14 26s14-15.5 14-26C28 6.27 21.73 0 14 0z"
            fill="${fill}" stroke="#ffffff" stroke-width="2"/>
      <circle cx="14" cy="14" r="5.5" fill="#ffffff"/>
    </svg>
  `;

  return L.divIcon({
    html: svg,
    className: '',
    iconSize: [28, 40],
    iconAnchor: [14, 40],
    popupAnchor: [0, -36],
  });
}

const ICONS: Record<MarkerVariant, L.DivIcon> = {
  default: createPinIcon('default'),
  joined: createPinIcon('joined'),
  full: createPinIcon('full'),
  cancelled: createPinIcon('cancelled'),
};

function isValidCoords(coords?: [number, number]): coords is [number, number] {
  return (
    Array.isArray(coords) &&
    coords.length === 2 &&
    Number.isFinite(coords[0]) &&
    Number.isFinite(coords[1]) &&
    !(coords[0] === 0 && coords[1] === 0)
  );
}

function FitMapBounds({ points }: { points: [number, number][] }) {
  const map = useMap();

  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 14);
      return;
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, [map, points]);

  return null;
}

interface ActivitiesMapProps {
  activities: Activity[];
  currentUserId?: string;
  enrollingId: string | null;
  onEnroll: (id: string) => void;
  onUnenroll: (id: string) => void;
}

export function ActivitiesMap({
  activities,
  currentUserId,
  enrollingId,
  onEnroll,
  onUnenroll,
}: ActivitiesMapProps) {
  const mappable = activities.filter((a) => isValidCoords(a.location?.coordinates));

  // GeoJSON guarda [longitud, latitud] -> Leaflet necesita [latitud, longitud]
  const points: [number, number][] = mappable.map((a) => [
    a.location.coordinates[1],
    a.location.coordinates[0],
  ]);

  return (
    <div className="activities-map-wrapper">
      <MapContainer center={DEFAULT_CENTER} zoom={12} scrollWheelZoom={false}>
        <TileLayer
          attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <FitMapBounds points={points} />

        {mappable.map((a) => {
          const position: [number, number] = [
            a.location.coordinates[1],
            a.location.coordinates[0],
          ];
          const enrolledCount = a.participants?.length ?? 0;
          const maxCount = a.capacity?.maxParticipants ?? 0;
          const isJoined = Boolean(
            currentUserId &&
              a.participants?.some((p) =>
                typeof p === 'string' ? p === currentUserId : p.userId === currentUserId,
              ),
          );
          const canEnroll =
            Boolean(currentUserId) &&
            !isAdmin &&
            !isJoined &&
            a.status === 'OPEN' &&
            enrolledCount < maxCount;
          const isLeisure = a.category.toUpperCase() === 'LEISURE';

          const routePositions: [number, number][] =
            a.route?.path?.coordinates?.map(([lng, lat]) => [lat, lng]) ?? [];

          return (
            <div key={a._id}>
              <Marker position={position}>
                <Popup>
                  <div style={{ minWidth: '215px', display: 'grid', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                      <span className={`kp-badge ${isLeisure ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
                        {a.category} · {a.subcategory}
                      </span>
                      {a.location.isStoreLocation && (
                        <span className="kp-badge kp-badge--mint">Tienda</span>
                      )}
                    </div>
                    <strong style={{ fontSize: '0.98rem', fontFamily: 'var(--font-display)' }}>{a.title}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
                      {a.location.addressName}
                    </div>
                    <div style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>
                        Plazas: <strong>{enrolledCount} / {maxCount}</strong>
                      </span>
                      <strong>{a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}</strong>
                    </div>

                    {isJoined && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginTop: '0.25rem' }}>
                        <span className="kp-badge kp-badge--mint">Inscrito</span>

                        {a.status !== 'COMPLETED' && a.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            className="danger kp-btn-sm"
                            disabled={enrollingId === a._id}
                            onClick={() => onUnenroll(a._id)}
                          >
                            {enrollingId === a._id ? 'Saliendo…' : 'Desapuntarme'}
                          </button>
                        )}
                      </div>
                    )}

                    {canEnroll && (
                      <button
                        type="button"
                        className={`kp-btn-sm ${isLeisure ? 'leisure' : ''}`}
                        disabled={enrollingId === a._id}
                        onClick={() => onEnroll(a._id)}
                        style={{ marginTop: '0.25rem', width: '100%' }}
                      >
                        {enrollingId === a._id ? 'Inscribiendo…' : 'Inscribirme'}
                      </button>
                    )}
                  </div>
                </Popup>
              </Marker>

              {routePositions.length > 1 && (
                <Polyline
                  positions={routePositions}
                  pathOptions={{ color: isLeisure ? '#5b4dff' : '#ff5a36', weight: 4 }}
                />
              )}
            </div>
          );
        })}
      </MapContainer>
    <div style={{ display: 'grid', gap: '0.5rem' }}>
      <div className="activities-map-wrapper">
        <MapContainer center={DEFAULT_CENTER} zoom={12} scrollWheelZoom={false}>
          <TileLayer
            attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <FitMapBounds points={points} />

          {mappable.map((a) => {
            const position: [number, number] = [
              a.location.coordinates[1],
              a.location.coordinates[0],
            ];
            const enrolledCount = a.participants?.length ?? 0;
            const maxCount = a.capacity?.maxParticipants ?? 0;
            const isJoined = Boolean(
              currentUserId &&
                a.participants?.some((p) =>
                  typeof p === 'string' ? p === currentUserId : p.userId === currentUserId,
                ),
            );
            const isCancelled = a.status === 'CANCELLED';
            const isFull = enrolledCount >= maxCount || a.status === 'FULL';

            // Prioridad: cancelada (rojo) > inscrito (verde) > llena (gris) > disponible (azul)
            const variant: MarkerVariant = isCancelled
              ? 'cancelled'
              : isJoined
                ? 'joined'
                : isFull
                  ? 'full'
                  : 'default';

            const canEnroll =
              Boolean(currentUserId) &&
              !isCancelled &&
              !isJoined &&
              a.status === 'OPEN' &&
              !isFull;

            const routePositions: [number, number][] =
              a.route?.path?.coordinates?.map(([lng, lat]) => [lat, lng]) ?? [];

            return (
              <div key={a._id}>
                <Marker position={position} icon={ICONS[variant]}>
                  <Popup>
                    <div style={{ minWidth: '200px', display: 'grid', gap: '0.35rem' }}>
                      <div style={{ fontSize: '0.75rem', opacity: 0.75 }}>
                        {a.category} · {a.subcategory}
                        {a.location.isStoreLocation ? ' · Tienda oficial' : ''}
                      </div>
                      <strong style={{ fontSize: '0.95rem' }}>{a.title}</strong>
                      <div style={{ fontSize: '0.82rem' }}>
                        {a.location.addressName}
                      </div>
                      <div style={{ fontSize: '0.82rem' }}>
                        Plazas: <strong>{enrolledCount} / {maxCount}</strong> ·{' '}
                        <strong>{a.pricing?.price > 0 ? `${a.pricing.price} €` : 'Gratis'}</strong>
                      </div>

                      {isCancelled ? (
                        <span
                          style={{
                            display: 'inline-block',
                            marginTop: '0.2rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: '#fee2e2',
                            color: '#991b1b',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            width: 'fit-content',
                          }}
                        >
                          Actividad cancelada
                        </span>
                      ) : (
                        <>
                          {isJoined && (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginTop: '0.25rem' }}>
                              <span
                                style={{
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '4px',
                                  backgroundColor: '#dcfce7',
                                  color: '#166534',
                                  fontSize: '0.8rem',
                                  fontWeight: 600,
                                }}
                              >
                                Inscrito
                              </span>

                              {a.status !== 'COMPLETED' && (
                                <button
                                  type="button"
                                  className="danger"
                                  disabled={enrollingId === a._id}
                                  onClick={() => onUnenroll(a._id)}
                                  style={{ padding: '0.25rem 0.55rem', fontSize: '0.8rem' }}
                                >
                                  {enrollingId === a._id ? 'Saliendo…' : 'Desapuntarme'}
                                </button>
                              )}
                            </div>
                          )}

                          {!isJoined && isFull && (
                            <span
                              style={{
                                display: 'inline-block',
                                marginTop: '0.2rem',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '4px',
                                backgroundColor: '#f3f4f6',
                                color: '#4b5563',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                width: 'fit-content',
                              }}
                            >
                              Actividad llena
                            </span>
                          )}

                          {canEnroll && (
                            <button
                              type="button"
                              disabled={enrollingId === a._id}
                              onClick={() => onEnroll(a._id)}
                              style={{ marginTop: '0.25rem', padding: '0.3rem 0.6rem', fontSize: '0.82rem' }}
                            >
                              {enrollingId === a._id ? 'Inscribiendo…' : 'Inscribirme'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </Popup>
                </Marker>

                {routePositions.length > 1 && (
                  <Polyline
                    positions={routePositions}
                    pathOptions={{ color: MARKER_COLORS[variant], weight: 4 }}
                  />
                )}
              </div>
            );
          })}
        </MapContainer>
      </div>

      {/* Leyenda de colores del mapa */}
      <div
        style={{
          display: 'flex',
          gap: '1.25rem',
          flexWrap: 'wrap',
          fontSize: '0.82rem',
          color: 'var(--muted)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: MARKER_COLORS.default }} />
          Disponible
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: MARKER_COLORS.joined }} />
          Inscrito
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: MARKER_COLORS.full }} />
          Completa
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: MARKER_COLORS.cancelled }} />
          Cancelada
        </span>
      </div>
    </div>
  );
}
