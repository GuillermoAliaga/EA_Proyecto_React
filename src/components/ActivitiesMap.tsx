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
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import type { Activity } from '../models';

// Corregir iconos por defecto de Leaflet al empaquetar con Vite
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const DEFAULT_CENTER: [number, number] = [41.3874, 2.1686]; // Barcelona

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
    isAdmin: boolean;
    enrollingId: string | null;
    onEnroll: (id: string) => void;
    onUnenroll: (id: string) => void;
}

export function ActivitiesMap({
    activities,
    currentUserId,
    isAdmin,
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
    </div>
  );
}
