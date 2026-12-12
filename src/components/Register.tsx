import { useEffect, useState } from 'react';
import type { ChangeEvent, SubmitEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/auth.service';
import { useForm } from '../hooks/useForm';
import { Field } from './Field';
import { GoogleAuthButton } from './GoogleAuthButton';
import { errorMessage } from '../utils/api-error';

const INITIAL = { name: '', email: '', password: '', confirmPassword: '' };
type Values = typeof INITIAL;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(v: Values) {
  const e: Partial<Record<keyof Values, string>> = {};
  if (v.name.trim().length < 2) e.name = 'El nombre debe tener al menos 2 caracteres';
  if (!v.email.trim()) e.email = 'El email es obligatorio';
  else if (!EMAIL_RE.test(v.email.trim())) e.email = 'El email no es válido';
  if (v.password.length < 6) e.password = 'La contraseña debe tener al menos 6 caracteres';
  if (!v.confirmPassword) e.confirmPassword = 'Repite la contraseña';
  else if (v.confirmPassword !== v.password) e.confirmPassword = 'Las contraseñas no coinciden';
  return e;
}

export function Register() {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isStoreMode = searchParams.get('type') === 'store';

  const { values, isValid, handleChange, handleBlur, touchAll, error } =
    useForm<Values>(INITIAL, validate);

  // La casilla no es texto, así que va fuera de useForm
  const [accepted, setAccepted] = useState(false);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [storeRequestNote, setStoreRequestNote] = useState('');

  useEffect(() => {
    if (!termsModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTermsModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [termsModalOpen]);

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const setRegisterMode = (store: boolean) => {
    setSubmitError(null);
    if (store) {
      setSearchParams({ type: 'store' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const onTermsChange = (e: ChangeEvent<HTMLInputElement>) => {
    setAccepted(e.target.checked);
    if (e.target.checked) setTermsError(null);
  };

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving) return;

    touchAll();
    if (!accepted) setTermsError('Debes aceptar los términos de servicio');
    if (!isValid || !accepted) return;

    setSaving(true);
    setSubmitError(null);
    try {
      // confirmPassword y la casilla solo se comprueban aquí, no se envían
      await authService.register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        requestStoreHost: isStoreMode,
        ...(isStoreMode && storeRequestNote.trim() ? { storeRequestNote: storeRequestNote.trim() } : {}),
      });
      // El registro no inicia sesión: se va al login con un aviso
      navigate('/login', { replace: true, state: { registered: true, storePending: isStoreMode } });
    } catch (err) {
      setSubmitError(errorMessage(err));
      setSaving(false);
    }
  };

  const onGoogleCredential = async (credential: string) => {
    if (saving) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await loginWithGoogle(credential);
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <section className="kp-auth-shell">
      <div className="kp-auth-header">
        <span className={`kp-badge ${isStoreMode ? 'kp-badge--sport' : 'kp-badge--leisure'}`}>
          {isStoreMode ? 'Solicitud de tienda' : 'Únete a Huddle'}
        </span>
        <h1>{isStoreMode ? 'Registrar tienda' : 'Crear cuenta'}</h1>
        <p>
          {isStoreMode
            ? 'Solicita una cuenta de tienda para organizar torneos y eventos locales.'
            : 'Descubre quedadas deportivas y eventos de ocio en tu ciudad.'}
        </p>

        <div className="kp-segmented" role="group" aria-label="Tipo de registro">
          <button
            type="button"
            className={!isStoreMode ? 'active seg-leisure' : ''}
            onClick={() => setRegisterMode(false)}
          >
            Jugador
          </button>
          <button
            type="button"
            className={isStoreMode ? 'active seg-sport' : ''}
            onClick={() => setRegisterMode(true)}
          >
            Registrarse como tienda
          </button>
        </div>
      </div>

      {isStoreMode && (
        <div className="kp-panel" style={{ padding: '0.9rem 1.1rem', display: 'grid', gap: '0.3rem' }}>
          <strong>Aprobación requerida por el administrador</strong>
          <small className="muted">
            Tu cuenta se creará inicialmente como usuario normal y un administrador revisará tu solicitud.
          </small>
        </div>
      )}

      <form onSubmit={onSubmit} noValidate>
        <Field label={isStoreMode ? 'Nombre de la tienda' : 'Nombre'} name="name" error={error('name')}>
          <input
            id="name"
            name="name"
            autoComplete="name"
            placeholder={isStoreMode ? 'Ej: GameZone Barcelona' : 'Tu nombre'}
            value={values.name}
            onChange={handleChange}
            onBlur={handleBlur}
          />
        </Field>

        <Field label="Email" name="email" error={error('email')}>
          <input id="email" name="email" type="email" autoComplete="email" placeholder="tu@email.com"
            value={values.email} onChange={handleChange} onBlur={handleBlur} />
        </Field>

        <Field label="Contraseña" name="password" error={error('password')}>
          <input id="password" name="password" type="password" autoComplete="new-password" placeholder="Mínimo 6 caracteres"
            value={values.password} onChange={handleChange} onBlur={handleBlur} />
        </Field>

        <Field label="Repite la contraseña" name="confirmPassword" error={error('confirmPassword')}>
          <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" placeholder="Repite tu contraseña"
            value={values.confirmPassword} onChange={handleChange} onBlur={handleBlur} />
        </Field>

        {isStoreMode && (
          <Field
            label="Información de la tienda o local (opcional)"
            name="storeRequestNote"
            help="Indica brevemente dirección, tipo de eventos o web para ayudar al administrador a validar tu solicitud."
          >
            <textarea
              id="storeRequestNote"
              name="storeRequestNote"
              maxLength={500}
              placeholder="Ej: Tienda de juegos de mesa y TCG en C/ Balmes 120, Barcelona."
              value={storeRequestNote}
              onChange={(e) => setStoreRequestNote(e.target.value)}
            />
          </Field>
        )}

        <div className="field">
          <div className="kp-check-label">
            <input id="terms" type="checkbox" checked={accepted} onChange={onTermsChange} />
            <label htmlFor="terms" style={{ margin: 0, fontWeight: 'inherit', color: 'inherit' }}>
              Acepto los{' '}
            </label>
            <button
              type="button"
              onClick={() => setTermsModalOpen(true)}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                color: 'var(--primary)',
                textDecoration: 'underline',
                font: 'inherit',
                cursor: 'pointer',
                boxShadow: 'none',
              }}
            >
              términos de servicio
            </button>
          </div>
          {termsError && <small role="alert">{termsError}</small>}
        </div>

        {submitError && <p role="alert">{submitError}</p>}

        <button type="submit" disabled={saving} style={{ width: '100%' }}>
          {saving ? 'Enviando…' : isStoreMode ? 'Solicitar cuenta de tienda' : 'Registrarme'}
        </button>

        {!isStoreMode && (
          <>
            <div className="kp-auth-divider" role="separator" aria-label="o regístrate con">
              <span>o continúa con</span>
            </div>

            <GoogleAuthButton
              mode="signup"
              disabled={saving}
              onCredential={onGoogleCredential}
              onError={(msg) => setSubmitError(msg)}
            />
          </>
        )}
      </form>

      <p className="kp-auth-footer">
        ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
      </p>

      {termsModalOpen && (
        <div className="modal-backdrop" onClick={() => setTermsModalOpen(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="terms-modal-title"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '540px', maxHeight: '80vh', overflowY: 'auto' }}
          >
            <h2 id="terms-modal-title">Términos de servicio de Huddle</h2>
            <div style={{ display: 'grid', gap: '0.65rem', fontSize: '0.9rem', lineHeight: 1.55 }}>
              <p style={{ margin: 0 }}>
                Al crear una cuenta en <strong>Huddle</strong> aceptas las siguientes condiciones de uso de la plataforma:
              </p>
              <p style={{ margin: 0 }}>
                <strong>1. Uso responsable:</strong> Las actividades y mensajes deben respetar a la comunidad. No se permite spam, enlaces externos sospechosos ni contenido ofensivo o fraudulento.
              </p>
              <p style={{ margin: 0 }}>
                <strong>2. Moderación y reportes:</strong> Los usuarios pueden denunciar actividades o conductas inadecuadas. Las actividades que acumulen múltiples denuncias pueden ocultarse automáticamente para su revisión.
              </p>
              <p style={{ margin: 0 }}>
                <strong>3. Cuentas de tienda:</strong> Las solicitudes para operar como tienda quedan sujetas a verificación y aprobación por parte de un administrador.
              </p>
              <p style={{ margin: 0 }}>
                <strong>4. Datos y ubicación:</strong> La zona habitual y preferencias que configures se usan únicamente para personalizar recomendaciones y avisos dentro de la aplicación.
              </p>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setTermsModalOpen(false)}
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccepted(true);
                  setTermsError(null);
                  setTermsModalOpen(false);
                }}
              >
                Aceptar y cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
