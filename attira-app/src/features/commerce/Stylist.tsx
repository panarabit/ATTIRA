import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../app/store';
import { Empty, PageHeading, ProductImage } from '../../components/ui';
import { categories, money, occasions, suggest, today, totalFor } from '../../domain/rules';
import type { Line, Mode } from '../../domain/types';
import { encodeLines } from '../fitting/Fitting';

export default function Stylist() {
  const { state, customer } = useApp();
  const [choice, setChoice] = useState<{ looks: Line[][]; date: string } | null>(null);
  const colors = [...new Set(state.products.map((x) => x.color))];
  const styles = [...new Set(state.products.map((x) => x.style))];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const date = String(data.get('date'));
    const looks = suggest(state, {
      date,
      max: Number(data.get('max')) * 100,
      mode: data.get('mode') as Mode,
      occasion: String(data.get('occasion')),
      category: String(data.get('category')),
      style: String(data.get('style')),
      color: String(data.get('color')),
      body: customer.body,
    });
    setChoice({ looks, date });
  }
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="ATTIRA STYLIST"
        title="Asesoría para tu ocasión"
        summary="Recibe propuestas basadas en tu presupuesto, preferencias y disponibilidad."
      />
      <div className="split-layout reverse">
        <form className="panel form-stack" onSubmit={submit}>
          <h2>Cuéntanos del evento</h2>
          <div className="form-grid">
            <label>
              Ocasión
              <select name="occasion">
                {occasions.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Fecha
              <input type="date" name="date" required defaultValue={today()} min={today()} />
            </label>
            <label>
              Categoría
              <select name="category">
                <option value="">Todas</option>
                {categories
                  .filter((x) => x !== 'Accesorios')
                  .map((x) => (
                    <option key={x}>{x}</option>
                  ))}
              </select>
            </label>
            <label>
              Modalidad
              <select name="mode">
                <option value="rent">Alquiler</option>
                <option value="buy">Compra</option>
              </select>
            </label>
            <label>
              Código o estilo
              <select name="style">
                <option value="">Cualquiera</option>
                {styles.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Color favorito
              <select name="color">
                <option value="">Cualquiera</option>
                {colors.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Presupuesto máximo (RD$)
            <input type="number" name="max" min="1" required defaultValue="6000" />
          </label>
          <p className="muted small">
            {customer.body
              ? 'Usaremos tu perfil guardado para priorizar tallas.'
              : 'Puedes guardar tus medidas para ajustar las recomendaciones.'}
          </p>
          <button type="submit" className="button primary">
            Sugerir combinaciones
          </button>
        </form>
        <section className="stack" aria-live="polite">
          {!choice ? (
            <Empty title="Encuentra nuevas combinaciones">
              <p>Indica qué necesitas para ver propuestas disponibles.</p>
              <Link to="/crear-look">Crear un look manualmente</Link>
            </Empty>
          ) : !choice.looks.length ? (
            <Empty title="No encontramos combinaciones">
              <p>Prueba otra fecha, modalidad o presupuesto.</p>
            </Empty>
          ) : (
            choice.looks.map((lines, i) => {
              const primary = state.products.find((p) => p.id === lines[0]?.productId);
              return (
                <article className="panel stylist-look" key={primary?.id ?? i}>
                  {primary && (
                    <div className="small-product">
                      <ProductImage product={primary} />
                    </div>
                  )}
                  <div>
                    <h2>{primary?.name}</h2>
                    <p>
                      {lines
                        .map((l) => state.products.find((p) => p.id === l.productId)?.name)
                        .join(' · ')}
                    </p>
                    <strong>{money(totalFor(state, lines))}</strong>
                    <p>
                      <Link
                        className="text-link"
                        to={
                          '/probador-virtual?' +
                          new URLSearchParams({ look: encodeLines(lines), date: choice.date }).toString()
                        }
                      >
                        Probar esta combinación
                      </Link>
                    </p>
                  </div>
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
}
