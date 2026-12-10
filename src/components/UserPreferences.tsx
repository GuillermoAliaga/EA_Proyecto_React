import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CATEGORIES } from '../models';
import type { UserPreferences as UserPreferencesPayload } from '../models';
import { categoryService, type CategoryItem } from '../services/category.service';
import { userService } from '../services/user.service';
import { useToast } from '../context/ToastContext';
import { Field } from './Field';
import { errorMessage, isAbort } from '../utils/api-error';

interface PhotonFeature {
  geometry: { coordinates: [number, number] }; // [lon, lat]
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    postcode?: string;
    country?: string;
  };
}

interface NominatimItem {
  display_name: string;
  lon: string;
  lat: string;
}

interface AddressSuggestion {
  label: string;
  lon: number;
  lat: number;
}

const DEFAULT_CENTER: [number, number] = [41.3874, 2.1686]; // Barcelona [lat, lng]
const DEFAULT_RADIUS_KM = 10;
const RADIUS_PRESETS = [5, 10, 25, 50] as const;

const DEFAULT_FALLBACK_CATEGORIES: CategoryItem[] = CATEGORIES.map((slug) => ({
  name: slug,
  slug,
  subcategories: [],
}));

const ZONE_PIN_ICON = L.divIcon({
  html: `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="40" viewBox="0 0 28 40">
      <path d="M14 0C6.27 0 0 6.27 0 14c0 10.5 14 26 14 26s14-15.5 14-26C28 6.27 21.73 0 14 0z"
            fill="#5b4dff" stroke="#ffffff" stroke-width="2"/>
      <circle cx="14" cy="14" r="5.5" fill="#ffffff"/>
    </svg>
  `,
  className: '',
  iconSize: [28, 40],
  iconAnchor: [14, 40],
});

function isFiniteNum(value: string): boolean {
  return value.trim() !== '' && Number.isFinite(Number(value));
}

function formatPhotonLabel(f: PhotonFeature): string {
  const p = f.properties;
  const streetPart = [p.street, p.housenumber].filter(Boolean).join(' ');
  return [p.name, streetPart, p.postcode, p.city, p.country]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(', ');
}

function ZoneMapController({
  coords,
  onPickLocation,
}: {
  coords: [number, number] | null; // [lat, lng]
  onPickLocation: (lat: number, lng: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (coords) {
      map.setView(coords, Math.max(map.getZoom(), 12));
    }
  }, [map, coords]);

  useMapEvents({
    click(e) {
      onPickLocation(e.latlng.lat, e.latlng.lng);
    },
  });

  return null;
}

export function UserPreferences() {
  const { showToast } = useToast();

  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(DEFAULT_FALLBACK_CATEGORIES);
  const [favoriteCategories, setFavoriteCategories] = useState<string[]>([]);
  const [addressName, setAddressName] = useState('');
  const [longitude, setLongitude] = useState('');
  const [latitude, setLatitude] = useState('');
  const [radiusKm, setRadiusKm] = useState(String(DEFAULT_RADIUS_KM));

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  const lastSelectedAddressRef = useRef<string>('');

  // Cargar categorías disponibles y preferencias actuales del usuario
  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      categoryService.getAll(controller.signal).catch((err) => {
        if (isAbort(err)) throw err;
        return [] as CategoryItem[];
      }),
      userService.getMyPreferences(controller.signal),
    ])
      .then(([cats, res]) => {
        if (cats.length > 0) {
          setCategoriesList(cats);
        }

        const prefs = res.preferences;
        const savedCategories = Array.from(
          new Set((prefs.favoriteCategories ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean)),
        );
        setFavoriteCategories(savedCategories);
        setRadiusKm(String(prefs.radiusKm ?? DEFAULT_RADIUS_KM));

        const loc = prefs.location;
        if (loc && Array.isArray(loc.coordinates) && loc.coordinates.length === 2) {
          const addr = loc.addressName ?? '';
          lastSelectedAddressRef.current = addr;
          setAddressName(addr);
          setLongitude(String(loc.coordinates[0]));
          setLatitude(String(loc.coordinates[1]));
        } else {
          lastSelectedAddressRef.current = '';
          setAddressName('');
          setLongitude('');
          setLatitude('');
        }
      })
      .catch((err) => {
        if (!isAbort(err)) {
          setLoadError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  // Autocompletado de direcciones con Photon API y respaldo en Nominatim
  useEffect(() => {
    const query = addressName.trim();

    if (query === lastSelectedAddressRef.current || query.length < 3) {
      setSuggestions([]);
      setAddressSearchError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchingAddress(true);
      setAddressSearchError(null);

      try {
        const timeoutController = new AbortController();
        const timeoutId = setTimeout(() => timeoutController.abort(), 3000);
        controller.signal.addEventListener('abort', () => timeoutController.abort(), { once: true });

        const res = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`,
          { signal: timeoutController.signal },
        );
        clearTimeout(timeoutId);

        if (!res.ok) throw new Error('Photon no disponible');
        const data = await res.json();
        const mapped: AddressSuggestion[] = (data.features ?? []).map((f: PhotonFeature) => ({
          label: formatPhotonLabel(f),
          lon: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        }));
        setSuggestions(mapped);
      } catch {
        if (controller.signal.aborted) return;

        try {
          const nomRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`,
            {
              signal: controller.signal,
              headers: { 'Accept-Language': 'es' },
            },
          );
          if (!nomRes.ok) throw new Error('Nominatim no disponible');
          const nomData: NominatimItem[] = await nomRes.json();
          const mapped: AddressSuggestion[] = (nomData ?? []).map((item) => ({
            label: item.display_name,
            lon: Number(item.lon),
            lat: Number(item.lat),
          }));
          setSuggestions(mapped);
        } catch {
          if (!controller.signal.aborted) {
            setSuggestions([]);
            setAddressSearchError(
              'El buscador de direcciones no responde en este momento. Puedes hacer clic directamente en el mapa.',
            );
          }
        }
      } finally {
        if (!controller.signal.aborted) setSearchingAddress(false);
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [addressName]);

  const selectableCategories = useMemo(() => {
    const bySlug = new Map<string, CategoryItem>();
    for (const item of categoriesList) {
      const slug = item.slug.trim().toUpperCase();
      if (slug) bySlug.set(slug, { ...item, slug });
    }
    for (const saved of favoriteCategories) {
      if (!bySlug.has(saved)) {
        bySlug.set(saved, { name: saved, slug: saved, subcategories: [] });
      }
    }
    return Array.from(bySlug.values());
  }, [categoriesList, favoriteCategories]);

  const toggleCategory = (slug: string) => {
    const normalized = slug.trim().toUpperCase();
    setStatusMessage(null);
    setFavoriteCategories((prev) =>
      prev.includes(normalized) ? prev.filter((item) => item !== normalized) : [...prev, normalized],
    );
  };

  const handleSelectSuggestion = (item: AddressSuggestion) => {
    lastSelectedAddressRef.current = item.label;
    setAddressName(item.label);
    setLongitude(String(item.lon));
    setLatitude(String(item.lat));
    setSuggestions([]);
    setAddressSearchError(null);
    setStatusMessage(null);
  };

  const handleMapClick = async (lat: number, lng: number) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    const fallbackLabel = `Zona seleccionada (${roundedLat.toFixed(4)}, ${roundedLng.toFixed(4)})`;

    setLatitude(String(roundedLat));
    setLongitude(String(roundedLng));
    setSuggestions([]);
    setAddressSearchError(null);
    setStatusMessage(null);

    lastSelectedAddressRef.current = fallbackLabel;
    setAddressName(fallbackLabel);

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${roundedLat}&lon=${roundedLng}`,
        { headers: { 'Accept-Language': 'es' } },
      );
      if (!res.ok) return;
      const data = (await res.json()) as { display_name?: string };
      if (data.display_name) {
        lastSelectedAddressRef.current = data.display_name;
        setAddressName(data.display_name);
      }
    } catch {
      // Si falla la geocodificación inversa, conservamos la etiqueta con coordenadas
    }
  };

  const handleClearLocation = () => {
    lastSelectedAddressRef.current = '';
    setAddressName('');
    setLongitude('');
    setLatitude('');
    setSuggestions([]);
    setAddressSearchError(null);
    setStatusMessage(null);
  };

  const parsedLon = Number(longitude);
  const parsedLat = Number(latitude);
  const hasValidCoords =
    isFiniteNum(longitude) &&
    isFiniteNum(latitude) &&
    parsedLon >= -180 &&
    parsedLon <= 180 &&
    parsedLat >= -90 &&
    parsedLat <= 90;

  const parsedRadius = Number(radiusKm);
  const radiusError =
    !isFiniteNum(radiusKm) || parsedRadius < 1
      ? 'El radio máximo debe ser mayor o igual a 1 km.'
      : undefined;

  const hasAnyLocationField =
    Boolean(addressName.trim()) || Boolean(longitude.trim()) || Boolean(latitude.trim());

  const locationError =
    hasAnyLocationField && (!addressName.trim() || !hasValidCoords)
      ? 'Haz clic sobre una de las sugerencias del desplegable o selecciona un punto en el mapa para fijar la ubicación.'
      : undefined;

  const mapCoords: [number, number] | null = hasValidCoords ? [parsedLat, parsedLon] : null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setStatusMessage(null);

    if (radiusError || locationError) {
      setSubmitError(radiusError ?? locationError ?? 'Revisa los datos del formulario.');
      return;
    }

    const payload: UserPreferencesPayload = {
      favoriteCategories: favoriteCategories.map((c) => c.trim().toUpperCase()).filter(Boolean),
      radiusKm: parsedRadius,
      location:
        hasAnyLocationField && hasValidCoords
          ? {
              type: 'Point',
              coordinates: [parsedLon, parsedLat],
              addressName: addressName.trim(),
            }
          : null,
    };

    setSaving(true);
    try {
      const res = await userService.updateMyPreferences(payload);
      const saved = res.preferences;
      setFavoriteCategories(saved.favoriteCategories ?? []);
      setRadiusKm(String(saved.radiusKm ?? DEFAULT_RADIUS_KM));
      if (saved.location && Array.isArray(saved.location.coordinates)) {
        lastSelectedAddressRef.current = saved.location.addressName ?? '';
        setAddressName(saved.location.addressName ?? '');
        setLongitude(String(saved.location.coordinates[0]));
        setLatitude(String(saved.location.coordinates[1]));
      } else {
        lastSelectedAddressRef.current = '';
        setAddressName('');
        setLongitude('');
        setLatitude('');
      }
      setStatusMessage('Preferencias guardadas correctamente.');
      showToast('Preferencias guardadas correctamente');
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">Cargando preferencias…</p>;

  return (
    <section className="kp-form-shell">
      <div className="kp-page-header">
        <div>
          <span className="kp-badge kp-badge--leisure">Mi perfil</span>
          <h1 style={{ marginTop: '0.45rem' }}>Preferencias de actividades y zona</h1>
          <p className="muted" style={{ margin: '0.35rem 0 0' }}>
            Elige tus categorías favoritas, tu zona habitual y el radio máximo de búsqueda para recibir recomendaciones y futuros avisos.
          </p>
        </div>
      </div>

      {loadError && (
        <p role="alert">{loadError}</p>
      )}

      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <label>Categorías de actividad preferidas</label>
            <span className="kp-badge kp-badge--mint">
              {favoriteCategories.length} {favoriteCategories.length === 1 ? 'seleccionada' : 'seleccionadas'}
            </span>
          </div>
          <small>
            Pulsa sobre las categorías que te interesan para activarlas o desactivarlas. Si no seleccionas ninguna, no recibirás avisos.
          </small>
          <div className="kp-chip-grid" role="group" aria-label="Categorías preferidas">
            {selectableCategories.map((cat) => {
              const selected = favoriteCategories.includes(cat.slug);
              return (
                <button
                  key={cat.slug}
                  type="button"
                  aria-pressed={selected}
                  className={`kp-chip ${selected ? 'kp-chip--selected' : ''}`}
                  onClick={() => toggleCategory(cat.slug)}
                >
                  <span>{selected ? '✓ ' : ''}{cat.name}</span>
                  <small className="kp-chip-slug">{cat.slug}</small>
                </button>
              );
            })}
          </div>
        </div>

        <Field
          label="Zona habitual (dirección o punto en el mapa)"
          name="addressName"
          help="Escribe una calle, barrio o ciudad y elige una sugerencia, o haz clic directamente en el mapa."
          error={locationError}
        >
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <input
              id="addressName"
              name="addressName"
              type="text"
              autoComplete="off"
              placeholder="Ej: Plaça Catalunya, Barcelona"
              value={addressName}
              onChange={(e) => {
                const nextValue = e.target.value;
                setAddressName(nextValue);
                setStatusMessage(null);
                if (nextValue !== lastSelectedAddressRef.current) {
                  setLongitude('');
                  setLatitude('');
                }
              }}
              style={{ flex: 1 }}
            />
            {hasAnyLocationField && (
              <button
                type="button"
                className="secondary kp-btn-sm"
                onClick={handleClearLocation}
              >
                Limpiar
              </button>
            )}
          </div>

          {searchingAddress && <small className="hint">Buscando direcciones…</small>}
          {addressSearchError && !searchingAddress && (
            <small className="hint" style={{ color: 'var(--warning)' }}>
              {addressSearchError}
            </small>
          )}
          {hasValidCoords && !searchingAddress && (
            <small style={{ color: 'var(--tertiary)', fontWeight: 600 }}>
              ✓ Ubicación habitual fijada (lng {parsedLon.toFixed(4)}, lat {parsedLat.toFixed(4)})
            </small>
          )}

          {suggestions.length > 0 && (
            <ul className="kp-suggestions">
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    className="kp-suggestion-btn"
                    onClick={() => handleSelectSuggestion(s)}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Field>

        <Field
          label="Radio máximo (km)"
          name="radiusKm"
          help="Distancia máxima alrededor de tu zona habitual (mínimo 1 km)."
          error={radiusError}
        >
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            <input
              id="radiusKm"
              name="radiusKm"
              type="number"
              min={1}
              step={1}
              value={radiusKm}
              onChange={(e) => {
                setRadiusKm(e.target.value);
                setStatusMessage(null);
              }}
            />
            <div className="kp-segmented" role="group" aria-label="Radios frecuentes">
              {RADIUS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={Number(radiusKm) === preset ? 'active seg-leisure' : ''}
                  onClick={() => {
                    setRadiusKm(String(preset));
                    setStatusMessage(null);
                  }}
                >
                  {preset} km
                </button>
              ))}
            </div>
          </div>
        </Field>

        <div className="field">
          <label>Vista previa de zona y radio en el mapa</label>
          <small>Haz clic en cualquier punto del mapa para ajustar tu ubicación habitual.</small>
          <div className="activities-map-wrapper activities-map-wrapper--compact">
            <MapContainer
              center={mapCoords ?? DEFAULT_CENTER}
              zoom={mapCoords ? 12 : 11}
              scrollWheelZoom={false}
            >
              <TileLayer
                attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <ZoneMapController coords={mapCoords} onPickLocation={handleMapClick} />
              {mapCoords && (
                <>
                  <Marker position={mapCoords} icon={ZONE_PIN_ICON} />
                  {!radiusError && (
                    <Circle
                      center={mapCoords}
                      radius={parsedRadius * 1000}
                      pathOptions={{
                        color: '#5b4dff',
                        fillColor: '#5b4dff',
                        fillOpacity: 0.14,
                        weight: 2,
                      }}
                    />
                  )}
                </>
              )}
            </MapContainer>
          </div>
        </div>

        {statusMessage && (
          <p role="status" className="kp-status-banner">
            {statusMessage}
          </p>
        )}

        {submitError && <p role="alert">{submitError}</p>}

        <div className="form-actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar preferencias'}
          </button>
          <Link to="/" className="button secondary">
            Volver al inicio
          </Link>
        </div>
      </form>
    </section>
  );
}
