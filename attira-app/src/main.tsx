import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, RouterProvider, useRouteError } from 'react-router-dom';
import '@fontsource-variable/montserrat/wght.css';
import '@fontsource-variable/playfair-display/wght.css';
import '@fontsource-variable/playfair-display/wght-italic.css';
import './styles/main.css';
import { Store } from './app/store';
import { Layout } from './components/layout';
import { PageHeading } from './components/ui';
import Home from './features/discovery/Home';

const catalog = () => import('./features/discovery/Catalog').then((x) => ({ Component: x.default }));
const fitting = () => import('./features/fitting/Fitting').then((x) => ({ Component: x.default }));
const info = () => import('./features/discovery/Info').then((x) => ({ Component: x.default }));
const cart = () => import('./features/commerce/Cart').then((x) => ({ Component: x.default }));
const router = createBrowserRouter([
  {
    path: '/',
    Component: Layout,
    ErrorBoundary: RouteError,
    HydrateFallback: Loading,
    children: [
      { index: true, Component: Home },
      ...[
        'catalogo',
        'mujer',
        'hombre',
        'accesorios',
        'colecciones',
        'eventos',
        'alquiler',
        'compra',
      ].map((path) => ({ path, lazy: catalog })),
      ...['probador-virtual', 'crear-look'].map((path) => ({ path, lazy: fitting })),
      ...[
        'showroom',
        'attira-care',
        'nosotros',
        'contacto',
        'preguntas-frecuentes',
        'privacidad',
        'terminos',
        'registro',
        'recuperar-contrasena',
      ].map((path) => ({ path, lazy: info })),
      {
        path: 'producto/:slug',
        lazy: () => import('./features/discovery/Product').then((x) => ({ Component: x.default })),
      },
      {
        path: 'asesoria',
        lazy: () => import('./features/commerce/Stylist').then((x) => ({ Component: x.default })),
      },
      {
        path: 'citas',
        lazy: () => import('./features/account/Appointments').then((x) => ({ Component: x.default })),
      },
      {
        path: 'login',
        lazy: () => import('./features/account/Account').then((x) => ({ Component: x.Login })),
      },
      {
        path: 'favoritos',
        lazy: () => import('./features/account/Account').then((x) => ({ Component: x.Favorites })),
      },
      {
        path: 'mi-cuenta/:tab?',
        lazy: () => import('./features/account/Account').then((x) => ({ Component: x.default })),
      },
      { path: 'carrito', lazy: cart },
      {
        path: 'checkout',
        lazy: () =>
          import('./features/commerce/Cart').then(({ default: Cart }) => ({
            Component: () => <Cart checkout />,
          })),
      },
      {
        path: 'confirmacion',
        lazy: () => import('./features/commerce/Cart').then((x) => ({ Component: x.Confirmation })),
      },
      {
        path: 'admin/:tab?',
        lazy: () => import('./features/admin/Admin').then((x) => ({ Component: x.default })),
      },
      { path: '*', Component: NotFound },
    ],
  },
]);
function Loading() {
  return (
    <main className="container content-page">
      <p role="status">Cargando ATTIRA…</p>
    </main>
  );
}
function RouteError() {
  const error = useRouteError();
  return (
    <main className="container content-page">
      <PageHeading
        title="No se pudo abrir ATTIRA"
        summary={
          error instanceof Error && error.message.includes('dynamically imported')
            ? 'Comprueba tu conexión y vuelve a cargar la página.'
            : 'Intenta cargar la página nuevamente.'
        }
      />
      <a className="button primary" href="/">
        Ir al inicio
      </a>
    </main>
  );
}
function NotFound() {
  return (
    <div className="container content-page">
      <PageHeading title="No encontramos esta página" />
      <Link to="/" className="button primary">
        Volver al inicio
      </Link>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Store>
      <RouterProvider router={router} />
    </Store>
  </StrictMode>,
);
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
