import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CATEGORIES, SUBCATEGORIES, MODALITIES, ACTIVITY_STATUSES } from '../models';
import type { ActivityInput, Modality, ActivityStatus } from '../models';
import { activityService } from '../services/activity.service';
import { categoryService, type CategoryItem } from '../services/category.service';
import { useAuth } from '../context/AuthContext';
import { useForm } from '../hooks/useForm';
import { Field } from '../components/Field';
import { errorMessage, isAbort } from '../utils/api-error';
import { toIso, toLocalInput } from '../utils/dates';
import { trackEvent } from '../services/matomo.service';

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

const DEFAULT_FALLBACK_CATEGORIES: CategoryItem[] = [
  {
    name: 'SPORT',
    slug: 'SPORT',
    subcategories: [
      { name: 'BASKETBALL', slug: 'BASKETBALL' },
      { name: 'RUNNING', slug: 'RUNNING' },
    ],
  },
  {
    name: 'LEISURE',
    slug: 'LEISURE',
    subcategories: [
      { name: 'ARCADE', slug: 'ARCADE' },
      { name: 'TCG_BOARDGAMES', slug: 'TCG_BOARDGAMES' },
    ],
  },
];

const INITIAL = {
  title: '',
  description: '',
  category: CATEGORIES[0],
  subcategory: SUBCATEGORIES[0],
  modality: MODALITIES[0],
  status: ACTIVITY_STATUSES[0],
  addressName: '',
  latitude: '',
  longitude: '',
  isStoreLocation: 'false',
  startTime: '',
  endTime: '',
  minParticipants: '2',
  maxParticipants: '',
  price: '0',
  prizeInfo: '',
};
type Values = Record<keyof typeof INITIAL, string>;

const isNum = (s: string) => s.trim() !== '' && !Number.isNaN(Number(s));

function createValidator(isRegularUser: boolean, isEdit: boolean) {
  return (v: Values) => {
    const e: Partial<Record<keyof Values, string>> = {};

    if (!v.title.trim()) {
      e.title = 'Escribe un título claro para que otros jugadores identifiquen la actividad.';
    } else if (v.title.trim().length < 5) {
      e.title = 'El título es demasiado corto (mínimo 5 caracteres, ej. "Pachanga 3v3 Baloncesto").';
    }

    if (!v.description.trim()) {
      e.description = 'Añade una breve descripción con el nivel, material necesario o punto de encuentro.';
    } else if (v.description.trim().length < 15) {
      e.description = 'Describe un poco mejor la actividad (mínimo 15 caracteres).';
    }

    if (!v.category.trim()) e.category = 'Selecciona una categoría principal.';
    if (!v.subcategory.trim()) e.subcategory = 'Selecciona una subcategoría válida.';

    if (!v.addressName.trim()) {
      e.addressName = 'Introduce una calle, parque o dirección y elige una opción de la lista.';
    } else if (
      !isNum(v.latitude) ||
      Math.abs(Number(v.latitude)) > 90 ||
      !isNum(v.longitude) ||
      Math.abs(Number(v.longitude)) > 180
    ) {
      e.addressName = 'Haz clic sobre una de las sugerencias del desplegable para fijar la ubicación en el mapa.';
    }

    if (!v.startTime) {
      e.startTime = 'Indica la fecha y hora de inicio.';
    } else if (!isEdit) {
      const startMs = new Date(v.startTime).getTime();
      const minStartMs = Date.now() + 60 * 60 * 1000;
      if (startMs < minStartMs) {
        e.startTime = 'Programa el inicio con al menos 1 hora de antelación respecto a la hora actual.';
      }
    }

    if (!v.endTime) {
      e.endTime = 'Indica la hora aproximada de finalización.';
    } else if (v.startTime && new Date(v.endTime) <= new Date(v.startTime)) {
      e.endTime = 'La hora de fin debe ser posterior a la hora de inicio.';
    }

    if (!isNum(v.minParticipants) || Number(v.minParticipants) < 2) {
      e.minParticipants = 'El mínimo de participantes debe ser al menos 2 personas.';
    }

    if (!isNum(v.maxParticipants)) {
      e.maxParticipants = 'Indica el número máximo de plazas disponibles.';
    } else if (Number(v.maxParticipants) < Number(v.minParticipants)) {
      e.maxParticipants = `El aforo máximo no puede ser inferior al mínimo (${v.minParticipants || 2}).`;
    } else if (isRegularUser && Number(v.maxParticipants) > 30) {
      e.maxParticipants = 'Para quedadas casuales de usuario el máximo permitido es de 30 plazas.';
    }

    if (!isRegularUser && (!isNum(v.price) || Number(v.price) < 0)) {
      e.price = 'El precio debe ser 0 (gratuita) o un importe positivo.';
    }

    return e;
  };
}

function formatPhotonLabel(f: PhotonFeature): string {
  const p = f.properties;
  const streetPart = [p.street, p.housenumber].filter(Boolean).join(' ');
  return [p.name, streetPart, p.postcode, p.city, p.country]
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(', ');
}

export function ActivityForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const isStoreHost = user?.role === 'STORE_HOST';
  const isRegularUser = !isStoreHost; // ADMIN actúa como un USER desde la web

  const { values, isValid, handleChange, handleBlur, touchAll, fill, error } =
    useForm<Values>(INITIAL, createValidator(isRegularUser, isEdit));

  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(DEFAULT_FALLBACK_CATEGORIES);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  const lastSelectedAddressRef = useRef<string>('');

  // Cargar catálogo dinámico de categorías desde el backend
  useEffect(() => {
    const controller = new AbortController();
    categoryService
      .getAll(controller.signal)
      .then((items) => {
        if (items.length === 0) return;
        setCategoriesList(items);

        // En creación nueva, inicializamos con la primera categoría y subcategoría reales
        if (!id) {
          const firstCat = items[0];
          fill({
            ...values,
            category: firstCat.slug,
            subcategory: firstCat.subcategories[0]?.slug ?? '',
            modality: isRegularUser ? 'CASUAL' : values.modality,
            isStoreLocation: isStoreHost ? 'true' : 'false',
            price: isRegularUser ? '0' : values.price,
          });
        }
      })
      .catch((e) => {
        if (!isAbort(e)) console.error('Error cargando categorías:', e);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isRegularUser, isStoreHost]);

  // Cargar datos si es edición
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    activityService
      .getOne(id, controller.signal)
      .then((raw) => {
        const a = (raw as unknown as { activity?: typeof raw })?.activity ?? raw;
        const addr = a.location?.addressName ?? '';
        lastSelectedAddressRef.current = addr;
        fill({
          title: a.title ?? '',
          description: a.description ?? '',
          category: a.category ?? CATEGORIES[0],
          subcategory: a.subcategory ?? SUBCATEGORIES[0],
          modality: a.modality ?? MODALITIES[0],
          status: a.status ?? ACTIVITY_STATUSES[0],
          addressName: addr,
          longitude: a.location?.coordinates ? String(a.location.coordinates[0]) : '',
          latitude: a.location?.coordinates ? String(a.location.coordinates[1]) : '',
          isStoreLocation: String(Boolean(a.location?.isStoreLocation)),
          startTime: a.schedule?.startTime ? toLocalInput(a.schedule.startTime) : '',
          endTime: a.schedule?.endTime ? toLocalInput(a.schedule.endTime) : '',
          minParticipants: String(a.capacity?.minParticipants ?? 2),
          maxParticipants: String(a.capacity?.maxParticipants ?? ''),
          price: String(a.pricing?.price ?? 0),
          prizeInfo: a.pricing?.prizeInfo ?? '',
        });
      })
      .catch((e) => {
        if (!isAbort(e)) {
          console.error('Error cargando actividad para editar:', e);
          setSubmitError(errorMessage(e));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Búsqueda con debounce en Photon API (timeout 3s) y respaldo automático en Nominatim
  useEffect(() => {
    const query = values.addressName.trim();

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

        // Respaldo automático con Nominatim (OpenStreetMap)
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
              'El buscador de direcciones no responde en este momento. Inténtalo de nuevo en unos segundos.',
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
  }, [values.addressName]);

  const handleSelectSuggestion = (item: AddressSuggestion) => {
    lastSelectedAddressRef.current = item.label;
    setSuggestions([]);
    setAddressSearchError(null);
    fill({
      ...values,
      addressName: item.label,
      longitude: String(item.lon),
      latitude: String(item.lat),
    });
  };

  const currentCategoryObj = categoriesList.find(
    (c) => c.slug.toUpperCase() === values.category.toUpperCase(),
  );
  const availableSubcategories = currentCategoryObj?.subcategories ?? [];

  const subcategoryMismatch =
    availableSubcategories.length > 0 &&
    !availableSubcategories.some((s) => s.slug.toUpperCase() === values.subcategory.toUpperCase());

  const handleCategoryChange = (newCategorySlug: string) => {
    const catObj = categoriesList.find(
      (c) => c.slug.toUpperCase() === newCategorySlug.toUpperCase(),
    );
    const allowedSubs = catObj?.subcategories ?? [];
    const nextSubcategory = allowedSubs.some((s) => s.slug.toUpperCase() === values.subcategory.toUpperCase())
      ? values.subcategory
      : (allowedSubs[0]?.slug ?? '');

    fill({
      ...values,
      category: newCategorySlug,
      subcategory: nextSubcategory,
    });
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    touchAll();
    if (!isValid || subcategoryMismatch) {
      setSubmitError(
        subcategoryMismatch
          ? 'La subcategoría seleccionada no pertenece a esa categoría. Elige una de la lista desplegable.'
          : 'Hay campos incompletos o con errores. Revisa los avisos marcados en rojo antes de guardar.',
      );
      return;
    }

    setSaving(true);
    setSubmitError(null);
    try {
      const payload: ActivityInput = {
        title: values.title.trim(),
        description: values.description.trim(),
        category: values.category.trim().toUpperCase(),
        subcategory: values.subcategory.trim().toUpperCase(),
        modality: isRegularUser ? 'CASUAL' : (values.modality as Modality),
        status: values.status as ActivityStatus,
        location: {
          type: 'Point',
          coordinates: [Number(values.longitude), Number(values.latitude)],
          addressName: values.addressName.trim(),
          isStoreLocation: isStoreHost,
        },
        schedule: {
          startTime: toIso(values.startTime),
          endTime: toIso(values.endTime),
        },
        capacity: {
          minParticipants: Number(values.minParticipants),
          maxParticipants: Number(values.maxParticipants),
        },
        pricing: isRegularUser
          ? { price: 0 }
          : {
              price: Number(values.price),
              ...(values.prizeInfo.trim() ? { prizeInfo: values.prizeInfo.trim() } : {}),
            },
      };

      if (id) {await activityService.update(id, payload);
        trackEvent('Activities', 'Update', payload.category);
      }
      else {
        await activityService.create(payload);
        trackEvent('Activities', 'Create', payload.category);
      }
      navigate('/activities');
    } catch (err) {
      setSubmitError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">Cargando…</p>;

  const hasValidCoords = isNum(values.latitude) && isNum(values.longitude);

  const input = (name: keyof Values, type = 'text', placeholder?: string) => (
    <input
      id={name}
      name={name}
      type={type}
      placeholder={placeholder}
      value={values[name]}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
  const select = (name: keyof Values, options: readonly string[]) => (
    <select id={name} name={name} value={values[name]} onChange={handleChange}>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <section className="kp-form-shell">
      <div className="kp-page-header">
        <div>
          <span className={`kp-badge ${values.category.toUpperCase() === 'LEISURE' ? 'kp-badge--leisure' : 'kp-badge--sport'}`}>
            {values.category || 'Actividad'}
          </span>
          <h1 style={{ marginTop: '0.45rem' }}>
            {isEdit
              ? 'Editar actividad'
              : isStoreHost
                ? 'Nueva actividad'
                : 'Proponer nueva quedada'}
          </h1>
        </div>
      </div>

      {isRegularUser && !isEdit && (
        <div
          className="kp-panel"
          style={{ marginBottom: '1.25rem', display: 'grid', gap: '0.35rem' }}
        >
          <strong>Normas para quedadas de comunidad</strong>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            Las actividades propuestas por jugadores son siempre gratuitas (0 €), de modalidad casual y se publican con al menos 1 hora de antelación (máximo 2 quedadas abiertas simultáneamente).
          </p>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate>
        <Field
          label="Título"
          name="title"
          help="Mínimo 5 caracteres. Ej: Pachanga 3v3 Baloncesto o Salida Running 5K"
          error={error('title')}
        >
          {input('title', 'text', 'Ej: Pachanga 3v3 en el parque')}
        </Field>

        <Field
          label="Descripción"
          name="description"
          help="Indica el nivel, ritmo o punto exacto de encuentro (mínimo 15 caracteres, sin enlaces externos)."
          error={error('description')}
        >
          <textarea
            id="description"
            name="description"
            placeholder="Ej: Partidos amistosos de nivel medio. Traed camiseta clara y oscura."
            value={values.description}
            onChange={handleChange}
            onBlur={handleBlur}
          />
        </Field>

        <div className="kp-form-grid-2">
          <Field label="Categoría" name="category" error={error('category')}>
            <select
              id="category"
              name="category"
              value={values.category}
              onChange={(e) => handleCategoryChange(e.target.value)}
            >
              {categoriesList.map((c) => (
                <option key={c.slug} value={c.slug}>{c.name}</option>
              ))}
            </select>
          </Field>

          <Field
            label="Subcategoría"
            name="subcategory"
            error={
              error('subcategory') ??
              (subcategoryMismatch ? 'Subcategoría no válida para esta categoría. Revísala.' : undefined)
            }
          >
            <select id="subcategory" name="subcategory" value={values.subcategory} onChange={handleChange}>
              {availableSubcategories.length === 0 && (
                <option value="">Sin subcategorías disponibles</option>
              )}
              {availableSubcategories.map((sub) => (
                <option key={sub.slug} value={sub.slug}>{sub.name}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Modalidad y Estado: en creación por USER se fijan automáticamente a CASUAL / OPEN */}
        {(!isRegularUser || isEdit) && (
          <div className="kp-form-grid-2">
            {!isRegularUser && (
              <Field label="Modalidad" name="modality">{select('modality', MODALITIES)}</Field>
            )}
            <Field label="Estado" name="status">{select('status', ACTIVITY_STATUSES)}</Field>
          </div>
        )}

        <Field
          label="Dirección (escribe y selecciona una sugerencia)"
          name="addressName"
          help="Empieza a escribir la calle o parque y pulsa una de las opciones que aparecen debajo."
          error={error('addressName')}
        >
          <input
            id="addressName"
            name="addressName"
            type="text"
            autoComplete="off"
            placeholder="Ej: Parc de Baix-a-Mar, Vilanova i la Geltrú"
            value={values.addressName}
            onChange={(e) => {
              if (e.target.value !== lastSelectedAddressRef.current && hasValidCoords) {
                fill({ ...values, addressName: e.target.value, latitude: '', longitude: '' });
              } else {
                handleChange(e);
              }
            }}
            onBlur={handleBlur}
          />
          {searchingAddress && <small className="hint">Buscando direcciones…</small>}
          {addressSearchError && !searchingAddress && (
            <small className="hint" style={{ color: 'var(--warning, #f59e0b)' }}>
              {addressSearchError}
            </small>
          )}
          {hasValidCoords && !searchingAddress && (
            <small style={{ color: 'var(--tertiary)', fontWeight: 600 }}>
              ✓ Ubicación verificada ({Number(values.latitude).toFixed(4)}, {Number(values.longitude).toFixed(4)})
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

        <div className="kp-form-grid-2">
          <Field
            label="Inicio"
            name="startTime"
            help="Mínimo 1 hora desde ahora"
            error={error('startTime')}
          >
            {input('startTime', 'datetime-local')}
          </Field>
          <Field
            label="Fin"
            name="endTime"
            help="Debe ser posterior al inicio"
            error={error('endTime')}
          >
            {input('endTime', 'datetime-local')}
          </Field>
        </div>

        <div className="kp-form-grid-2">
          <Field
            label="Aforo mínimo"
            name="minParticipants"
            help="Mínimo 2 personas"
            error={error('minParticipants')}
          >
            {input('minParticipants', 'number')}
          </Field>
          <Field
            label="Aforo máximo"
            name="maxParticipants"
            help={isRegularUser ? 'Entre el mínimo y 30 plazas' : 'Total de plazas disponibles'}
            error={error('maxParticipants')}
          >
            {input('maxParticipants', 'number', 'Ej: 10')}
          </Field>
        </div>

        {!isRegularUser && (
          <div className="kp-form-grid-2">
            <Field label="Precio (€)" name="price" error={error('price')}>{input('price', 'number')}</Field>
            <Field label="Premio" name="prizeInfo" help="Opcional">{input('prizeInfo')}</Field>
          </div>
        )}

        {submitError && (
          <div className="alert" role="alert" style={{ marginTop: '0.75rem' }}>
            {submitError}
          </div>
        )}

        <div className="form-actions">
          <button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
          <Link to="/activities" className="button secondary">Cancelar</Link>
        </div>
      </form>
    </section>
  );
}