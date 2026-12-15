import { useId, useState } from 'react';
import Select from 'react-select';
import type { SelectOption } from '../../../components/AdaptiveSelect';
import { customStyles } from '../../../utils/customStyles';

export default function PickerField({ label, options, value, defaultValue = '', onChange, name, hideLabel = false }: {
  label: string; options: SelectOption[]; value?: string; defaultValue?: string;
  onChange?: (value: string) => void; name?: string; hideLabel?: boolean;
}) {
  const id = useId();
  const [selection, setSelection] = useState(defaultValue);
  const selected = value ?? selection;
  return <div className="ctq-tournaments-picker">
    {!hideLabel && <label htmlFor={id}>{label}</label>}
    <Select<SelectOption, false> inputId={id} instanceId={id} aria-label={hideLabel ? label : undefined} options={options}
      value={options.find(option => option.value === selected) ?? (selected ? { value: selected, label: selected } : null)}
      onChange={option => { if (option) { setSelection(option.value); onChange?.(option.value); } }}
      placeholder="Seleccionar" noOptionsMessage={() => 'Sin opciones'} classNamePrefix="react-select"
      menuPortalTarget={document.body} menuPosition="fixed" menuPlacement="auto" maxMenuHeight={240} styles={customStyles} />
    {name && <input type="hidden" name={name} value={selected} />}
  </div>;
}

