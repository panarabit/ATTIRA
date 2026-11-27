import { Check } from 'lucide-react';
import { fit, recommend, zoneNames } from '../../domain/rules';
import type { Body, Product, Variant } from '../../domain/types';

export function FittingReport({
  product,
  variant,
  body,
  recommendation,
  withPhoto,
}: {
  product: Product;
  variant: Variant;
  body?: Body;
  recommendation: ReturnType<typeof recommend>;
  withPhoto: boolean;
}) {
  const selectedFit = fit(product, variant, body);
  const evidence = recommendation?.rows.filter((row) => row.gap !== undefined);
  const selectedEvidence = selectedFit.rows.filter((row) => row.gap !== undefined);
  const activePreference = body?.preference ?? 'Regular';
  return (
    <div className="fit-report">
      <div className="subheading">
        <h3>Recomendación de talla</h3>
        <span className="status-label">Ajuste: {activePreference}</span>
      </div>
      <p role="status" className={recommendation ? undefined : 'muted'}>
        {recommendation ? (
          <>
            <Check size={15} aria-hidden="true" /> Talla orientativa{' '}
            <strong>{recommendation.variant.size}</strong>
          </>
        ) : selectedFit.rows.length === 0 ? (
          'Accesorio de talla única.'
        ) : withPhoto && !body ? (
          'Confirma tus medidas para calcular la talla.'
        ) : (
          'Completa las medidas para comparar holguras.'
        )}
      </p>
      {recommendation && evidence && (
        <>
          <ul aria-label="Medidas que respaldan la talla recomendada">
            {evidence.map(({ zone, gap, status }) => (
              <li key={zone}>
                <span>{zoneNames[zone]}</span>
                <span className="fit-numbers">
                  Tú {body?.measures[zone]} cm · Prenda {recommendation.variant.measures[zone]} cm
                  <small>
                    {gap! > 0 ? '+' : ''}
                    {gap} cm · {status}
                  </small>
                </span>
              </li>
            ))}
          </ul>
          {evidence.length < recommendation.rows.length && (
            <p className="muted">La talla se calculó con las medidas comparables disponibles.</p>
          )}
        </>
      )}
      {recommendation && recommendation.variant.id !== variant.id && !!selectedEvidence.length && (
        <details>
          <summary>Holgura de la talla {variant.size} seleccionada</summary>
          <ul>
            {selectedEvidence.map(({ zone, gap, status }) => (
              <li key={zone}>
                {zoneNames[zone]}
                <strong>
                  {gap! > 0 ? '+' : ''}
                  {gap} cm · {status}
                </strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
