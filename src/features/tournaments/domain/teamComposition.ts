import type { TeamComposition } from '../types';

export const memberCategories = ["1","2","3","4","Dobles","Damas","+55","+65","Menores","Menores - Cancha Amarilla","Menores - Cancha Verde","Menores - Cancha Naranja","Menores - Cancha Roja"] as const;

export function validateTeamComposition(value: TeamComposition, rosterSize: number) {
  if (!Number.isInteger(rosterSize) || rosterSize < 2 || rosterSize > 8) throw Error('Define entre 2 y 8 jugadores por equipo.');
  if (!value.allowedCategories.length || new Set(value.allowedCategories).size !== value.allowedCategories.length || value.allowedCategories.some(category => !memberCategories.some(item => item === category))) throw Error('Selecciona las categorías admitidas.');
  if (value.mode !== 'QUOTA') return;
  const quotas = value.quotas ?? [];
  if (quotas.length !== value.allowedCategories.length || quotas.some(item => !Number.isInteger(item.count) || item.count < 1 || !value.allowedCategories.includes(item.category)) || quotas.reduce((sum, item) => sum + item.count, 0) !== rosterSize)
    throw Error('Los cupos por categoría deben sumar el tamaño del equipo.');
}
