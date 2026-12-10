import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from './ThemeToggle';
import { NotificationBell } from './NotificationBell';
import './Navbar.css';

function BrandOrbitMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="nav-brand-icon"
    >
      <circle cx="13" cy="15" r="8.5" stroke="#FF5A36" strokeWidth="2.6" />
      <circle cx="19.5" cy="17" r="8.5" stroke="#5B4DFF" strokeWidth="2.6" />
      <circle cx="16.2" cy="10.2" r="2.2" fill="#3DDFA4" />
    </svg>
  );
}

export function Navbar() {
  const { user, canPublishActivities, logout } = useAuth();
  const navigate = useNavigate();

  const isStoreHost = user?.role === 'STORE_HOST';

  const onLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const initials = user?.name
    ? user.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to={user ? '/' : '/login'} className="nav-brand">
          <BrandOrbitMark />
          <span className="nav-brand-name">HUDDLE</span>
        </Link>

        <nav className="nav-links" aria-label="Principal">
          {/* Visitante */}
          {!user && (
            <>
              <NavLink to="/login" className="nav-link">Iniciar sesión</NavLink>
              <NavLink to="/register" className="nav-link">Registro</NavLink>
            </>
          )}

          {/* Usuario con sesión */}
          {user && (
            <>
              <NavLink to="/" end className="nav-link">
                {isStoreHost ? 'Panel Tienda' : 'Inicio'}
              </NavLink>
              <NavLink to="/activities" end className="nav-link">
                {isStoreHost ? 'Catálogo' : 'Actividades'}
              </NavLink>
              {!isStoreHost && (
                <NavLink to="/my-activities" className="nav-link">
                  Mis actividades
                </NavLink>
              )}
              <NavLink to="/chat" className="nav-link">Chat</NavLink>
              <NavLink to="/preferences" className="nav-link">Preferencias</NavLink>
            </>
          )}

          {canPublishActivities && (
            <NavLink to="/activities/new" className="nav-link">
              + Nueva actividad
            </NavLink>
          )}
        </nav>

        {/* Zona derecha: selector de tema y sesión si está logueado */}
        <div className="nav-session">
          <ThemeToggle />
          {user && (
            <>
              <NotificationBell />
              <NavLink to="/preferences" className="nav-user-pill" title="Configurar preferencias">
                <span className="nav-user-avatar" aria-hidden="true">
                  {initials || 'U'}
                </span>
                <span className="nav-user">{user.name}</span>
              </NavLink>
              <button type="button" className="nav-btn nav-btn--logout" onClick={onLogout}>
                Salir
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}