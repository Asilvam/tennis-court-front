import { useId } from 'react';
import DatePicker from 'react-datepicker';
import { es } from 'date-fns/locale/es';
import { shift } from '@floating-ui/react';
import { DateTime } from 'luxon';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt } from '@fortawesome/free-solid-svg-icons';

export default function ScheduleDate({ label, value, min, max, disabled = false, clearable = false, onSelect }: {
  label: string; value: string; min?: string; max?: string; disabled?: boolean; clearable?: boolean; onSelect: (iso: string) => void;
}) {
  const id = useId();
  return <div className={`ctq-schedule-date${clearable ? " ctq-schedule-date-clearable" : ""}`}>
    <label htmlFor={id}>{label}</label>
    <DatePicker id={id} locale={es} dateFormat="dd-MM-yyyy" disabled={disabled}
      selected={value ? DateTime.fromISO(value).toJSDate() : null}
      minDate={min ? DateTime.fromISO(min).toJSDate() : undefined} maxDate={max ? DateTime.fromISO(max).toJSDate() : undefined}
      onChange={date => { if (date) onSelect(DateTime.fromJSDate(date).toISODate()!); else if (clearable) onSelect(''); }}
      calendarClassName="mbf-calendar" popperClassName={clearable ? "mbf-calendar-popper ctq-config-calendar-popper" : "mbf-calendar-popper"} wrapperClassName="mbf-datepicker-wrapper"
      popperPlacement="bottom-start" popperModifiers={[shift({ padding: 8, crossAxis: true })]}
      previousMonthAriaLabel="Mes anterior" nextMonthAriaLabel="Mes siguiente"
      previousMonthButtonLabel="Mes anterior" nextMonthButtonLabel="Mes siguiente"
      chooseDayAriaLabelPrefix="Elegir" disabledDayAriaLabelPrefix="No disponible"
      isClearable={clearable} ariaLabelClose="Limpiar fecha" placeholderText="dd-mm-aaaa" showIcon icon={<FontAwesomeIcon icon={faCalendarAlt} />} toggleCalendarOnIconClick />
  </div>;
}
