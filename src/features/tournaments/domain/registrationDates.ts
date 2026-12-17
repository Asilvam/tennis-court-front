// The date picker stores calendar dates as YYYY-MM-DD (MongoDB serializes them
// at UTC midnight). Interpret these dates in the club's zone, not as instants.
export function todayInChile(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function calendarRegistrationDate(value?: string): string | undefined {
  if (!value) return undefined;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return undefined;
  const iso = instant.toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0,10) : undefined;
}
export function registrationStarted(value: string, now = Date.now()) {
  const day = calendarRegistrationDate(value);
  return day ? todayInChile(new Date(now)) >= day : now >= Date.parse(value);
}
export function registrationEnded(value: string, now = Date.now()) {
  const day = calendarRegistrationDate(value);
  // The selected closing date is inclusive; close at the next local midnight.
  return day ? todayInChile(new Date(now)) > day : now >= Date.parse(value);
}
export function registrationWindow(r: { enabled: boolean; opensAt?: string; closesAt?: string }, now = Date.now()) {
  const opens = Date.parse(r.opensAt ?? ''), closes = Date.parse(r.closesAt ?? '');
  if (!r.enabled || !r.opensAt || !r.closesAt || !Number.isFinite(opens) || !Number.isFinite(closes) || opens >= closes)
    return 'CLOSED';
  if (!registrationStarted(r.opensAt, now)) return 'UPCOMING';
  return registrationEnded(r.closesAt, now) ? 'CLOSED' : 'OPEN';
}
export function localDateTimeLabel(value?: string) {
  if (!value) return 'Sin definir';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Sin definir';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('es-CL', {
    timeZone:'America/Santiago',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  }).formatToParts(date).map(part=>[part.type,part.value]));
  return `${parts.day}/${parts.month}/${parts.year}, ${parts.hour}:${parts.minute}`;
}
export function registrationDateLabel(value?: string) {
  const day = calendarRegistrationDate(value);
  return day ? day.split('-').reverse().join('/') : localDateTimeLabel(value);
}
