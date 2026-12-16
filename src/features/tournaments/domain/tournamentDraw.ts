export type Player = { enrollmentId?: string; name: string; category: string; seed?: number; roster?: { name: string; category: string }[]; registrationOrder?: number };
export type Format = 'rr' | 'elimination';
export const tournamentDefaults: { format: Format; size: number; groups: number } = { format: 'elimination', size: 8, groups: 1 };
export type Replacement = 'Alterno' | 'LL';
export type Match = { id: number; round: number; group?: number; slots?: [number, number]; winners?: [number, number] };
export type MatchResult = { winner: number; score: string; sheet?: import('./tennisScore').ScoreSheet };
export type Results = Record<number, MatchResult>;
export const tournamentCategories = ['1', '2', '3', '4', 'Damas', 'Menores', 'Todo competidor'] as const;

export function championshipList<T extends { id?: string }>(saved: T[], current: T | null): T[] {
  if (!current) return saved;
  return [...saved.filter(item => (item.id ?? 'local') !== (current.id ?? 'local')), current];
}

export function entriesInRegistrationOrder(slots: Player[]) {
  return slots.map((player, index) => ({ player, index })).sort((a, b) =>
    (a.player.registrationOrder ?? slots.length + a.index) -
    (b.player.registrationOrder ?? slots.length + b.index));
}
export type TeamFormat = { rosterSize: number; singles: number; doubles: number };
export type TeamGame = { side: 0 | 1; score: string; sheet?: import('./tennisScore').ScoreSheet };

export function seriesGames(config: TeamFormat) {
  const { rosterSize, singles, doubles } = config;
  if (!Number.isInteger(rosterSize) || rosterSize < 2 || rosterSize > 16)
    throw Error('Cada equipo debe tener entre 2 y 16 jugadores.');
  if (![singles, doubles].every(n => Number.isInteger(n) && n >= 0 && n <= 9) || (singles + doubles) % 2 !== 1)
    throw Error('Define un total impar de partidos por serie, con hasta 9 de cada tipo.');
  return [
    ...Array.from({ length: singles }, (_, i) => `Singles ${i + 1}`),
    ...Array.from({ length: doubles }, (_, i) => `Dobles ${i + 1}`),
  ];
}

export function initialTeams(size: number, config: TeamFormat): Player[] {
  seriesGames(config);
  return Array.from({ length: size }, (_, i) => ({
    name: `Equipo ${i + 1}`, category: '', seed: i + 1,
    roster: Array.from({ length: config.rosterSize }, () => ({ name: '', category: '' })),
  }));
}

export function seedLegacyTeams(slots: Player[]): Player[] {
  if (slots.some(team => team.seed !== undefined)) return slots;
  return seedInSlotOrder(slots);
}

export function seedInSlotOrder(slots: Player[]): Player[] {
  let seed = 0;
  return slots.map(player => ({ ...player, seed: player.name.trim() ? ++seed : undefined }));
}

export function validateSeeds(slots: Player[]): Player[] {
  if (slots.some(player => !key(player.name) && player.seed !== undefined))
    throw Error('Un BYE no puede ser cabeza de serie.');
  const seeds = slots.filter(player => player.seed !== undefined).sort((a, b) => a.seed! - b.seed!);
  if (seeds.some((player, index) => player.seed !== index + 1))
    throw Error('Numera las cabezas de serie desde 1, sin saltos ni repetidos.');
  return seeds;
}

export function availableSeeds(slots: Player[], index: number): number[] {
  const player = slots[index];
  if (!player?.name.trim()) return [];
  const used = new Set(slots.flatMap((slot, i) => i !== index && slot.name.trim() && slot.seed !== undefined ? [slot.seed] : []));
  const next = Array.from({ length: slots.filter(slot => key(slot.name)).length }, (_, i) => i + 1).find(seed => !used.has(seed));
  if (player.seed !== undefined && !used.has(player.seed) && next === player.seed) return [player.seed];
  return next === undefined ? [] : [next];
}

export function assignSeed(slots: Player[], index: number, seed?: number): Player[] {
  if (!Number.isSafeInteger(index) || index < 0 || index >= slots.length) throw Error('Posición inválida.');
  if (seed !== undefined && !key(slots[index].name)) throw Error('Un BYE no puede ser cabeza de serie.');
  const previous = slots[index]?.seed;
  if (seed !== undefined && !availableSeeds(slots, index).includes(seed))
    throw Error('Asigna las cabezas de serie en orden y sin repetir números.');
  const duplicated = slots.some((player, i) => i !== index && player.seed === previous);
  return slots.map((player, i) => {
    if (i === index) return { ...player, seed };
    if (seed === undefined && previous !== undefined && !duplicated && player.seed !== undefined && player.seed > previous)
      return { ...player, seed: player.seed - 1 };
    return player;
  });
}

export function validateTeams(slots: Player[], config: TeamFormat) {
  const names = new Set<string>();
  for (const team of slots) {
    if (!key(team.name)) continue;
    if (team.roster?.length !== config.rosterSize || team.roster.some(p => !key(p.name) || !key(p.category)))
      throw Error(`Completa el nombre y la categoría de los ${config.rosterSize} jugadores de ${team.name}.`);
    for (const player of team.roster) {
      const name = key(player.name);
      if (names.has(name)) throw Error(`El jugador ${player.name} aparece más de una vez.`);
      names.add(name);
    }
  }
}

export function seriesResult(config: TeamFormat, games: readonly TeamGame[], participants: [number, number]): MatchResult | null {
  if (games.length !== seriesGames(config).length ||
    Array.from(games).some(game => !game || (game.side !== 0 && game.side !== 1) || !game.score.trim())) return null;
  const left = games.filter(game => game.side === 0).length;
  const right = games.length - left;
  return { winner: participants[left > right ? 0 : 1], score: `${left}–${right}` };
}

export function resolveMatches(matches: Match[], slots: Player[], results: Results) {
  const winners = new Map<number, number | null | undefined>();
  return matches.map(match => {
    const participants = match.slots
      ? match.slots.map(i => slots[i]?.name.trim() ? i : null)
      : match.winners!.map(id => winners.get(id));
    const [a, b] = participants;
    const result = results[match.id];
    const winner = result?.winner ?? (a === undefined || b === undefined ? undefined : a === null ? b : b === null ? a : undefined);
    winners.set(match.id, winner);
    return { ...match, participants, winner };
  });
}

export function saveMatchResult(matches: Match[], slots: Player[], results: Results, id: number, result: MatchResult) {
  const match = resolveMatches(matches, slots, results).find(m => m.id === id);
  if (!match || !match.participants.every(p => typeof p === 'number') || !match.participants.includes(result.winner) || !result.score.trim())
    throw Error('Selecciona un ganador del partido e ingresa el marcador.');
  if (results[id] && results[id].winner !== result.winner) {
    const affected = new Set([id]);
    for (const next of matches) {
      if (next.winners?.some(parent => affected.has(parent))) {
        if (results[next.id]) throw Error('No puedes cambiar el ganador: ya hay un resultado registrado en una ronda posterior.');
        affected.add(next.id);
      }
    }
  }
  return { ...results, [id]: { ...result, score: result.score.trim() } };
}

export function initialPlayers(size: number): Player[] {
  return Array.from({ length: size }, (_, index) => ({ name: `Player ${index + 1}`, category: '' }));
}

export function initialPairs(size: number): Player[] {
  return Array.from({ length: size }, (_, index) => ({
    name: `Pareja ${index + 1}`, category: '',
    roster: Array.from({ length: 2 }, (_, i) => ({ name: `Player ${index * 2 + i + 1}`, category: '' })),
  }));
}

export function restoreDoublesNames<T extends { doubles?: boolean; drawn: boolean; slots: Player[]; pairNamesInitialized?: boolean }>(draft: T): T {
  if (!draft.doubles || draft.drawn || draft.pairNamesInitialized) return draft;
  const defaults = initialPairs(draft.slots.length);
  return {
    ...draft, pairNamesInitialized: true,
    slots: draft.slots.map((pair, index) => ({
      ...pair,
      roster: defaults[index].roster!.map((fallback, i) => {
        const member = pair.roster?.[i];
        return member?.name.trim() ? member : { ...fallback, ...member, name: fallback.name };
      }),
    })),
  };
}

export function drawDoubles(format: Format, slots: Player[], groups: number, category: string, random = Math.random): Player[] {
  const used = new Set<string>();
  const pairs = slots.map((pair, i) => {
    if (!key(pair.name) && !pair.enrollmentId && !pair.roster?.some(player => key(player.name))) return pair;
    if (pair.roster?.length !== 2 || pair.roster.some(player => !key(player.name)))
      throw Error(`Completa los dos jugadores de la pareja ${i + 1}.`);
    for (const player of pair.roster) {
      const name = key(player.name);
      if (used.has(name)) throw Error(`El jugador ${player.name} aparece más de una vez.`);
      used.add(name);
    }
    return { ...pair, name: pair.roster.map(player => player.name.trim()).join(' / ') };
  });
  return drawSingles(format, pairs, groups, category, random);
}

export function drawSingles(format: Format, slots: Player[], groups: number, category: string, random = Math.random): Player[] {
  if (!tournamentCategories.some(option => option === category)) throw Error('Selecciona la categoría del cuadro.');
  return draw(format, slots, groups, random);
}

export function matchRoundLabel(format: Format, size: number, round: number): string {
  if (format === 'elimination') {
    const stages = ['Final', 'Semifinales'];
    const label = stages[Math.log2(size) - round];
    if (label) return label;
  }
  return `Ronda ${round}`;
}

export function fixture(format: Format, size: number, groups = 1): Match[] {
  if (!Number.isInteger(size) || size < 2 || size > 64) throw Error('Usa entre 2 y 64 cupos.');
  const matches: Match[] = [];
  if (format === 'elimination') {
    if ((size & (size - 1)) !== 0) throw Error('El cuadro debe tener 2, 4, 8, 16, 32 o 64 cupos.');
    let prior: number[] = [];
    for (let round = 1, count = size / 2; count >= 1; round++, count /= 2) {
      const next: number[] = [];
      for (let i = 0; i < count; i++) {
        const id = matches.length + 1;
        matches.push(round === 1 ? { id, round, slots: [2 * i, 2 * i + 1] }
          : { id, round, winners: [prior[2 * i], prior[2 * i + 1]] });
        next.push(id);
      }
      prior = next;
    }
  } else {
    if (!Number.isInteger(groups) || groups < 1 || size % groups || size / groups < 2) throw Error('Los grupos deben tener el mismo tamaño y al menos dos cupos.');
    const count = size / groups;
    for (let group = 0; group < groups; group++) {
      const circle = Array.from({ length: count }, (_, i) => group * count + i);
      if (count % 2) circle.push(-1);
      for (let round = 1; round < circle.length; round++) {
        for (let i = 0; i < circle.length / 2; i++) {
          const a = circle[i], b = circle[circle.length - 1 - i];
          if (a >= 0 && b >= 0) matches.push({ id: matches.length + 1, round, group, slots: [a, b] });
        }
        circle.splice(1, 0, circle.pop()!);
      }
    }
  }
  return matches;
}

const key = (name: string) => name.trim().toLocaleLowerCase('es');

function shuffle<T>(input: T[], random: () => number): T[] {
  const items = [...input];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function draw(format: Format, slots: Player[], groups: number, random = Math.random): Player[] {
  fixture(format, slots.length, groups);
  const players = slots.filter(p => key(p.name));
  if (players.length < 2) throw Error('Ingresa al menos dos jugadores.');
  if (format === 'rr' && players.length !== slots.length) throw Error('Completa todos los cupos del RR antes de sortear.');
  if (new Set(players.map(p => key(p.name))).size !== players.length) throw Error('Hay nombres repetidos.');
  const seeds = validateSeeds(slots);
  const result: (Player | undefined)[] = Array.from({ length: slots.length });
  const place = (i: number, p: Player) => { result[i] = p; };
  if (format === 'rr') {
    const groupSize = slots.length / groups;
    const groupOrder = shuffle(Array.from({ length: groups }, (_, i) => i), random);
    const spread = shuffle(players.filter(p => p.seed === undefined), random);
    const ordered = [...seeds, ...spread];
    // Alternate the direction of each seed band to balance the groups.
    for (let band = 0; band < groupSize; band++) {
      const destinations = band % 2 === 0 ? groupOrder : [...groupOrder].reverse();
      destinations.forEach((group, index) => place(group * groupSize + band, ordered[band * groups + index]));
    }
  } else {
    let order = [1, 2];
    while (order.length < slots.length) order = order.flatMap(seed => [seed, order.length * 2 + 1 - seed]);
    for (let start = 0; start < seeds.length; ) {
      const end = start === 0 ? 1 : start * 2;
      const band = seeds.slice(start, end);
      const positions = Array.from({ length: end - start }, (_, i) => order.indexOf(start + i + 1));
      const available = start <= 1 ? positions : shuffle(positions, random);
      band.forEach((p, i) => place(available[i], p));
      start = end;
    }
    const unseeded = shuffle(players.filter(p => p.seed === undefined), random);
    const first = Array.from({ length: result.length }, (_, i) => i)
      .filter(i => !result[i] && result[i ^ 1])
      .sort((a, b) => (result[b ^ 1]?.seed ?? 0) - (result[a ^ 1]?.seed ?? 0));
    const emptyPairs = shuffle(Array.from({ length: result.length / 2 }, (_, i) => 2 * i)
      .filter(i => !result[i] && !result[i + 1]), random);
    [...emptyPairs, ...emptyPairs.map(i => i + 1), ...first].forEach((i, index) => {
      if (unseeded[index]) place(i, unseeded[index]);
    });
  }
  return result.map(p => p ?? { name: '', category: '' });
}

export function formatDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')
    .replace(/(^|[ '\u2019-])(\p{L})/gu, (_, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase('es'))
    .replace(/\b(ctq|rr)\b/gi, word => word.toUpperCase());
}

export function renamePlayer(slots: Player[], index: number, name: string): Player[] {
  const normalized = formatDisplayName(name);
  if (!slots[index]?.name.trim() || !normalized) throw Error('Ingresa el nombre del jugador.');
  if (slots.some((player, i) => i !== index && key(player.name).replace(/\s+/g, ' ') === key(normalized)))
    throw Error('Ese nombre ya está en el cuadro.');
  return slots.map((player, i) => i === index ? { ...player, name: normalized } : player);
}

export function replacePlayer(slots: Player[], index: number, player: Player, kind: Replacement, qualifying: boolean, played: boolean) {
  if (!slots[index]?.name.trim() || !key(player.name)) throw Error('Indica un cupo ocupado y el nombre del reemplazante.');
  if (played) throw Error('El jugador ya disputó un partido.');
  if (kind === 'LL' && !qualifying) throw Error('Un LL requiere fase clasificatoria.');
  if (slots.some(p => key(p.name) === key(player.name))) throw Error('Ese jugador ya está en el cuadro.');
  return slots.map((p, i) => i === index ? {
    name: player.name.trim(), category: player.category.trim(),
    ...(p.registrationOrder === undefined ? {} : { registrationOrder: p.registrationOrder }),
  } : p);
}
