import DatePicker from 'react-datepicker';
import { shift } from '@floating-ui/react';
import { es } from 'date-fns/locale/es';
import { DateTime } from 'luxon';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCalendarAlt } from '@fortawesome/free-solid-svg-icons';
import 'react-datepicker/dist/react-datepicker.css';
import '../styles/MultipleBookingForm.css';

interface Props {
    value: string;
    min: string;
    max: string;
    onChange: (date: string) => void;
}

export default function ReservationCalendar({ value, min, max, onChange }: Props) {
    const selected = DateTime.fromISO(value);
    const label = selected.toFormat('dd-MM-yyyy');
    return <DatePicker
        selected={selected.toJSDate()}
        minDate={DateTime.fromISO(min).toJSDate()}
        maxDate={DateTime.fromISO(max).toJSDate()}
        onChange={date => {
            const iso = date && DateTime.fromJSDate(date).toISODate();
            if (iso && iso !== value) onChange(iso);
        }}
        locale={es}
        calendarStartDay={1}
        preventOpenOnFocus
        popperPlacement="bottom-end"
        popperModifiers={[shift({ padding: 8, crossAxis: true })]}
        showPopperArrow={false}
        previousMonthAriaLabel="Mes anterior"
        nextMonthAriaLabel="Mes siguiente"
        previousMonthButtonLabel="Mes anterior"
        nextMonthButtonLabel="Mes siguiente"
        chooseDayAriaLabelPrefix="Elegir"
        disabledDayAriaLabelPrefix="No disponible"
        calendarClassName="mbf-calendar reservation-calendar"
        popperClassName="mbf-calendar-popper"
        customInput={<button type="button" className="reservation-date" aria-label={'Elegir fecha: ' + label}>
            {label}<FontAwesomeIcon icon={faCalendarAlt} />
        </button>}
    />;
}
