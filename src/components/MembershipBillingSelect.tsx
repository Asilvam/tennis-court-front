import { useId } from 'react';
import Select from 'react-select';
import '../styles/MembershipBillingSelect.css';

interface BillingOption {
  value: string;
  label: string;
}

export function MembershipBillingSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  inputId,
  errorId,
  maxMenuHeight = 240,
}: {
  label: string;
  value: string;
  options: BillingOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  inputId?: string;
  errorId?: string;
  maxMenuHeight?: number;
}) {
  const fallbackId = useId();
  const id = inputId ?? fallbackId;
  return (
    <div className="ap-field">
      <label htmlFor={id}>{label}</label>
      <Select<BillingOption>
        inputId={id}
        aria-invalid={errorId ? true : undefined}
        aria-errormessage={errorId}
        className="ap-select"
        classNamePrefix="ap-select"
        unstyled
        isSearchable={false}
        isDisabled={disabled}
        options={options}
        value={options.find((option) => option.value === value) || null}
        onChange={(option) => {
          if (option) onChange(option.value);
        }}
        menuPortalTarget={document.body}
        menuPosition="fixed"
        menuPlacement="auto"
        menuShouldScrollIntoView={false}
        maxMenuHeight={maxMenuHeight}
        noOptionsMessage={() => 'Sin opciones'}
      />
    </div>
  );
}
