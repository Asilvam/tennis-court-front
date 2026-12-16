import PickerField from './PickerField';
import type { TeamComposition } from '../types';
import { memberCategories } from '../domain/teamComposition';

export default function TeamCompositionFields({ value, onChange, rosterSize }: {
  value: TeamComposition; onChange: (value: TeamComposition) => void; rosterSize: number;
}) {
  const quotas = value.quotas ?? [];
  return <section>
    <h3>Composición de equipos</h3>
    <PickerField label="Composición" value={value.mode} options={[
      { value: 'SINGLE', label: 'Misma categoría' }, { value: 'MIXED', label: 'Mixta' }, { value: 'QUOTA', label: 'Por cupos' },
    ]} onChange={mode => onChange({ ...value, mode: mode as TeamComposition['mode'], quotas: undefined })} />
    <div className="ctq-tournaments-fields">
      {memberCategories.map(category => <div key={category}>
        <label><input type="checkbox" checked={value.allowedCategories.includes(category)} onChange={event => {
          const allowedCategories = event.target.checked ? [...value.allowedCategories, category] : value.allowedCategories.filter(item => item !== category);
          onChange({ ...value, allowedCategories, quotas: value.mode === 'QUOTA' ? quotas.filter(item => allowedCategories.includes(item.category)) : undefined });
        }} /> {category}</label>
        {value.mode === 'QUOTA' && value.allowedCategories.includes(category) && <label>Cupos
          <input type="number" min="1" max={rosterSize} required value={quotas.find(item => item.category === category)?.count ?? ''} onChange={event => onChange({ ...value, quotas: [...quotas.filter(item => item.category !== category), { category, count: Number(event.target.value) }] })} />
        </label>}
      </div>)}
    </div>
    {value.mode === 'QUOTA' && <p role="status">Cupos asignados: {quotas.reduce((sum, item) => sum + item.count, 0)} de {rosterSize}</p>}
  </section>;
}
