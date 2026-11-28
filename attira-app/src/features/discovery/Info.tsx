import { CalendarDays, MapPin, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { PageHeading } from '../../components/ui';
const faq = [
  [
    '¿Puedo ver el catálogo sin una cuenta?',
    'Sí. Las cuentas ficticias te permiten guardar medidas, favoritos y confirmar operaciones.',
  ],
  [
    '¿Para qué sirve el probador virtual?',
    'Representa tus proporciones y compara tus medidas con tablas ilustrativas de la prenda. Una prueba presencial permite evaluar el ajuste y la caída.',
  ],
  [
    '¿Una cita reserva una prenda?',
    'La cita registra tu preselección para el personal. El inventario se asigna cuando confirmas una operación de alquiler o compra.',
  ],
  [
    '¿Cómo se procesa una devolución?',
    'Tras la recepción, la unidad entra en inspección y limpieza profesional externa. Calidad debe aprobarla antes de liberarla.',
  ],
  [
    '¿Me cobrarán por usar ATTIRA?',
    'En la demostración, todos los precios y pagos son ilustrativos. No se solicita información bancaria.',
  ],
];
export default function Info() {
  const { pathname } = useLocation();
  if (pathname === '/showroom')
    return (
      <div className="container content-page">
        <div className="info-editorial">
          <div>
            <PageHeading
              eyebrow="ATTIRA SHOWROOM"
              title="Tu look, en persona"
              summary="Prueba las prendas que preseleccionaste, conversa con un asesor y solicita ajustes."
            />
            <p>
              <MapPin size={17} /> Gran Santo Domingo · experiencia de demostración
            </p>
            <Link to="/citas" className="button primary">
              <CalendarDays size={17} /> Agendar una cita
            </Link>
          </div>
          <img src="/images/editorial.jpg" alt="Vestimenta formal en un patio de piedra" />
        </div>
      </div>
    );
  if (pathname === '/attira-care')
    return (
      <div className="container content-page slim">
        <PageHeading
          eyebrow="CALIDAD DE ALQUILER"
          title="ATTIRA Care"
          summary="Cuidamos cada prenda entre un evento y el siguiente."
        />
        <section className="panel">
          <div className="subheading">
            <ShieldCheck />
            <h2>De la devolución a la colección</h2>
          </div>
          <ol>
            <li>Recepción e inspección de la unidad devuelta.</li>
            <li>Registro de incidencias y envío a un proveedor externo.</li>
            <li>Limpieza profesional, recepción y preparación.</li>
            <li>Control de calidad y liberación del inventario.</li>
          </ol>
          <p>
            La ficha de la prenda muestra su disponibilidad y el estado operativo de la talla elegida.
          </p>
          <Link to="/catalogo" className="button outline">
            Consultar prendas
          </Link>
        </section>
      </div>
    );
  if (pathname === '/preguntas-frecuentes')
    return (
      <div className="container content-page slim">
        <PageHeading title="Preguntas frecuentes" />
        <div className="panel">
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    );
  if (pathname === '/privacidad')
    return (
      <div className="container content-page slim">
        <PageHeading title="Privacidad de la demostración" />
        <section className="panel form-stack">
          <p>
            Usa datos de prueba en la demostración. La cuenta que registres y su verificador de
            contraseña se guardan en este navegador. Guardamos medidas en tu perfil después de tu
            autorización. Las citas y los ajustes incluyen medidas cuando activas la opción de compartir.
          </p>
          <p>
            El probador quita los metadatos y conserva una copia temporal de la foto frontal en la
            sesión. Para generar una prueba en el sitio publicado, puedes autorizar el envío de la copia
            frontal reducida a Netlify y Google Gemini. Las medidas se analizan en el navegador. La foto,
            las vistas y las medidas de la sesión se eliminan al quitar la foto o salir del probador.
          </p>
          <p>
            Los demás registros también se guardan en este navegador. Usa el mismo navegador y perfil del
            navegador para volver a tu cuenta.
          </p>
          <p>
            Puedes exportar o borrar tu perfil y retirar las medidas guardadas. El restablecimiento
            elimina las operaciones de demostración que se hayan creado en el navegador.
          </p>
          <Link to="/mi-cuenta/configuracion" className="button outline">
            Gestionar mis datos
          </Link>
        </section>
      </div>
    );
  if (pathname === '/terminos')
    return (
      <div className="container content-page slim">
        <PageHeading title="Condiciones de la demostración" />
        <section className="panel form-stack">
          <p>
            El catálogo, los precios, la capacidad del showroom y los pagos ilustran los flujos de
            ATTIRA. Las operaciones quedan en este navegador.
          </p>
          <p>
            Los alquileres requieren un período que incluya la fecha del evento. El calendario aplica un
            día de preparación y un día posterior para el tratamiento operativo. Después de cada
            devolución se requiere control de calidad.
          </p>
          <p>
            La modalidad de entrega es una elección de demostración. Las tarifas, depósitos, penalidades
            y políticas comerciales quedan sujetos a aprobación antes de operar.
          </p>
        </section>
      </div>
    );
  if (pathname === '/contacto')
    return (
      <div className="container content-page slim">
        <PageHeading
          title="Contacto"
          summary="Explora cómo funcionará la atención de ATTIRA en el Gran Santo Domingo."
        />
        <div className="panel">
          <p>La ubicación y los canales comerciales se publicarán cuando estén confirmados.</p>
          <Link className="button outline" to="/citas">
            Simular una cita
          </Link>
        </div>
      </div>
    );
  if (pathname === '/nosotros')
    return (
      <div className="container content-page slim">
        <PageHeading
          title="Sobre ATTIRA"
          summary="Una propuesta dominicana de alquiler y compra de vestimenta formal y semiformal."
        />
        <div className="panel">
          <p>
            ATTIRA reúne una colección digital, un probador virtual y asesoría presencial para ayudarte a
            elegir vestimenta para ocasiones especiales.
          </p>
          <Link className="button outline" to="/catalogo">
            Conocer la colección
          </Link>
        </div>
      </div>
    );
  return (
    <div className="container content-page slim">
      <PageHeading
        title={pathname === '/registro' ? 'Registro' : 'Recuperación de acceso'}
        summary="Elige una cuenta ficticia para recorrer la demostración."
      />
      <Link to="/login" className="button primary">
        Acceder a perfiles demo
      </Link>
    </div>
  );
}
