import { useState } from 'react';
import type { FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../app/store';
import { Empty } from '../../components/ui';
import type { Category, Cut, Measures, Mode, Product, Tier, UnitState, Zone } from '../../domain/types';
import {
  availableUnits,
  categories,
  dayLabel,
  modeLabel,
  money,
  normalize,
  occasions,
  overlaps,
  padded,
  rangeFor,
  rentalActive,
  tiers,
  today,
  validDate,
  zoneNames,
} from '../../domain/rules';
import { allow, audit, uniqueId } from '../../domain/operations';

const cuts: Record<Cut, string> = {
  dress: 'Vestidos',
  suit: 'Trajes',
  blazer: 'Blazers',
  shirt: 'Camisas',
  trousers: 'Pantalones',
  jumpsuit: 'Conjuntos',
  bag: 'Carteras',
  jewelry: 'Joyería',
  tie: 'Pajaritas',
  cufflinks: 'Gemelos',
};
const stockStates: UnitState[] = [
  'Disponible',
  'En ajuste',
  'En reparación',
  'Fuera de servicio',
  'Retirada',
];
const amounts = (data: FormData, name: string) => {
  const text = String(data.get(name) ?? '');
  if (!text) return undefined;
  const amount = Math.round(Number(text) * 100);
  if (!Number.isSafeInteger(amount) || amount < 0) throw Error('Revisa el precio.');
  return amount;
};
export function Products() {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const product = state.products.find((x) => x.id === editing);
  const result = state.products.filter((x) => normalize(x.name).includes(normalize(query)));
  return (
    <>
      <div className="section-title">
        <h2>Catálogo</h2>
        <button type="button" className="button primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Nuevo producto
        </button>
      </div>
      {editing && <ProductEditor key={editing} product={product} close={() => setEditing(null)} />}
      <label>
        Buscar productos
        <input value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
      </label>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th>Tallas</th>
              <th>Alquiler</th>
              <th>Catálogo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {result.map((x) => (
              <tr key={x.id}>
                <td>{x.name}</td>
                <td>{x.category}</td>
                <td>{x.variants.map((v) => v.size).join(', ')}</td>
                <td>{x.prices.rent === undefined ? '—' : money(x.prices.rent)}</td>
                <td>{x.archived ? 'Archivado' : 'Visible'}</td>
                <td>
                  <button type="button" className="link-button" onClick={() => setEditing(x.id)}>
                    Editar {x.name}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!result.length && <Empty title="No se encontraron productos" />}
    </>
  );
}
function ProductEditor({ product, close }: { product?: Product; close: () => void }) {
  const { run } = useApp();
  const [selectedVariant, setSelectedVariant] = useState(product?.variants[0]?.id ?? 'new');
  const variant = product?.variants.find((x) => x.id === selectedVariant);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void run((s, a) => {
      allow(a, 'inventory');
      const id = product?.id ?? uniqueId('prenda').toLowerCase();
      const name = String(data.get('name')).trim(),
        size = String(data.get('size')).trim(),
        image = String(data.get('image')).trim(),
        hex = String(data.get('hex')).trim();
      const cut = data.get('cut') as Cut;
      if (!name || !size || !cuts[cut] || !/^#[\da-f]{6}$/i.test(hex))
        throw Error('Revisa el nombre, la talla y el color hexadecimal.');
      if (image && !/^\/images\/[a-z\d-]+\.(jpg|webp|png)$/i.test(image))
        throw Error('Usa la ruta de una imagen local del catálogo.');
      const prices = { rent: amounts(data, 'rent'), buy: amounts(data, 'buy') };
      if (prices.rent === undefined && prices.buy === undefined)
        throw Error('Indica al menos un precio.');
      const current = s.products.find((x) => x.id === id);
      if (current?.variants.some((v) => v.id !== variant?.id && normalize(v.size) === normalize(size)))
        throw Error('Esa talla ya existe en este producto.');
      const measures: Measures = {};
      for (const zone of Object.keys(zoneNames) as Zone[]) {
        const value = String(data.get(zone) ?? '');
        if (value) measures[zone] = Number(value);
      }
      const nextVariant = { id: variant?.id ?? uniqueId(id + '-v').toLowerCase(), size, measures };
      const variants = current?.variants.some((v) => v.id === nextVariant.id)
        ? current.variants.map((v) => (v.id === nextVariant.id ? nextVariant : v))
        : [...(current?.variants ?? []), nextVariant];
      const saved: Product = {
        id,
        name,
        cut,
        variants,
        image: image || undefined,
        hex,
        color: String(data.get('color')).trim(),
        category: data.get('category') as Category,
        subcategory: cuts[cut],
        tier: data.get('tier') as Tier,
        material: String(data.get('material')).trim(),
        style: String(data.get('style')).trim(),
        occasions: data.getAll('occasion').map(String),
        description: String(data.get('description')).trim(),
        stretch: Number(data.get('stretch')),
        archived: data.has('archive'),
        prices,
      };
      if (current) s.products = s.products.map((x) => (x.id === id ? saved : x));
      else s.products.unshift(saved);
      audit(s, a, 'Catálogo · ' + saved.name);
      return true;
    }, 'Producto guardado.').then((ok) => {
      if (ok) close();
    });
  }
  return (
    <form className="panel form-stack admin-gap" onSubmit={submit}>
      <h3>{product ? 'Editar ' + product.name : 'Nuevo producto'}</h3>
      <div className="form-grid">
        <label>
          Nombre
          <input name="name" defaultValue={product?.name} required maxLength={90} />
        </label>
        <label>
          Categoría
          <select name="category" defaultValue={product?.category}>
            {categories.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Tipo de prenda
          <select name="cut" defaultValue={product?.cut}>
            {Object.entries(cuts).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Colección
          <select name="tier" defaultValue={product?.tier}>
            {tiers.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Color
          <input name="color" required defaultValue={product?.color} />
        </label>
        <label>
          Tono hexadecimal
          <input
            name="hex"
            pattern="#[0-9a-fA-F]{6}"
            required
            defaultValue={product?.hex ?? '#542735'}
          />
        </label>
        <label>
          Material
          <input name="material" required defaultValue={product?.material} />
        </label>
        <label>
          Estilo
          <input name="style" required defaultValue={product?.style} />
        </label>
        <label>
          Alquiler (RD$)
          <input
            name="rent"
            type="number"
            min="0"
            step=".01"
            defaultValue={product?.prices.rent === undefined ? '' : product.prices.rent / 100}
          />
        </label>
        <label>
          Compra (RD$)
          <input
            name="buy"
            type="number"
            min="0"
            step=".01"
            defaultValue={product?.prices.buy === undefined ? '' : product.prices.buy / 100}
          />
        </label>
        <label>
          Elasticidad orientativa (cm)
          <input
            name="stretch"
            type="number"
            min="0"
            max="10"
            required
            defaultValue={product?.stretch ?? 0}
          />
        </label>
        <label>
          Ruta de fotografía local
          <input name="image" placeholder="/images/model-01.jpg" defaultValue={product?.image} />
        </label>
      </div>
      <label>
        Descripción
        <textarea name="description" required maxLength={500} defaultValue={product?.description} />
      </label>
      <fieldset>
        <legend>Ocasiones</legend>
        <div className="inline-actions">
          {occasions.map((x) => (
            <label key={x} className="checkbox">
              <input
                type="checkbox"
                name="occasion"
                value={x}
                defaultChecked={product?.occasions.includes(x) ?? x === 'Boda'}
              />
              {x}
            </label>
          ))}
        </div>
      </fieldset>
      {product && (
        <label>
          Variante
          <select value={selectedVariant} onChange={(e) => setSelectedVariant(e.currentTarget.value)}>
            {product.variants.map((x) => (
              <option key={x.id} value={x.id}>
                {x.size}
              </option>
            ))}
            <option value="new">Nueva variante</option>
          </select>
        </label>
      )}
      <div className="form-stack" key={selectedVariant}>
        <label>
          Talla
          <input name="size" required maxLength={15} defaultValue={variant?.size} />
        </label>
        <details>
          <summary>Medidas reales de esta variante (cm)</summary>
          <div className="form-grid">
            {Object.entries(zoneNames).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  name={key}
                  type="number"
                  min="1"
                  max="350"
                  step=".1"
                  defaultValue={variant?.measures[key as Zone]}
                />
              </label>
            ))}
          </div>
        </details>
      </div>
      <label className="checkbox">
        <input type="checkbox" name="archive" defaultChecked={product?.archived} /> Archivar en el
        catálogo
      </label>
      <div className="inline-actions">
        <button className="button primary" type="submit">
          Guardar producto
        </button>
        <button className="button outline" type="button" onClick={close}>
          Cerrar edición
        </button>
      </div>
    </form>
  );
}
export function Inventory() {
  const { state, account, run } = useApp();
  const [query, setQuery] = useState('');
  const [date, setDate] = useState(today());
  const [selected, setSelected] = useState('');
  const [add, setAdd] = useState(false);
  const [productId, setProductId] = useState(state.products[0]?.id ?? '');
  const editable = account.role === 'admin' || account.role === 'inventory';
  const product = state.products.find((x) => x.id === productId);
  const unit = state.units.find((x) => x.id === selected);
  const filtered = state.units.filter((x) =>
    normalize(
      x.id + ' ' + x.state + ' ' + (state.products.find((p) => p.id === x.productId)?.name ?? ''),
    ).includes(normalize(query)),
  );
  return (
    <>
      <div className="section-title">
        <h2>Inventario físico</h2>
        {editable && (
          <button type="button" className="button primary" onClick={() => setAdd((x) => !x)}>
            <Plus size={16} /> Añadir unidad
          </button>
        )}
      </div>
      {add && editable && (
        <form
          className="panel form-stack admin-gap"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const variantId = String(data.get('variant'));
            const mode = data.get('mode') as Mode;
            void run((s, a) => {
              allow(a, 'inventory');
              const current = s.products.find(
                (x) => x.id === productId && !x.archived && x.variants.some((v) => v.id === variantId),
              );
              if (!current || current.prices[mode] === undefined)
                throw Error(
                  'Selecciona un producto con precio para esta modalidad y una variante válida.',
                );
              s.units.unshift({
                id: uniqueId('UN'),
                productId,
                variantId,
                mode,
                quality: true,
                state: 'Disponible',
              });
              audit(s, a, 'Nueva unidad · ' + current.name);
              return true;
            }, 'Unidad registrada.').then((ok) => {
              if (ok) setAdd(false);
            });
          }}
        >
          <h3>Registrar unidad física</h3>
          <label>
            Producto
            <select value={productId} onChange={(e) => setProductId(e.currentTarget.value)}>
              {state.products
                .filter((x) => !x.archived)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="form-grid" key={productId}>
            <label>
              Talla
              <select name="variant">
                {product?.variants.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.size}
                  </option>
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
          </div>
          <button type="submit" className="button primary">
            Registrar unidad
          </button>
        </form>
      )}
      <div className="form-grid">
        <label>
          Filtrar por nombre, código o estado
          <input value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <label>
          Disponibilidad para fecha
          <input type="date" value={date} onChange={(e) => setDate(e.currentTarget.value || today())} />
        </label>
      </div>
      {unit && (
        <article className="panel admin-gap">
          <div className="section-title">
            <h3>{unit.id}</h3>
            <button className="link-button" type="button" onClick={() => setSelected('')}>
              Cerrar detalle
            </button>
          </div>
          <p>
            {unit.state} · {unit.quality ? 'Calidad aprobada' : 'Requiere inspección'}
          </p>
          {editable && (
            <div className="form-grid">
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = new FormData(e.currentTarget).get('state') as UnitState;
                  void run((s, a) => {
                    allow(a, 'inventory');
                    const target = s.units.find((x) => x.id === unit.id);
                    if (
                      !target ||
                      !stockStates.includes(next) ||
                      [
                        'Vendida',
                        'En alquiler',
                        'Pendiente de devolución',
                        'En inspección',
                        'En limpieza',
                        'Reservada',
                        'En preparación',
                      ].includes(target.state) ||
                      s.care.some((x) => x.unitId === unit.id && x.state !== 'Liberado')
                    )
                      throw Error('Gestiona este estado desde la reserva o la orden de cuidado.');
                    if (!target.quality && next === 'Disponible')
                      throw Error('La unidad requiere aprobación de calidad.');
                    if (
                      next !== 'Disponible' &&
                      s.orders.some(
                        (x) => rentalActive(x.state) && x.lines.some((l) => l.unitId === unit.id),
                      )
                    )
                      throw Error('La unidad tiene una operación activa.');
                    target.state = next;
                    audit(s, a, 'Inventario · ' + unit.id + ' · ' + next);
                  }, 'Estado actualizado.');
                }}
              >
                <label>
                  Estado manual
                  <select name="state">
                    {stockStates.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <button type="submit" className="button outline">
                  Actualizar estado
                </button>
              </form>
              <form
                className="form-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  const from = String(data.get('from')),
                    to = String(data.get('to')),
                    reason = String(data.get('reason')).trim();
                  void run((s, a) => {
                    allow(a, 'inventory');
                    if (!validDate(from) || !validDate(to) || from < today() || from > to || !reason)
                      throw Error('Introduce fechas y motivo válidos.');
                    if (
                      s.orders.some(
                        (x) =>
                          rentalActive(x.state) &&
                          x.lines.some((l) => l.mode === 'rent' && l.unitId === unit.id) &&
                          overlaps(padded(x), { from, to }),
                      )
                    )
                      throw Error('El bloqueo coincide con una reserva.');
                    s.blocks.push({ id: uniqueId('BL'), unitId: unit.id, from, to, reason });
                    audit(s, a, 'Bloqueo · ' + unit.id);
                  }, 'Bloqueo guardado.');
                }}
              >
                <div className="form-grid">
                  <label>
                    Desde
                    <input type="date" name="from" min={today()} required />
                  </label>
                  <label>
                    Hasta
                    <input type="date" name="to" min={today()} required />
                  </label>
                </div>
                <label>
                  Motivo de bloqueo
                  <input name="reason" required maxLength={100} />
                </label>
                <button type="submit" className="button outline">
                  Bloquear fechas
                </button>
              </form>
            </div>
          )}
          <ul className="simple-list">
            {state.blocks
              .filter((x) => x.unitId === unit.id)
              .map((x) => (
                <li key={x.id}>
                  {dayLabel(x.from)} a {dayLabel(x.to)} · {x.reason}
                  {editable && (
                    <button
                      className="link-button"
                      type="button"
                      onClick={() => {
                        void run((s, a) => {
                          allow(a, 'inventory');
                          s.blocks = s.blocks.filter((block) => block.id !== x.id);
                          audit(s, a, 'Bloqueo retirado · ' + unit.id);
                        }, 'Bloqueo retirado.');
                      }}
                    >
                      Quitar bloqueo
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </article>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Unidad</th>
              <th>Producto</th>
              <th>Modalidad</th>
              <th>Estado actual</th>
              <th>Para la fecha</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((x) => (
              <tr key={x.id}>
                <td>
                  <button type="button" className="link-button" onClick={() => setSelected(x.id)}>
                    {x.id}
                  </button>
                </td>
                <td>{state.products.find((p) => p.id === x.productId)?.name}</td>
                <td>{modeLabel(x.mode)}</td>
                <td>{x.state}</td>
                <td>
                  {availableUnits(state, x, rangeFor(date)).some((y) => y.id === x.id)
                    ? 'Disponible'
                    : 'Ocupada o fuera de servicio'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">{filtered.length} unidades de demostración</p>
    </>
  );
}
