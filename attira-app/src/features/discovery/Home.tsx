import { useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, ScanLine, Shirt, Sparkles, MapPin } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../../app/store';
import { ProductCard } from '../../components/ui';
import type { Category } from '../../domain/types';
import { categories, occasions, today } from '../../domain/rules';
const featureIds = ['vestido-amatista', 'esmoquin-medianoche', 'vestido-esmeralda', 'clutch-luz'];
export default function Home() {
  const { state } = useApp();
  const [category, setCategory] = useState<Category | ''>('');
  const navigate = useNavigate();
  const active = state.products.filter((p) => !p.archived);
  const featured = category
    ? active.filter((x) => x.category === category).slice(0, 4)
    : featureIds.map((id) => active.find((p) => p.id === id)).filter((x) => x !== undefined);
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    for (const [key, value] of data) if (value) query.set(key, String(value));
    navigate('/catalogo?' + query.toString());
  }
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow hero-eyebrow">
            <span /> MODA PARA OCASIONES ESPECIALES
          </span>
          <h1>
            Tu próximo evento
            <br className="wide-only" /> comienza con el
            <br className="wide-only" /> <em>look perfecto.</em>
          </h1>
          <p>
            Descubre, combina y prueba virtualmente vestimenta de alquiler o compra antes de visitar
            nuestro showroom.
          </p>
          <div className="hero-actions">
            <Link to="/catalogo" className="button primary">
              Explorar colección
            </Link>
            <Link to="/probador-virtual" className="button outline">
              <ScanLine size={17} /> Probar mi look
            </Link>
          </div>
        </div>
        <div className="hero-image">
          <img
            src="/images/editorial.jpg"
            fetchPriority="high"
            alt="Vestido de noche borgoña y traje negro en una galería de piedra iluminada por el sol"
          />
          <span>
            ATTIRA <i /> COLECCIÓN DE EVENTOS
          </span>
        </div>
      </section>
      <div className="container finder-shell">
        <form className="event-finder" onSubmit={search}>
          <div className="finder-intro">
            <CalendarDays size={23} />
            <div>
              <h2>Encuentra tu look</h2>
              <p>Busca por ocasión y fecha.</p>
            </div>
          </div>
          <label>
            Ocasión
            <select name="occasion">
              <option value="">Cualquier ocasión</option>
              {occasions.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Fecha del evento
            <input name="date" type="date" min={today()} />
          </label>
          <label>
            Modalidad
            <select name="mode" defaultValue="rent">
              <option value="rent">Alquiler</option>
              <option value="buy">Compra</option>
              <option value="">Ambas</option>
            </select>
          </label>
          <label>
            Presupuesto
            <input name="max" type="number" min="1" inputMode="numeric" placeholder="Máx. RD$" />
          </label>
          <button className="button primary" type="submit">
            Buscar prendas
          </button>
          <details className="finder-extra">
            <summary>Categoría y estilo</summary>
            <div className="form-grid">
              <label>
                Categoría
                <select name="category">
                  <option value="">Todas</option>
                  {categories.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Estilo
                <select name="style">
                  <option value="">Todos</option>
                  {[...new Set(active.map((x) => x.style))].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
          </details>
        </form>
      </div>
      <section className="container collection-section" aria-labelledby="collection-heading">
        <div className="section-title">
          <div>
            <p className="eyebrow">LA SELECCIÓN ATTIRA</p>
            <h2 id="collection-heading">Colección destacada</h2>
          </div>
          <Link className="text-link" to="/catalogo">
            Ver toda la colección
          </Link>
        </div>
        <div className="chips" aria-label="Categorías destacadas">
          {(['', ...categories] as const).map((x) => (
            <button
              type="button"
              key={x || 'todo'}
              aria-pressed={x === category}
              onClick={() => setCategory(x)}
            >
              {x || 'Todo'}
            </button>
          ))}
        </div>
        <div className="product-grid">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
      <section className="steps">
        <div className="container">
          <p className="eyebrow">DE LA IDEA AL EVENTO</p>
          <h2>Cómo funciona ATTIRA</h2>
          <div className="steps-grid">
            <Link to="/catalogo">
              <Shirt />
              <h3>Descubre</h3>
              <p>Encuentra prendas disponibles para tu ocasión y tu presupuesto.</p>
            </Link>
            <Link to="/probador-virtual">
              <ScanLine />
              <h3>Combina y prueba</h3>
              <p>Visualiza tu look y explora tallas con tus propias medidas.</p>
            </Link>
            <Link to="/showroom">
              <MapPin />
              <h3>Visita o reserva</h3>
              <p>Agenda una prueba presencial o confirma tu selección en línea.</p>
            </Link>
          </div>
        </div>
      </section>
      <section className="container editorial-panels">
        <article>
          <Sparkles />
          <h2>ATTIRA Care</h2>
          <p>
            Las prendas de alquiler pasan por inspección, limpieza profesional externa y control de
            calidad.
          </p>
          <Link className="text-link" to="/attira-care">
            Conoce el proceso
          </Link>
        </article>
        <article>
          <Shirt />
          <h2>Alquila o compra</h2>
          <p>Explora Essential, Signature y Premium y elige cómo llevar tu próximo look.</p>
          <div className="inline-actions">
            <Link className="text-link" to="/alquiler">
              Alquilar
            </Link>
            <Link className="text-link" to="/compra">
              Comprar
            </Link>
          </div>
        </article>
      </section>
    </>
  );
}
