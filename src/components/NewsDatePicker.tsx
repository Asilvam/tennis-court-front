import DatePicker from 'react-datepicker';
import { shift } from '@floating-ui/react';
import { es } from 'date-fns/locale/es';
import { DateTime } from 'luxon';
import { MdCalendarToday } from 'react-icons/md';
import 'react-datepicker/dist/react-datepicker.css';
import '../styles/MultipleBookingForm.css';

interface Props {
    id: string;
    label: string;
    value: string;
    min: string;
    today: string;
    error?: string;
    disabled: boolean;
    onChange: (date: string) => void;
}

export default function NewsDatePicker({ id, label, value, min, today, error, disabled, onChange }: Props) {
    const selected = value ? DateTime.fromISO(value) : null;

    return (
        <div className="ctq-news-admin__field">
            <label id={id + '-label'} htmlFor={id}>{label}</label>
            <DatePicker
                id={id}
                selected={selected?.toJSDate()}
                minDate={DateTime.fromISO(min).toJSDate()}
                openToDate={DateTime.fromISO(value || min).toJSDate()}
                onChange={date => {
                    const iso = date && DateTime.fromJSDate(date).toISODate();
                    if (iso && iso !== value) onChange(iso);
                }}
                dateFormat="dd/MM/yyyy"
                locale={es}
                calendarStartDay={1}
                highlightDates={[DateTime.fromISO(today).toJSDate()]}
                disabled={disabled}
                preventOpenOnFocus
                popperPlacement="bottom-start"
                popperModifiers={[shift({ padding: 8, crossAxis: true })]}
                showPopperArrow={false}
                previousMonthAriaLabel="Mes anterior"
                nextMonthAriaLabel="Mes siguiente"
                previousMonthButtonLabel="Mes anterior"
                nextMonthButtonLabel="Mes siguiente"
                chooseDayAriaLabelPrefix="Elegir"
                disabledDayAriaLabelPrefix="No disponible"
                calendarClassName="mbf-calendar ctq-news-calendar"
                popperClassName="mbf-calendar-popper ctq-news-calendar-popper"
                ariaLabelledBy={id + '-label ' + id + '-value'}
                ariaInvalid={error ? 'true' : undefined}
                ariaDescribedBy={error ? id + '-error' : undefined}
                customInput={
                    <button type="button" className="ctq-news-date" aria-haspopup="dialog">
                        <span id={id + '-value'}>{selected?.toFormat('dd/MM/yyyy') ?? 'Elegir fecha'}</span>
                        <MdCalendarToday aria-hidden="true" />
                    </button>
                }
            />
            {error && <span id={id + '-error'} className="ctq-news-admin__error">{error}</span>}
        </div>
    );
}
