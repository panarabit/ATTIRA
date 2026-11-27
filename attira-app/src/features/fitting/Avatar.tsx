import type { Body, Product } from '../../domain/types';
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export function Avatar({
  body,
  products,
  shape,
  skin,
  tint,
}: {
  body?: Body;
  products: Product[];
  shape: 'soft' | 'straight';
  skin: string;
  tint: string;
}) {
  const m = body?.measures ?? {};
  const soft = shape === 'soft';
  const h = clamp(((m.height ?? 170) - 170) * 0.8, -30, 37);
  const shoulder = clamp((m.shoulder ?? (soft ? 38 : 46)) * 1.05, 30, 62);
  const chest = clamp((m.chest ?? (soft ? 91 : 100)) * 0.37, 23, 58);
  const waist = clamp((m.waist ?? (soft ? 72 : 86)) * 0.39, 19, 57);
  const hips = clamp((m.hip ?? (soft ? 99 : 93)) * 0.4, 24, 64);
  const leg = Math.max(10, hips * 0.41),
    hipY = 229 + h * 0.25,
    floor = 394 + h * 0.45;
  const torsoY = 112;
  const top =
    products.find((p) => ['dress', 'suit', 'jumpsuit'].includes(p.cut)) ??
    products.find((p) => p.cut === 'blazer') ??
    products.find((p) => p.cut === 'shirt');
  const pants = products.find((p) => p.cut === 'trousers');
  const skirtProduct = products.find((p) => p.cut === 'skirt');
  const necklace = products.find((p) => p.cut === 'necklace');
  const bracelet = products.find((p) => p.cut === 'bracelet');
  const earrings = products.find((p) => p.cut === 'jewelry');
  const bottomColor =
    pants?.hex ?? (top?.cut === 'suit' || top?.cut === 'jumpsuit' ? tint || top.hex : '#c7ac9d');
  const isDress = top?.cut === 'dress';
  const base = 150;
  const topColor = tint || top?.hex || '#c7ac9d';
  const garment =
    'M ' +
    (base - shoulder) +
    ' ' +
    torsoY +
    ' Q ' +
    (base - 44) +
    ' 137 ' +
    (base - chest) +
    ' 153 Q ' +
    (base - waist) +
    ' 183 ' +
    (base - waist) +
    ' 190 Q ' +
    (base - hips) +
    ' 214 ' +
    (base - hips) +
    ' ' +
    hipY;
  return (
    <svg
      className="avatar-svg"
      viewBox="0 0 300 435"
      role="img"
      aria-label="Avatar ilustrativo cuyas proporciones cambian con las medidas"
    >
      <path d="M34 394V147a116 116 0 0 1 232 0v247" stroke="#bea48c" strokeWidth="1" fill="none" />
      <path d="M47 394V148a103 103 0 0 1 206 0v246" stroke="#d8c4af" strokeWidth="1" fill="none" />
      <path d="M30 403h240" stroke="#bea48c" strokeWidth="1" />
      <ellipse cx="150" cy={floor + 7} rx="54" ry="8" fill="#dfcbb6" />
      <path
        d={`M ${base - shoulder + 3} 115 Q ${base - shoulder - 17} 153 ${base - shoulder - 26} 220 L ${base - shoulder - 22} 256 M ${base + shoulder - 3} 115 Q ${base + shoulder + 17} 153 ${base + shoulder + 26} 220 L ${base + shoulder + 22} 256`}
        stroke={skin}
        strokeWidth="15"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M ${base - hips} ${hipY - 8} Q ${base - hips + 2} 286 ${base - leg - 6} ${floor - 7} L ${base - 7} ${floor - 7} L ${base} 260 L ${base + 7} ${floor - 7} L ${base + leg + 6} ${floor - 7} Q ${base + hips - 2} 286 ${base + hips} ${hipY - 8} Z`}
        fill={bottomColor}
      />
      <ellipse cx={base - leg * 0.75} cy={floor - 3} rx="13" ry="6" fill={skin} />
      <ellipse cx={base + leg * 0.75} cy={floor - 3} rx="13" ry="6" fill={skin} />
      <path d="M138 83h24v34h-24z" fill={skin} />
      <ellipse cx={base} cy="65" rx="22" ry="29" fill={skin} />
      <path
        d={
          soft
            ? 'M127 76c-15-20-3-42 20-43 24-2 33 20 25 37-5-11-10-22-25-17-11 2-17 8-20 23Z'
            : 'M128 63c-5-22 6-32 23-32 19 0 25 10 21 28-8-3-8-15-17-15-8 0-16 9-27 19Z'
        }
        fill="#34251f"
      />
      {isDress ? (
        <path
          d={
            garment +
            ` Q ${base - hips - 6} 291 ${base - hips - 19} ${floor - 4} Q 150 ${floor + 11} ${base + hips + 19} ${floor - 4} Q ${base + hips + 6} 291 ${base + hips} ${hipY} Q ${base + hips} 214 ${base + waist} 190 Q ${base + waist} 175 ${base + chest} 153 Q ${base + 46} 135 ${base + shoulder} 112 L164 105 Q150 130 136 105Z`
          }
          fill={topColor}
          stroke="#492d2a"
          strokeOpacity=".28"
        />
      ) : (
        <path
          d={
            garment +
            ` Q150 ${hipY + 19} ${base + hips} ${hipY} Q ${base + hips} 214 ${base + waist} 190 Q ${base + waist} 175 ${base + chest} 153 Q ${base + 46} 135 ${base + shoulder} 112 L164 104 Q150 132 136 104Z`
          }
          fill={topColor}
        />
      )}
      {top && ['suit', 'blazer', 'shirt'].includes(top.cut) && (
        <>
          <path d="M134 104l16 65 16-65-16 12z" fill="#f6f0e6" />
          <path
            d="M134 106l-8 12 11 9-7 8 20 34 20-34-7-8 11-9-8-12"
            fill="none"
            stroke="#fff"
            strokeOpacity=".38"
          />
          <circle cx="150" cy="176" r="2" fill="#dcc5ab" />
          <circle cx="150" cy="191" r="2" fill="#dcc5ab" />
        </>
      )}
      {isDress && (
        <path
          d={`M ${base - waist} 191 Q 153 194 ${base + waist - 4} 171 M ${base - waist} 193 Q 161 219 ${base + hips} ${hipY + 27} M ${base - waist} 195 Q 143 246 ${base + hips - 6} ${floor}`}
          fill="none"
          stroke="#fff"
          strokeOpacity=".22"
        />
      )}
      {!isDress && skirtProduct && (
        <path
          d={`M${base - waist} 184 Q${base - hips} ${hipY - 8} ${base - hips - 12} ${floor - 49} Q${base} ${floor - 37} ${base + hips + 12} ${floor - 49} Q${base + hips} ${hipY - 8} ${base + waist} 184Z`}
          fill={tint || skirtProduct.hex}
        />
      )}
      {products.some((x) => x.cut === 'tie') && (
        <path d="m150 121-13-7v15l13-6 13 6v-15Z" fill="#2d2529" />
      )}
      {earrings && (
        <path d="M129 76v12m42-12v12" stroke={earrings.hex} strokeWidth="4" strokeLinecap="round" />
      )}
      {necklace && (
        <path
          d="M135 100q15 28 30 0m-15 14v4"
          stroke={necklace.hex}
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />
      )}
      {bracelet && (
        <path
          d={`M${base - shoulder - 30} 245h13`}
          stroke={bracelet.hex}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      )}
      {products.some((x) => x.cut === 'bag') && (
        <g transform={`translate(${base + shoulder + 4} 240)`}>
          <rect width="39" height="26" rx="4" fill="#ad805a" />
          <path d="m2 4 19 14 16-14" fill="none" stroke="#edcbac" />
        </g>
      )}
      {products.some((x) => x.cut === 'cufflinks') && (
        <path
          d={`M${base - shoulder - 22} 233h5M${base + shoulder + 17} 233h5`}
          stroke="#a4a29f"
          strokeWidth="4"
        />
      )}
    </svg>
  );
}
