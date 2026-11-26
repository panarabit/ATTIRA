import type { Body, Product, Variant, Zone } from '../../domain/types';
import type { FigureBand, PhotoFigure } from './photoAnalysis';

export type PreviewGarment = { product: Product; variant: Variant };
const center = 150;
const crown = 31;
const floor = 397;
const scale = floor - crown;
const fabricEdge = '#392b29';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const halfway = (a: number, b: number, part: number) => a + (b - a) * part;
const band = ({ at, width }: FigureBand) => ({ y: crown + at * scale, half: (width * scale) / 2 });

function layout(figure: PhotoFigure) {
  const shoulder = band(figure.shoulder);
  const chest = band(figure.chest);
  const waist = band(figure.waist);
  const hip = band(figure.hip);
  const knee = band(figure.knee);
  const headWidth = clamp(figure.head.width * scale, 28, 59);
  const headHeight = clamp(figure.head.at * scale, 32, shoulder.y - crown - 8);
  const ankle = crown + figure.ankle * scale;
  const kneeOffset = Math.max(11, hip.half * 0.53);
  const ankleOffset = kneeOffset + 2;
  const armStart = shoulder.half - 2;
  const elbow = {
    x: Math.max(armStart + 11, waist.half + 15, chest.half + 10),
    y: shoulder.y + clamp(figure.upperArm, 0.1, 0.22) * scale,
  };
  const wrist = {
    x: Math.max(elbow.x + 4, hip.half + 14),
    y: elbow.y + clamp(figure.lowerArm, 0.085, 0.22) * scale,
  };
  return {
    shoulder,
    chest,
    waist,
    hip,
    knee,
    headWidth,
    headHeight,
    ankle,
    kneeOffset,
    ankleOffset,
    armStart,
    elbow,
    wrist,
    crotch: halfway(hip.y, knee.y, 0.29),
  };
}
type FigureLayout = ReturnType<typeof layout>;

function sizeOffset({ product, variant }: PreviewGarment, zone: Zone, body?: Body) {
  const size = variant.measures[zone];
  if (size === undefined) return 0;
  const range = product.variants.flatMap((item) => item.measures[zone] ?? []).sort((a, b) => a - b);
  const reference = body?.measures[zone] ?? range[Math.floor((range.length - 1) / 2)] ?? size;
  const pixelsPerCm = scale / (body?.measures.height ?? 170);
  const factor =
    zone === 'sleeve' || zone === 'inseam' ? 1 : zone === 'shoulder' ? 0.5 : 1 / (2 * Math.PI);
  return clamp((size - reference) * pixelsPerCm * factor, -7, 11);
}

function bodyOutline({ shoulder, chest, waist, hip, headWidth }: FigureLayout) {
  const neck = headWidth * 0.26;
  return `M${center - neck} ${shoulder.y - 14}
    Q${center - shoulder.half} ${shoulder.y - 8} ${center - shoulder.half} ${shoulder.y}
    Q${center - chest.half} ${chest.y - 11} ${center - chest.half} ${chest.y}
    Q${center - waist.half} ${waist.y - 9} ${center - waist.half} ${waist.y}
    Q${center - hip.half} ${hip.y - 16} ${center - hip.half} ${hip.y}
    Q${center} ${hip.y + 17} ${center + hip.half} ${hip.y}
    Q${center + hip.half} ${hip.y - 16} ${center + waist.half} ${waist.y}
    Q${center + waist.half} ${waist.y - 9} ${center + chest.half} ${chest.y}
    Q${center + chest.half} ${chest.y - 11} ${center + shoulder.half} ${shoulder.y}
    Q${center + shoulder.half} ${shoulder.y - 8} ${center + neck} ${shoulder.y - 14} Z`;
}

function legs(
  frame: FigureLayout,
  {
    top,
    halfTop,
    halfHip,
    halfHem,
    hem,
    ease,
  }: {
    top: number;
    halfTop: number;
    halfHip: number;
    halfHem: number;
    hem: number;
    ease: number;
  },
) {
  const { hip, crotch, knee, kneeOffset, ankleOffset } = frame;
  const outerKnee = kneeOffset + knee.half + ease;
  const innerKnee = Math.max(2, kneeOffset - knee.half - ease * 0.45);
  return `M${center - halfTop} ${top}
    Q${center - halfHip} ${hip.y - 6} ${center - halfHip} ${hip.y}
    Q${center - halfHip + 2} ${crotch} ${center - outerKnee} ${knee.y}
    L${center - ankleOffset - halfHem} ${hem} H${center - ankleOffset + halfHem}
    L${center - innerKnee} ${knee.y} L${center} ${crotch}
    L${center + innerKnee} ${knee.y} L${center + ankleOffset - halfHem} ${hem}
    H${center + ankleOffset + halfHem} L${center + outerKnee} ${knee.y}
    Q${center + halfHip - 2} ${crotch} ${center + halfHip} ${hip.y}
    Q${center + halfHip} ${hip.y - 6} ${center + halfTop} ${top} Z`;
}

function armPath(frame: FigureLayout, length: number) {
  const { shoulder, armStart, elbow, wrist } = frame;
  const at = (direction: number, offset: number) => center + direction * offset;
  return [-1, 1]
    .map((direction) => {
      const endX = at(direction, halfway(elbow.x, wrist.x, length));
      const endY = halfway(elbow.y, wrist.y, length);
      return `M${at(direction, armStart)} ${shoulder.y + 4}
      Q${at(direction, elbow.x)} ${elbow.y - 12} ${endX} ${endY}`;
    })
    .join(' ');
}

const dressDesign: Record<
  string,
  { neck: 'cowl' | 'square' | 'sweetheart' | 'v' | 'one'; hem: number; flare: number }
> = {
  'vestido-amatista': { neck: 'cowl', hem: 0.98, flare: 14 },
  'vestido-esmeralda': { neck: 'cowl', hem: 0.98, flare: 11 },
  'vestido-nocturno': { neck: 'sweetheart', hem: 0.99, flare: 31 },
  'midi-perla': { neck: 'cowl', hem: 0.82, flare: 9 },
  'midi-rosa': { neck: 'square', hem: 0.77, flare: 19 },
  'vestido-iris': { neck: 'one', hem: 0.98, flare: 13 },
  'vestido-alba': { neck: 'v', hem: 0.82, flare: 21 },
  'midi-azul': { neck: 'square', hem: 0.84, flare: 23 },
  'vestido-ciruela': { neck: 'cowl', hem: 0.98, flare: 22 },
  'vestido-olivo': { neck: 'v', hem: 0.87, flare: 12 },
};
function Dress({
  frame,
  garment,
  body,
  color,
}: {
  frame: FigureLayout;
  garment: PreviewGarment;
  body?: Body;
  color: string;
}) {
  const { shoulder, chest, waist, hip, headWidth } = frame;
  const { neck, hem, flare } = dressDesign[garment.product.id] ?? { neck: 'v', hem: 0.95, flare: 16 };
  const at = (zone: 'shoulder' | 'chest' | 'waist' | 'hip') =>
    frame[zone].half + sizeOffset(garment, zone, body) + 2;
  const strap = at('shoulder') * 0.83;
  const inner = headWidth * 0.34;
  const hemY = crown + hem * scale;
  const hemWidth = at('hip') + flare;
  const ends = [center - hemWidth, center + hemWidth];
  const necklines = {
    cowl: `L${center + inner} ${shoulder.y} Q${center} ${chest.y + 7} ${center - inner} ${shoulder.y} Z`,
    square: `H${center + strap - 9} V${chest.y - 6} H${center - strap + 9} V${shoulder.y - 2} Z`,
    sweetheart: `H${center + strap - 6} V${chest.y - 7} Q${center + inner} ${chest.y - 18} ${center} ${chest.y + 1} Q${center - inner} ${chest.y - 18} ${center - strap + 6} ${chest.y - 7} V${shoulder.y - 2} Z`,
    v: `H${center + inner} L${center} ${chest.y + 10} L${center - inner} ${shoulder.y - 2} Z`,
    one: `L${center - at('chest')} ${chest.y + 2} Z`,
  };
  const startY = neck === 'one' ? chest.y + 2 : shoulder.y - 2;
  return (
    <g fill={color} stroke={fabricEdge} strokeOpacity=".26">
      {neck === 'v' && (
        <path
          d={armPath(frame, garment.product.id === 'vestido-olivo' ? 0.7 : -0.35)}
          stroke={color}
          strokeWidth={21}
          fill="none"
        />
      )}
      <path
        d={`M${center - strap} ${startY}
          Q${center - at('chest')} ${chest.y - 9} ${center - at('chest')} ${chest.y}
          Q${center - at('waist')} ${waist.y - 10} ${center - at('waist')} ${waist.y}
          Q${center - at('hip')} ${hip.y - 15} ${center - at('hip')} ${hip.y}
          Q${center - at('hip')} ${halfway(hip.y, hemY, 0.55)} ${ends[0]} ${hemY}
          Q${center} ${hemY + 10} ${ends[1]} ${hemY}
          Q${center + at('hip')} ${halfway(hip.y, hemY, 0.55)} ${center + at('hip')} ${hip.y}
          Q${center + at('hip')} ${hip.y - 15} ${center + at('waist')} ${waist.y}
          Q${center + at('waist')} ${waist.y - 10} ${center + at('chest')} ${chest.y}
          Q${center + at('chest')} ${chest.y - 9} ${center + strap} ${shoulder.y - 2}
          ${necklines[neck]}`}
      />
      <path
        d={`M${center - at('waist') + 2} ${waist.y} Q${center} ${waist.y + 6} ${center + at('waist') - 2} ${waist.y}
          M${center - at('waist') / 2} ${waist.y + 5} Q${center - at('hip') / 2} ${hip.y + 20} ${center - hemWidth * 0.64} ${hemY}
          M${center + at('waist') / 3} ${waist.y + 5} Q${center + at('hip') / 2} ${hip.y + 20} ${center + hemWidth * 0.66} ${hemY}`}
        fill="none"
        stroke="#fff5e8"
        strokeOpacity=".33"
      />
    </g>
  );
}

function TailoredTop({
  frame,
  garment,
  body,
  color,
  under,
}: {
  frame: FigureLayout;
  garment: PreviewGarment;
  body?: Body;
  color: string;
  under?: string;
}) {
  const { shoulder, chest, waist, hip, headWidth } = frame;
  const { cut, subcategory } = garment.product;
  const halter = cut === 'jumpsuit';
  const jacket = cut === 'suit' || cut === 'blazer';
  const neck = headWidth * 0.29;
  const shoulderHalf = halter ? neck : shoulder.half + sizeOffset(garment, 'shoulder', body) + 4;
  const chestHalf = chest.half + sizeOffset(garment, 'chest', body) + 4;
  const waistHalf = waist.half + sizeOffset(garment, 'waist', body) + 4;
  const bottom = halter ? waist.y + 9 : hip.y + (jacket ? 13 : -3);
  const hem = halter ? waistHalf : hip.half + 3;
  const collarY = shoulder.y - 10;
  return (
    <g fill={color} stroke={fabricEdge} strokeOpacity=".29">
      {!halter && (
        <path
          d={armPath(frame, 1 + sizeOffset(garment, 'sleeve', body) / (frame.wrist.y - frame.elbow.y))}
          stroke={color}
          strokeOpacity="1"
          strokeWidth={jacket ? 23 : 20}
          fill="none"
        />
      )}
      <path
        d={`M${center - neck} ${collarY} L${center - shoulderHalf} ${shoulder.y}
          Q${center - chestHalf} ${chest.y - 4} ${center - chestHalf} ${chest.y}
          Q${center - waistHalf} ${waist.y - 7} ${center - waistHalf} ${waist.y}
          Q${center - hem} ${bottom - 12} ${center - hem} ${bottom}
          Q${center} ${bottom + 11} ${center + hem} ${bottom}
          Q${center + hem} ${bottom - 12} ${center + waistHalf} ${waist.y}
          Q${center + waistHalf} ${waist.y - 7} ${center + chestHalf} ${chest.y}
          Q${center + chestHalf} ${chest.y - 4} ${center + shoulderHalf} ${shoulder.y}
          L${center + neck} ${collarY} Q${center} ${collarY + 8} ${center - neck} ${collarY} Z`}
      />
      {jacket ? (
        <>
          <path
            d={`M${center - neck} ${collarY}
              Q${center} ${collarY + 16} ${center + neck} ${collarY}
              L${center} ${waist.y - 4} Z`}
            fill={under ?? '#f2e8da'}
          />
          <path
            d={`M${center - neck} ${collarY} l-11 14 8 6 -5 7 L${center} ${waist.y - 4}
              M${center + neck} ${collarY} l11 14 -8 6 5 7 L${center} ${waist.y - 4}
              V${bottom + 2} M${center + chestHalf * 0.45} ${chest.y} h${chestHalf * 0.38}`}
            fill="none"
            stroke="#fff3de"
            strokeOpacity=".48"
          />
          {subcategory === 'Esmoquin' && <Bow y={shoulder.y + 6} fill="#2f2729" />}
        </>
      ) : (
        <path
          d={
            halter
              ? `M${center - waistHalf} ${waist.y} Q${center} ${waist.y + 4} ${center + waistHalf} ${waist.y}`
              : `M${center - neck} ${collarY} l7 18 6 -7 7 7 7 -18 M${center} ${shoulder.y + 4} V${bottom}`
          }
          fill="none"
          stroke="#fff3de"
          strokeOpacity=".46"
        />
      )}
    </g>
  );
}

function Bow({ y, fill }: { y: number; fill: string }) {
  return <path d={`M${center} ${y} l-10 -5 v12 l10 -5 10 5 v-12 Z`} fill={fill} />;
}

export function PhotoAvatar({
  figure,
  items,
  body,
}: {
  figure: PhotoFigure;
  items: PreviewGarment[];
  body?: Body;
}) {
  const frame = layout(figure);
  const { ankle, ankleOffset, hip, knee, headHeight, headWidth, shoulder, waist, wrist } = frame;
  const dress = items.find(({ product }) => product.cut === 'dress');
  const jacket = items.find(({ product }) => product.cut === 'suit' || product.cut === 'blazer');
  const shirt = items.find(({ product }) => product.cut === 'shirt');
  const jumpsuit = items.find(({ product }) => product.cut === 'jumpsuit');
  const top = jacket ?? jumpsuit ?? shirt;
  const pants =
    items.find(({ product }) => product.cut === 'trousers') ??
    jumpsuit ??
    (jacket?.product.cut === 'suit' ? jacket : undefined);
  const legColor = pants?.product.hex ?? '#ab8f7d';
  const figureColor = '#ab8f7d';
  const baseLegs = legs(frame, {
    top: hip.y - 8,
    halfTop: hip.half - 1,
    halfHip: hip.half,
    halfHem: Math.min(knee.half, 8),
    hem: ankle + 6,
    ease: 0,
  });
  return (
    <svg
      className="avatar-svg"
      viewBox="0 0 300 435"
      role="img"
      aria-label="Recreación visual a partir de tu foto"
    >
      <path
        d="M28 404V153a122 122 0 0 1 244 0v251 M42 404V153a108 108 0 0 1 216 0v251 M24 405h252"
        fill="none"
        stroke="#ccb59e"
      />
      <ellipse cx={center} cy={floor + 6} rx="51" ry="6" fill="#d9c3ae" />
      <g fill={figureColor} data-figure="photo">
        <path d={baseLegs} />
        {[-1, 1].map((direction) => (
          <ellipse key={direction} cx={center + direction * ankleOffset} cy={floor - 5} rx="10" ry="5" />
        ))}
        <path
          d={armPath(frame, 1)}
          stroke={figureColor}
          strokeWidth="16"
          strokeLinecap="round"
          fill="none"
        />
        {[-1, 1].map((direction) => (
          <ellipse key={direction} cx={center + direction * wrist.x} cy={wrist.y + 7} rx="6" ry="10" />
        ))}
        <path d={bodyOutline(frame)} />
        <ellipse cx={center} cy={crown + headHeight / 2} rx={headWidth / 2} ry={headHeight / 2} />
        <path
          d={`M${center - headWidth * 0.2} ${crown + headHeight - 5} h${headWidth * 0.4} v${shoulder.y - crown - headHeight + 6} h-${headWidth * 0.4} Z`}
        />
      </g>
      {pants && !dress && (
        <path
          d={legs(frame, {
            top: waist.y - 1,
            halfTop: waist.half + 3 + sizeOffset(pants, 'waist', body),
            halfHip: hip.half + 3 + sizeOffset(pants, 'hip', body),
            halfHem: Math.min(knee.half + (jumpsuit ? 3 : 0), ankleOffset - 2),
            hem: clamp(ankle + sizeOffset(pants, 'inseam', body), knee.y + 28, floor - 3),
            ease: jumpsuit ? 5 : 2,
          })}
          fill={legColor}
          stroke={fabricEdge}
          strokeOpacity=".28"
          data-variant={pants.variant.id}
        />
      )}
      {dress && (
        <g data-variant={dress.variant.id}>
          <Dress frame={frame} garment={dress} body={body} color={dress.product.hex} />
        </g>
      )}
      {top && !dress && (
        <g data-variant={top.variant.id}>
          <TailoredTop
            frame={frame}
            garment={top}
            body={body}
            color={top.product.hex}
            under={shirt?.product.hex}
          />
        </g>
      )}
      {items.map(({ product, variant }) => {
        const color = product.hex;
        switch (product.cut) {
          case 'tie':
            return (
              <g key={product.id} data-variant={variant.id}>
                <Bow y={shoulder.y + 7} fill={color} />
              </g>
            );
          case 'jewelry':
            return (
              <path
                key={product.id}
                data-variant={variant.id}
                d={`M${center - headWidth * 0.43} ${crown + headHeight - 13} v10 m${headWidth * 0.86} -10 v10`}
                stroke={color}
                strokeWidth="4"
                strokeLinecap="round"
              />
            );
          case 'bag':
            return (
              <g
                key={product.id}
                data-variant={variant.id}
                transform={`translate(${center + wrist.x - 9} ${wrist.y + 4})`}
              >
                <rect
                  width="32"
                  height="20"
                  rx="3"
                  fill={color}
                  stroke={fabricEdge}
                  strokeOpacity=".3"
                />
                <path d="m2 3 14 8 14-8" fill="none" stroke="#50382d" strokeOpacity=".43" />
              </g>
            );
          case 'cufflinks':
            return (
              <path
                key={product.id}
                data-variant={variant.id}
                d={`M${center - wrist.x} ${wrist.y - 5}h5 m${wrist.x * 2 - 10} 0h5`}
                stroke={color}
                strokeWidth="4"
              />
            );
          default:
            return null;
        }
      })}
    </svg>
  );
}
