import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Compass,
  Heart,
  Home,
  Menu,
  ShoppingBag,
  UserRound,
  Shirt,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { useApp } from '../app/store';
import { Logo } from './ui';

const nav = [
  ['/catalogo', 'Colección'],
  ['/probador-virtual', 'Probador virtual'],
  ['/asesoria', 'Asesoría'],
  ['/showroom', 'Showroom'],
];
export function Layout() {
  const { account, customer, notice, notify, run } = useApp();
  const location = useLocation();
  const [menuPath, setMenuPath] = useState('');
  const open = menuPath === location.key;
  const previous = useRef('');
  useEffect(() => {
    const path = location.pathname;
    if (previous.current === path) return;
    previous.current = path;
    const key = ['/catalogo', '/mujer', '/hombre', '/accesorios', '/compra', '/alquiler'].includes(path)
      ? 'catalog'
      : path === '/probador-virtual' || path === '/crear-look'
        ? 'fitting'
        : path.startsWith('/producto/')
          ? 'product:' + path.split('/').at(-1)
          : '';
    if (key)
      void run((state) => {
        state.analytics[key] = (state.analytics[key] ?? 0) + 1;
      });
  }, [location.pathname, run]);
  const profile =
    account.role === 'visitor' ? '/login' : account.role === 'customer' ? '/mi-cuenta' : '/admin';
  return (
    <>
      <ScrollRestoration />
      <a href="#contenido" className="skip">
        Ir al contenido
      </a>
      <div className="demo-bar">
        <span>Gran Santo Domingo</span>
        <span className="demo-dot" aria-hidden="true" /> <Link to="/login">Modo demostración</Link>
      </div>
      <header className="site-header">
        <div className="nav-wrap">
          <Logo />
          <nav className={'desktop-nav' + (open ? ' expanded' : '')} aria-label="Principal">
            {nav.map(([to, label]) => (
              <NavLink key={to} to={to!} onClick={() => setMenuPath('')}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="nav-tools">
            <Link className="icon-button nav-favorite" to="/favoritos" aria-label="Favoritos">
              <Heart size={20} />
            </Link>
            <Link
              className="icon-button"
              to={profile}
              aria-label={account.role === 'visitor' ? 'Entrar' : 'Mi cuenta'}
            >
              <UserRound size={19} />
            </Link>
            <Link
              className="icon-button cart-icon"
              to="/carrito"
              aria-label={'Carrito, ' + customer.cart.length + ' prendas'}
            >
              <ShoppingBag size={20} />
              {customer.cart.length > 0 && <i>{customer.cart.length}</i>}
            </Link>
            <button
              type="button"
              className="icon-button header-menu"
              aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={open}
              onClick={() => setMenuPath(open ? '' : location.key)}
            >
              {open ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </header>
      <main id="contenido" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div>
            <Logo dark lockup />
            <p>Alquiler y compra de vestimenta para eventos en el Gran Santo Domingo.</p>
          </div>
          <div>
            <h2>Explorar</h2>
            <Link to="/catalogo">Colección</Link>
            <Link to="/probador-virtual">Probador virtual</Link>
            <Link to="/colecciones">Niveles de colección</Link>
          </div>
          <div>
            <h2>Visítanos</h2>
            <Link to="/showroom">Showroom</Link>
            <Link to="/citas">Agendar una cita</Link>
            <Link to="/attira-care">ATTIRA Care</Link>
          </div>
          <div>
            <h2>Información</h2>
            <Link to="/preguntas-frecuentes">Preguntas frecuentes</Link>
            <Link to="/contacto">Contacto</Link>
            <Link to="/privacidad">Privacidad</Link>
            <Link to="/terminos">Condiciones demo</Link>
            <Link to="/admin">ATTIRA Admin</Link>
          </div>
        </div>
        <div className="container footer-bottom">
          ATTIRA · República Dominicana <span>Catálogo y operaciones de demostración</span>
        </div>
      </footer>
      <nav className="mobile-nav" aria-label="Accesos móviles">
        {[
          ['/', 'Inicio', Home],
          ['/catalogo', 'Explorar', Compass],
          ['/probador-virtual', 'Probador', Shirt],
          ['/favoritos', 'Favoritos', Heart],
          [profile, 'Perfil', UserRound],
        ].map(([to, label, Icon]) => {
          const Glyph = Icon as typeof CalendarDays;
          return (
            <NavLink key={String(label)} end={to === '/'} to={String(to)}>
              <Glyph size={19} />
              <span>{String(label)}</span>
            </NavLink>
          );
        })}
      </nav>
      <div aria-live="polite" className="toast-area">
        {notice && (
          <div className="toast">
            {notice}
            <button
              type="button"
              className="icon-button"
              aria-label="Cerrar aviso"
              onClick={() => notify('')}
            >
              <X size={17} />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
