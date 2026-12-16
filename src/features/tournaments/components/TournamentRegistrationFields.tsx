import type { RegistrationConfig } from '../types';

export default function TournamentRegistrationFields({ value, onChange, publicTournament }: {
  value: RegistrationConfig; onChange: (value: RegistrationConfig) => void; publicTournament: boolean;
}) {
  const change = (patch: Partial<RegistrationConfig>) => onChange({ ...value, ...patch });
  return <section className="ctq-create-section" aria-labelledby="ctq-registration-heading">
    <h3 id="ctq-registration-heading">Inscripciones</h3>
    <label className="ctq-create-check"><input type="checkbox" checked={value.enabled} onChange={event => change({ enabled: event.target.checked })} /> Habilitar inscripciones</label>
    {value.enabled && <div className="ctq-tournaments-fields">
      {publicTournament && <label className="ctq-create-check"><input type="checkbox" checked={value.allowExternal} onChange={event => change({ allowExternal: event.target.checked })} /> Permitir externos</label>}
      <label>Apertura<input type="date" value={value.opensAt ?? ''} onChange={event => change({ opensAt: event.target.value || undefined })} /></label>
      <label>Cierre<input type="date" value={value.closesAt ?? ''} onChange={event => change({ closesAt: event.target.value || undefined })} /></label>
      <label>Valor por socio (CLP)<input type="number" min="0" step="1" required value={value.memberFee} onChange={event => change({ memberFee: Number(event.target.value) })} /></label>
      {value.allowExternal && <label>Valor por externo (CLP)<input type="number" min="0" step="1" required value={value.externalFee} onChange={event => change({ externalFee: Number(event.target.value) })} /></label>}
      <fieldset className="ctq-create-payment"><legend>Medios de pago</legend>
      {(['MERCADO_PAGO', 'BANK_TRANSFER'] as const).map(method => <label className="ctq-create-check" key={method}>
        <input type="checkbox" checked={value.paymentMethods.includes(method)} onChange={event => change({ paymentMethods: event.target.checked ? [...value.paymentMethods, method] : value.paymentMethods.filter(item => item !== method) })} />
        {method === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Transferencia bancaria'}
      </label>)}
      </fieldset>
    </div>}
  </section>;
}
