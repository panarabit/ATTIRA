import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  Camera,
  Lock,
  RotateCcw,
  Ruler,
  Save,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp, addLines } from '../../app/store';
import { PageHeading, useCustomerAction } from '../../components/ui';
import {
  categories,
  dayLabel,
  modeLabel,
  money,
  recommend,
  today,
  totalFor,
  validDate,
} from '../../domain/rules';
import { owns, uniqueId } from '../../domain/operations';
import { addToLook, cutLabels, isAccessory, type AccessoryCut } from '../../domain/garments';
import type { Body, Cut, Line, Mode, Product } from '../../domain/types';
import { MannequinPreview } from './MannequinPreview';
import type { AccessorySide, AccessorySides } from './mannequinMesh';
import { mannequinDefaults } from './mannequinMeasurements';
import { MeasuresForm } from './Measures';
import { PhotoFitting } from './PhotoFitting';
import { PhotographicPreview } from './PhotographicPreview';
import { FittingReport } from './FittingReport';
import { fittingCatalog, fittingStock, fittingVariant } from './fittingInventory';
import type { FrontPhoto } from './photoAnalysis';

const fullOutfitCuts: readonly Cut[] = ['dress', 'suit', 'jumpsuit'];
const upperGarmentCuts: readonly Cut[] = ['shirt', 'blazer'];
const lowerGarmentCuts: readonly Cut[] = ['skirt', 'trousers'];
const earCuts: readonly AccessoryCut[] = ['jewelry'];
const neckCuts: readonly AccessoryCut[] = ['necklace', 'tie'];
const wristCuts: readonly AccessoryCut[] = ['bracelet', 'cufflinks'];
const bagCuts: readonly AccessoryCut[] = ['bag'];

export const encodeLines = (lines: Line[]) =>
  lines.map((x) => [x.productId, x.variantId, x.mode].join('~')).join(',');
export function decodeLines(
  value: string,
  products: ReturnType<typeof useApp>['state']['products'],
): Line[] {
  return value
    .split(',')
    .slice(0, 12)
    .flatMap<Line>((part) => {
      const [productId, variantId, mode] = part.split('~');
      return productId &&
        variantId &&
        (mode === 'rent' || mode === 'buy') &&
        products.some(
          (p) => p.id === productId && !p.archived && p.variants.some((v) => v.id === variantId),
        )
        ? [{ productId, variantId, mode }]
        : [];
    })
    .reduce<Line[]>((items, line) => addToLook(products, items, line), []);
}

export default function Fitting() {
  const { account } = useApp();
  return <FittingSession key={account.id} />;
}

function FittingSession() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state, customer, run } = useApp();
  const check = useCustomerAction();
  const products = state.products.filter((x) => !x.archived);
  const first = products.find((x) => x.id === params.get('p'));
  const initMode: Mode = params.get('mode') === 'buy' ? 'buy' : 'rent';
  const [lines, setLines] = useState<Line[]>(() => {
    const shared = decodeLines(params.get('look') ?? '', products);
    if (shared.length) return shared;
    const variant = first?.variants.find((v) => v.id === params.get('v')) ?? first?.variants[0];
    return first && variant ? [{ productId: first.id, variantId: variant.id, mode: initMode }] : [];
  });
  const [manualBody, setManualBody] = useState<Body | undefined>(customer.body);
  const [withPhoto, setWithPhoto] = useState(false);
  const [front, setFront] = useState<FrontPhoto>();
  const [photoBody, setPhotoBody] = useState<Body>();
  const [selected, setSelected] = useState(lines[0]?.productId ?? first?.id ?? '');
  const [category, setCategory] = useState('');
  const [size, setSize] = useState('');
  const [mode, setMode] = useState<Mode>(lines[0]?.mode ?? initMode);
  const [date, setDate] = useState(() => {
    const fromLink = params.get('date') ?? '';
    return validDate(fromLink) ? fromLink : today();
  });
  const [shape, setShape] = useState<'soft' | 'straight'>(
    (first ?? products.find((product) => product.id === lines[0]?.productId))?.category === 'Hombre'
      ? 'straight'
      : 'soft',
  );
  const [sampleSkirt, setSampleSkirt] = useState(false);
  const [skin, setSkin] = useState('#a46c4f');
  const [tint, setTint] = useState('');
  const [accessorySides, setAccessorySides] = useState<AccessorySides>({
    jewelry: 'both',
    bracelet: 'left',
    cufflinks: 'both',
    bag: 'right',
  });
  const [name, setName] = useState('Mi look');
  const [compare, setCompare] = useState('');

  const body = withPhoto ? photoBody : manualBody;
  const catalog = fittingCatalog(state, { category, size, mode, date });
  const stock = fittingStock(state, date);

  const productById = (id: string) => products.find((item) => item.id === id);
  const findLineByCuts = (cuts: readonly Cut[]) =>
    lines.find((line) => {
      const p = productById(line.productId);
      return p ? cuts.includes(p.cut) : false;
    });

  const activeFullLine = findLineByCuts(fullOutfitCuts);
  const activeUpperLine = findLineByCuts(upperGarmentCuts);
  const activeLowerLine = findLineByCuts(lowerGarmentCuts);
  const activeEarLine = findLineByCuts(earCuts);
  const activeNeckLine = findLineByCuts(neckCuts);
  const activeWristLine = findLineByCuts(wristCuts);
  const activeBagLine = findLineByCuts(bagCuts);

  const hasFullOutfit = Boolean(activeFullLine);

  const availableOptions = withPhoto
    ? catalog
    : catalog.filter(
        ({ product, available }) =>
          available || lines.some((l) => l.productId === product.id) || product.id === selected,
      );

  const optionsForCuts = (cuts: readonly Cut[]) => {
    const map = new Map<Cut, typeof availableOptions>();
    for (const item of availableOptions) {
      if (!cuts.includes(item.product.cut)) continue;
      const list = map.get(item.product.cut) ?? [];
      list.push(item);
      map.set(item.product.cut, list);
    }
    return [...map];
  };

  function pickDefaultVariant(product: Product, previousVariantId?: string) {
    const catalogEntry = catalog.find((entry) => entry.product.id === product.id);
    const rec = recommend(product, body);
    if (catalogEntry) {
      return fittingVariant(catalogEntry.variants, previousVariantId, rec?.variant.id)?.variant;
    }
    return (
      product.variants.find((v) => v.id === previousVariantId) ?? rec?.variant ?? product.variants[0]
    );
  }

  function applyCompartmentChoice(cutsToReplace: readonly Cut[], nextProductId: string) {
    setSampleSkirt(false);
    if (!nextProductId) {
      setLines((prev) =>
        prev.filter((line) => {
          const p = productById(line.productId);
          return p ? !cutsToReplace.includes(p.cut) : false;
        }),
      );
      if (selected && cutsToReplace.includes(productById(selected)?.cut ?? ('dress' as Cut))) {
        setSelected('');
      }
      return;
    }
    const product = productById(nextProductId);
    if (!product) return;
    const previousInSlot = lines.find((line) => {
      const p = productById(line.productId);
      return p ? cutsToReplace.includes(p.cut) : false;
    });
    const previousSameSize = previousInSlot
      ? product.variants.find(
          (v) =>
            v.size ===
            productById(previousInSlot.productId)?.variants.find(
              (pv) => pv.id === previousInSlot.variantId,
            )?.size,
        )?.id
      : undefined;
    const chosenVariant = pickDefaultVariant(product, previousSameSize);
    if (!chosenVariant) return;
    const nextLine: Line = { productId: product.id, variantId: chosenVariant.id, mode };
    setSelected(product.id);
    setLines((prev) => {
      const cleaned = prev.filter((line) => {
        const p = productById(line.productId);
        return p ? !cutsToReplace.includes(p.cut) : false;
      });
      return addToLook(products, cleaned, nextLine);
    });
  }

  // Focused garment for Talla & Recomendación de talla
  const clothingLines = lines.filter((line) => {
    const p = productById(line.productId);
    return p && !isAccessory(p.cut);
  });
  const focusedProductId =
    (selected && lines.some((l) => l.productId === selected) ? selected : undefined) ??
    clothingLines.at(-1)?.productId ??
    lines.at(-1)?.productId ??
    '';
  const entry = catalog.find(({ product }) => product.id === focusedProductId);
  const current = entry?.product ?? (focusedProductId ? productById(focusedProductId) : undefined);
  const selectedLine = lines.find((x) => x.productId === current?.id);
  const rec = current ? recommend(current, body) : undefined;
  const variants =
    entry?.variants ??
    current?.variants.map((variant) => ({
      variant,
      units: stock({ productId: current.id, variantId: variant.id, mode }),
    })) ??
    [];
  const option = fittingVariant(variants, selectedLine?.variantId, rec?.variant.id);
  const variant = option?.variant;
  const units = option?.units ?? 0;

  const photoProducts = useMemo(
    () =>
      lines.flatMap(({ productId }) => {
        const product = state.products.find((item) => item.id === productId && !item.archived);
        return product ? [product] : [];
      }),
    [lines, state.products],
  );

  const garments = useMemo(
    () =>
      lines.flatMap((line) => {
        const product = state.products.find((item) => item.id === line.productId && !item.archived);
        const v = product?.variants.find((item) => item.id === line.variantId);
        return product && v ? [{ product, variant: v }] : [];
      }),
    [lines, state.products],
  );

  const mannequin = useMemo(
    () => ({
      body: manualBody,
      garments,
      shape,
      skin,
      tint,
      sampleSkirt,
      accessorySides,
    }),
    [manualBody, garments, shape, skin, tint, sampleSkirt, accessorySides],
  );

  const compareLook = customer.looks.find((x) => x.id === compare);

  function switchToManual() {
    setWithPhoto(false);
    setFront(undefined);
    setPhotoBody(undefined);
  }

  function updateSide(cuts: readonly AccessoryCut[], nextSide: AccessorySide) {
    setAccessorySides((prev) => {
      const copy = { ...prev };
      for (const cut of cuts) copy[cut] = nextSide;
      return copy;
    });
  }

  const locationParams = new URLSearchParams({ look: encodeLines(lines), date });
  const allAvailable = lines.length > 0 && lines.every((line) => stock(line) > 0);
  const sizes = [
    ...new Set(
      products.flatMap((product) =>
        !category || product.category === category ? product.variants.map((item) => item.size) : [],
      ),
    ),
  ];
  const availability = units
    ? units + (units === 1 ? ' unidad disponible' : ' unidades disponibles')
    : 'Sin disponibilidad';

  const fullGroups = optionsForCuts(fullOutfitCuts);
  const upperGroups = optionsForCuts(upperGarmentCuts);
  const lowerGroups = optionsForCuts(lowerGarmentCuts);
  const earItems = availableOptions.filter(({ product }) =>
    earCuts.includes(product.cut as AccessoryCut),
  );
  const neckItems = availableOptions.filter(({ product }) =>
    neckCuts.includes(product.cut as AccessoryCut),
  );
  const wristItems = availableOptions.filter(({ product }) =>
    wristCuts.includes(product.cut as AccessoryCut),
  );
  const bagItems = availableOptions.filter(({ product }) =>
    bagCuts.includes(product.cut as AccessoryCut),
  );

  return (
    <div className="container content-page fitting-page">
      <PageHeading
        eyebrow="ATTIRA VIRTUAL FITTING"
        title="Probador virtual"
        summary="Ajusta tus medidas, elige prendas por apartado y combina accesorios por zona y lado."
      />
      <div className="fitting-method" role="group" aria-label="Método del probador">
        <button
          type="button"
          className="button outline"
          aria-pressed={!withPhoto}
          onClick={switchToManual}
        >
          <Ruler size={17} aria-hidden="true" /> Medidas manuales
        </button>
        <button
          type="button"
          className="button outline"
          aria-pressed={withPhoto}
          onClick={() => setWithPhoto(true)}
        >
          <Camera size={17} aria-hidden="true" /> Probar con mi foto
        </button>
      </div>
      <div className={'fitting-grid' + (withPhoto ? ' fitting-grid-photo' : '')}>
        <section className="panel fitting-controls">
          {withPhoto ? (
            <PhotoFitting
              front={front}
              onFront={setFront}
              confirmed={photoBody !== undefined}
              onReview={setPhotoBody}
              initialPreference={manualBody?.preference ?? 'Regular'}
              onManual={switchToManual}
            />
          ) : (
            <>
              <div className="mannequin-bases" role="group" aria-label="Base del maniquí">
                <button type="button" aria-pressed={shape === 'soft'} onClick={() => setShape('soft')}>
                  Femenina
                </button>
                <button
                  type="button"
                  aria-pressed={shape === 'straight'}
                  onClick={() => setShape('straight')}
                >
                  Masculina
                </button>
              </div>
              <MeasuresForm
                body={manualBody}
                onChange={setManualBody}
                compact
                preview={mannequinDefaults(manualBody?.measures, shape)}
              />
              <div className="divider" />
              <div className="form-grid">
                <label>
                  Tono de piel
                  <select value={skin} onChange={(e) => setSkin(e.currentTarget.value)}>
                    <option value="#e0ac87">Claro</option>
                    <option value="#bd835b">Cálido</option>
                    <option value="#a46c4f">Medio</option>
                    <option value="#744931">Profundo</option>
                    <option value="#513122">Oscuro</option>
                  </select>
                </label>
                <label>
                  Color de vista
                  <select value={tint} onChange={(e) => setTint(e.currentTarget.value)}>
                    <option value="">Original</option>
                    <option value="#542735">Borgoña</option>
                    <option value="#16453c">Verde</option>
                    <option value="#24252a">Grafito</option>
                    <option value="#c3a57f">Arena</option>
                  </select>
                </label>
              </div>
            </>
          )}
        </section>

        <section
          className={'avatar-panel' + (withPhoto ? '' : ' mannequin-panel')}
          id="vista-probador"
          tabIndex={-1}
          aria-label="Vista del avatar"
        >
          {withPhoto ? (
            <>
              <p className="eyebrow">PROBADOR FOTOGRÁFICO</p>
              {front?.portrait ? (
                <PhotographicPreview
                  portrait={front.portrait}
                  products={photoProducts}
                  accessorySides={accessorySides}
                />
              ) : (
                <p>Adjunta una foto frontal para probar las prendas del catálogo.</p>
              )}
            </>
          ) : (
            <MannequinPreview
              options={mannequin}
              onSampleSkirt={() => setSampleSkirt((visible) => !visible)}
            />
          )}
        </section>

        <section className="panel fitting-controls">
          <h2>Arma tu look</h2>
          <div className="form-grid">
            <label>
              Categoría
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.currentTarget.value);
                  setSize('');
                }}
              >
                <option value="">Todas</option>
                {categories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Filtrar por talla
              <select value={size} onChange={(event) => setSize(event.currentTarget.value)}>
                <option value="">Todas</option>
                {sizes.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label>
              Modalidad
              <select
                value={mode}
                onChange={(e) => {
                  const m = e.currentTarget.value as Mode;
                  setMode(m);
                  setLines((prev) =>
                    prev.map((item) =>
                      productById(item.productId)?.prices[m] !== undefined ? { ...item, mode: m } : item,
                    ),
                  );
                }}
              >
                <option value="rent">Alquiler</option>
                <option value="buy">Compra</option>
              </select>
            </label>
            <label>
              Fecha
              <input
                type="date"
                min={today()}
                value={date}
                aria-invalid={date < today() || undefined}
                onChange={(e) => setDate(e.currentTarget.value || today())}
              />
            </label>
          </div>
          {date < today() && (
            <p role="alert" className="field-error small">
              Elige la fecha de hoy o una fecha futura.
            </p>
          )}

          {/* Apartado 1: Prendas divididas en Conjunto completo, Parte de arriba y Parte de abajo */}
          <div className="garment-compartments" role="group" aria-label="Apartados de vestimenta">
            <div className="subheading">
              <h3>Prendas principales</h3>
            </div>

            <label>
              Conjunto completo
              <select
                value={activeFullLine?.productId ?? ''}
                disabled={!fullGroups.length && !activeFullLine}
                onChange={(event) =>
                  applyCompartmentChoice(
                    [...fullOutfitCuts, ...upperGarmentCuts, ...lowerGarmentCuts],
                    event.currentTarget.value,
                  )
                }
              >
                <option value="">Sin conjunto (combinar arriba y abajo)</option>
                {fullGroups.map(([cut, entries]) => (
                  <optgroup label={cutLabels[cut]} key={cut}>
                    {entries.map(({ product, available }) => (
                      <option value={product.id} key={product.id}>
                        {product.name}
                        {available ? '' : ' · Sin disponibilidad'}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>

            <div className="form-grid">
              <label className={hasFullOutfit ? 'compartment-locked' : undefined}>
                <span>Parte de arriba {hasFullOutfit && <Lock size={13} aria-hidden="true" />}</span>
                <select
                  aria-label="Parte de arriba"
                  value={hasFullOutfit ? '' : (activeUpperLine?.productId ?? '')}
                  disabled={hasFullOutfit || (!upperGroups.length && !activeUpperLine)}
                  onChange={(event) =>
                    applyCompartmentChoice(upperGarmentCuts, event.currentTarget.value)
                  }
                >
                  <option value="">
                    {hasFullOutfit ? 'Bloqueado por conjunto' : 'Sin parte de arriba'}
                  </option>
                  {upperGroups.map(([cut, entries]) => (
                    <optgroup label={cutLabels[cut]} key={cut}>
                      {entries.map(({ product, available }) => (
                        <option value={product.id} key={product.id}>
                          {product.name}
                          {available ? '' : ' · Sin disponibilidad'}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>

              <label className={hasFullOutfit ? 'compartment-locked' : undefined}>
                <span>Parte de abajo {hasFullOutfit && <Lock size={13} aria-hidden="true" />}</span>
                <select
                  aria-label="Parte de abajo"
                  value={hasFullOutfit ? '' : (activeLowerLine?.productId ?? '')}
                  disabled={hasFullOutfit || (!lowerGroups.length && !activeLowerLine)}
                  onChange={(event) =>
                    applyCompartmentChoice(lowerGarmentCuts, event.currentTarget.value)
                  }
                >
                  <option value="">
                    {hasFullOutfit ? 'Bloqueado por conjunto' : 'Sin parte de abajo'}
                  </option>
                  {lowerGroups.map(([cut, entries]) => (
                    <optgroup label={cutLabels[cut]} key={cut}>
                      {entries.map(({ product, available }) => (
                        <option value={product.id} key={product.id}>
                          {product.name}
                          {available ? '' : ' · Sin disponibilidad'}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            </div>

            {hasFullOutfit && (
              <p className="compartment-lock-hint small" role="status">
                <Lock size={14} aria-hidden="true" /> Parte de arriba y parte de abajo están bloqueadas
                mientras uses un conjunto completo. Elige «Sin conjunto» para combinarlas por separado.
              </p>
            )}
          </div>

          {!availableOptions.some(({ available }) => available) && (
            <p className="muted small" role="status">
              No hay prendas disponibles con estos filtros.
            </p>
          )}

          {clothingLines.length > 1 && (
            <div
              className="chips garment-focus-chips"
              role="group"
              aria-label="Prenda activa para talla"
            >
              {clothingLines.map((line) => {
                const p = productById(line.productId);
                return (
                  <button
                    key={line.productId}
                    type="button"
                    aria-pressed={current?.id === line.productId}
                    onClick={() => setSelected(line.productId)}
                  >
                    Talla de {p?.name}
                  </button>
                );
              })}
            </div>
          )}

          {current && variant && !isAccessory(current.cut) && (
            <div className="active-garment-size">
              <label>
                Talla ({current.name})
                <select
                  aria-label="Talla"
                  value={variant.id}
                  onChange={(event) => {
                    const variantId = event.currentTarget.value;
                    setSampleSkirt(false);
                    setLines((prev) =>
                      prev.map((item) =>
                        item.productId === current.id ? { ...item, variantId } : item,
                      ),
                    );
                  }}
                >
                  {variants.map(({ variant: v, units: u }) => (
                    <option key={v.id} value={v.id}>
                      {v.size}
                      {u ? '' : ' · Sin disponibilidad'}
                    </option>
                  ))}
                </select>
              </label>
              <p className={'availability' + (units ? ' positive' : '')} role="status">
                <span /> {availability} · {modeLabel(mode)} · {dayLabel(date)}
              </p>
              {front && (
                <a className="text-link fitting-preview-link" href="#vista-probador">
                  Ir a generar foto
                </a>
              )}
              <FittingReport
                product={current}
                variant={variant}
                body={body}
                recommendation={rec}
                withPhoto={withPhoto}
              />
            </div>
          )}

          {/* Apartado 2: Zona separada para Aretes y Accesorios organizados por zona y lado */}
          <div className="accessories-zone" role="region" aria-label="Zona de aretes y accesorios">
            <div className="subheading">
              <Sparkles size={17} aria-hidden="true" />
              <h3>Aretes y accesorios</h3>
            </div>
            <p className="muted small">
              Zona independiente por lado: se conservan al cambiar de vestido, traje o prendas sueltas.
            </p>

            <div className="accessories-grid">
              <div className="accessory-slot">
                <label>
                  Aretes
                  <select
                    aria-label="Aretes"
                    value={activeEarLine?.productId ?? ''}
                    onChange={(e) => applyCompartmentChoice(earCuts, e.currentTarget.value)}
                  >
                    <option value="">Sin aretes</option>
                    {earItems.map(({ product, available }) => (
                      <option value={product.id} key={product.id}>
                        {product.name}
                        {available ? '' : ' · Sin disponibilidad'}
                      </option>
                    ))}
                  </select>
                </label>
                {activeEarLine && (
                  <label className="accessory-side-select">
                    Lado
                    <select
                      aria-label="Lado de aretes"
                      value={accessorySides.jewelry ?? 'both'}
                      onChange={(e) => updateSide(earCuts, e.currentTarget.value as AccessorySide)}
                    >
                      <option value="both">Ambos lados</option>
                      <option value="left">Lado izquierdo</option>
                      <option value="right">Lado derecho</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="accessory-slot">
                <label>
                  Cuello (collares y pajaritas)
                  <select
                    aria-label="Cuello (collares y pajaritas)"
                    value={activeNeckLine?.productId ?? ''}
                    onChange={(e) => applyCompartmentChoice(neckCuts, e.currentTarget.value)}
                  >
                    <option value="">Sin collar ni pajarita</option>
                    {neckItems.map(({ product, available }) => (
                      <option value={product.id} key={product.id}>
                        {product.name}
                        {available ? '' : ' · Sin disponibilidad'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="accessory-slot">
                <label>
                  Muñeca y puños
                  <select
                    aria-label="Muñeca y puños"
                    value={activeWristLine?.productId ?? ''}
                    onChange={(e) => applyCompartmentChoice(wristCuts, e.currentTarget.value)}
                  >
                    <option value="">Sin pulsera ni gemelos</option>
                    {wristItems.map(({ product, available }) => (
                      <option value={product.id} key={product.id}>
                        {product.name}
                        {available ? '' : ' · Sin disponibilidad'}
                      </option>
                    ))}
                  </select>
                </label>
                {activeWristLine && (
                  <label className="accessory-side-select">
                    Lado
                    <select
                      aria-label="Lado de muñeca"
                      value={
                        accessorySides[
                          (productById(activeWristLine.productId)?.cut as AccessoryCut) ?? 'bracelet'
                        ] ?? 'left'
                      }
                      onChange={(e) => updateSide(wristCuts, e.currentTarget.value as AccessorySide)}
                    >
                      <option value="left">Lado izquierdo</option>
                      <option value="right">Lado derecho</option>
                      <option value="both">Ambos lados</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="accessory-slot">
                <label>
                  Carteras y bolsos
                  <select
                    aria-label="Carteras y bolsos"
                    value={activeBagLine?.productId ?? ''}
                    onChange={(e) => applyCompartmentChoice(bagCuts, e.currentTarget.value)}
                  >
                    <option value="">Sin cartera ni bolso</option>
                    {bagItems.map(({ product, available }) => (
                      <option value={product.id} key={product.id}>
                        {product.name}
                        {available ? '' : ' · Sin disponibilidad'}
                      </option>
                    ))}
                  </select>
                </label>
                {activeBagLine && (
                  <label className="accessory-side-select">
                    Lado
                    <select
                      aria-label="Lado del bolso"
                      value={accessorySides.bag ?? 'right'}
                      onChange={(e) => updateSide(bagCuts, e.currentTarget.value as AccessorySide)}
                    >
                      <option value="right">Mano derecha</option>
                      <option value="left">Mano izquierda</option>
                    </select>
                  </label>
                )}
              </div>
            </div>
          </div>

          <div className="fit-report">
            <div className="subheading">
              <h3>Tu selección</h3>
              <button
                type="button"
                className="icon-button"
                aria-label="Empezar de nuevo"
                onClick={() => {
                  setLines([]);
                  setTint('');
                  setSelected('');
                  setSampleSkirt(false);
                }}
              >
                <RotateCcw size={16} />
              </button>
            </div>
            {!lines.length && <p className="muted">Elige prendas o accesorios en los apartados.</p>}
            <ul>
              {lines.map((line) => {
                const p = products.find((x) => x.id === line.productId);
                return (
                  <li key={line.productId}>
                    <div>
                      {p?.name}{' '}
                      <small>
                        {p?.variants.find((x) => x.id === line.variantId)?.size} · {modeLabel(line.mode)}{' '}
                        · {stock(line) ? 'Disponible' : 'Sin disponibilidad'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'Quitar ' + p?.name}
                      onClick={() => {
                        setLines((x) => x.filter((y) => y.productId !== line.productId));
                        if (selected === line.productId) setSelected('');
                      }}
                    >
                      <X size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!!lines.length && (
              <>
                <p className="total-line">
                  Total ilustrativo <strong>{money(totalFor(state, lines))}</strong>
                </p>
                <label>
                  Nombre del look
                  <input value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={70} />
                </label>
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button outline"
                    onClick={() =>
                      check(() => {
                        void run((s, a) => {
                          owns(a, a.id);
                          if (!name.trim()) throw new Error('Escribe un nombre para el look.');
                          s.customers[a.id]!.looks.unshift({
                            id: uniqueId('LOOK'),
                            name: name.trim(),
                            lines,
                            date,
                          });
                        }, 'Look guardado en tu armario.');
                      })
                    }
                  >
                    <Save size={15} /> Guardar look
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={!allAvailable}
                    onClick={() =>
                      check(() => {
                        void run((s, a) => addLines(s, a, lines), 'Look añadido al carrito.').then(
                          (ok) => {
                            if (ok) navigate('/carrito?date=' + date);
                          },
                        );
                      })
                    }
                  >
                    <ShoppingBag size={15} /> Añadir al carrito
                  </button>
                  <Link className="text-link" to={'/citas?' + locationParams.toString()}>
                    <CalendarDays size={17} /> Agendar prueba
                  </Link>
                </div>
              </>
            )}
          </div>
          {!!customer.looks.length && (
            <label>
              Comparar con un look guardado
              <select value={compare} onChange={(e) => setCompare(e.currentTarget.value)}>
                <option value="">Elegir look</option>
                {customer.looks.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {compareLook && (
            <div>
              <p>
                {compareLook.lines
                  .map((l) => products.find((p) => p.id === l.productId)?.name)
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <strong>{money(totalFor(state, compareLook.lines))}</strong>
              <p>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setLines(
                      compareLook.lines.reduce<Line[]>(
                        (items, line) => addToLook(products, items, line),
                        [],
                      ),
                    );
                    setSelected(compareLook.lines[0]?.productId ?? '');
                    setSampleSkirt(false);
                    if (compareLook.lines[0]) setMode(compareLook.lines[0].mode);
                    setCategory('');
                    setSize('');
                    if (compareLook.date) setDate(compareLook.date);
                  }}
                >
                  Cargar esta alternativa
                </button>
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
