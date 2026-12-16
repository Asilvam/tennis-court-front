import { fixture, type Format } from './tournamentDraw';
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
