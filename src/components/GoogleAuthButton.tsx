import { GoogleLogin } from '@react-oauth/google';
import { useTheme } from '../context/ThemeContext';

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

interface GoogleAuthButtonProps {
  mode?: 'signin' | 'signup';
  disabled?: boolean;
  onCredential: (credential: string) => void | Promise<void>;
  onError: (message: string) => void;
}

export function GoogleAuthButton({
  mode = 'signin',
  disabled = false,
  onCredential,
  onError,
}: GoogleAuthButtonProps) {
  const { theme } = useTheme();

  if (!GOOGLE_CLIENT_ID) {
    return (
      <div className="kp-google-wrap">
        <button type="button" className="secondary kp-google-placeholder" disabled>
          Continuar con Google (falta configurar VITE_GOOGLE_CLIENT_ID)
        </button>
      </div>
    );
  }

  return (
    <div className={`kp-google-wrap${disabled ? ' is-disabled' : ''}`}>
      <GoogleLogin
        onSuccess={(response) => {
          if (!response.credential) {
            onError('Google no devolvió una credencial válida.');
            return;
          }
          void onCredential(response.credential);
        }}
        onError={() => onError('No se pudo iniciar sesión con Google.')}
        theme={theme === 'dark' ? 'filled_black' : 'outline'}
        shape="pill"
        size="large"
        text={mode === 'signup' ? 'signup_with' : 'continue_with'}
        width="360"
      />
    </div>
  );
}
