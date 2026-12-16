import { fixture, type Format, type Player } from './tournamentDraw';
import { validateQualifiers, extraPlaces } from './roundRobin';

export function groupOptions(count: number): number[] {
  if (!Number.isInteger(count) || count < 2 || count > 64) return [];
  return Array.from({ length: Math.floor(count / 2) }, (_, index) => index + 1)
    .filter(groups => count % groups === 0);
}

export function configureSport(format: Format, count: number, groups = 1, qualifiers = 0, bestNext = false) {
  if (!Number.isInteger(count) || count < 2 || count > 64)
    throw Error('La nómina debe contener entre 2 y 64 inscripciones confirmadas.');
  if (format === 'elimination') {
    const size = 2 ** Math.ceil(Math.log2(count));
    fixture(format, size, 1);
    return { size, groups: 1, qualifiers: 0, bestNext: false, byes: size - count };
  }
  if (!groupOptions(count).includes(groups)) throw Error('Selecciona grupos del mismo tamaño y con al menos dos participantes.');
  fixture(format, count, groups);
  if (!Number.isInteger(qualifiers) || qualifiers < 0) throw Error('Cantidad de clasificados inválida.');
  if (bestNext && qualifiers === 0) throw Error('Selecciona clasificados directos antes de agregar mejores siguientes.');
  validateQualifiers(count, groups, qualifiers, bestNext);
  return { size: count, groups, qualifiers, bestNext, byes: 0, qualified: groups * qualifiers + (bestNext ? extraPlaces(groups, qualifiers) : 0) };
}

type RosterEntry = { enrollmentId: string; teamName?: string; participants: { name: string; category: string }[] };

export function positionsFromRoster(
  roster: readonly RosterEntry[],
  modality: 'SINGLES' | 'DOUBLES' | 'TEAMS',
  category: string,
  format: Format,
  groups = 1,
  qualifiers = 0,
  bestNext = false,
  teamSize?: number,
) {
  const config = configureSport(format, roster.length, groups, qualifiers, bestNext);
  const ids = new Set<string>();
  const expected = modality === 'SINGLES' ? 1 : modality === 'DOUBLES' ? 2 : teamSize;
  const slots: Player[] = roster.map((entry, index) => {
    if (!/^[a-f0-9]{24}$/i.test(entry.enrollmentId) || ids.has(entry.enrollmentId))
      throw Error('La nómina contiene identificadores inválidos o repetidos.');
    ids.add(entry.enrollmentId);
    if (!expected || entry.participants.length !== expected || entry.participants.some(player => !player.name.trim() || !player.category.trim()))
      throw Error('La composición de una inscripción no corresponde a la modalidad.');
    const members = entry.participants.map(player => ({ name: player.name.trim(), category: player.category }));
    const name = modality === 'TEAMS' ? entry.teamName?.trim() : members.map(player => player.name).join(' / ');
    if (!name) throw Error('Falta el nombre del equipo.');
    return { enrollmentId: entry.enrollmentId, registrationOrder: index + 1, name,
      category: modality === 'SINGLES' ? members[0].category : category,
      ...(modality === 'SINGLES' ? {} : { roster: members }) };
  });
  while (slots.length < config.size) slots.push({ name: '', category: '' });
  return { ...config, slots };
}
