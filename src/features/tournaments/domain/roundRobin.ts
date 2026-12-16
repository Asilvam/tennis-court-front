import { fixture, resolveMatches } from './tournamentDraw';
import type { Format, Match, Player, Results, TeamGame } from './tournamentDraw';

type Draw = {
  decisions?: TieDecision[];
  format: Format; groups: number; slots: Player[]; qualifiers?: number; results?: Results;
  series?: Record<number, TeamGame[]>; tieOrder?: number[]; bestNext?: boolean;
};
type Row = { slot: number; played: number; won: number; sets: number; lostSets: number; games: number; lostGames: number };
export type TieDecision = {
  group: number | null; order: number[]; method: 'manual' | 'random'; reason: string;
};
export type Tie = { group: number | null; rows: Row[]; start: number; places: number };

function decisionOrder(draw: Draw, group: number | null, rows: Row[]) {
  return draw.decisions?.find(d => d.group === group && d.order.length === rows.length &&
    rows.every(row => d.order.includes(row.slot)))?.order ?? draw.tieOrder;
}

export function decideTie(tie: Tie, method: TieDecision['method'], chosen: number[], reason: string, random = Math.random): TieDecision {
  const slots = tie.rows.map(r => r.slot);
  const order = method === 'manual' ? [...chosen] : slots;
  if (method === 'manual') {
    if (!reason.trim()) throw Error('Indica el motivo del desempate.');
    if (order.length !== slots.length || !slots.every(s => order.includes(s)))
      throw Error('Asigna todas las posiciones sin repetir.');
  } else {
    for (let i = order.length-1; i > 0; i--) {
      const j = Math.floor(random() * (i+1));
      [order[i],order[j]] = [order[j],order[i]];
    }
  }
  return { group:tie.group, order, method, reason:method === 'manual' ? reason.trim() : '' };
}

export function invalidateTies(draw: Draw, group?: number) {
  return group === undefined ? { decisions:draw.decisions, tieOrder:draw.tieOrder }
    : { decisions:draw.decisions?.filter(d => d.group !== null && d.group !== group), tieOrder:undefined };
}

export function maxDirect(size: number, groups: number) {
  if (!Number.isInteger(groups) || groups < 1 || size % groups || size < groups*2 || size > 64) return 0;
  return Math.ceil(size / groups / 2);
}

export function extraPlaces(groups: number, count: number) {
  const direct = groups * count;
  if (!direct) return 0;
  const gap = 2 ** Math.ceil(Math.log2(direct)) - direct;
  return gap < groups ? gap : 0;
}

export function finalPreview(groups: number, count: number, bestNext = false) {
  if (!count) return 'El campeonato termina con la tabla de posiciones.';
  const extra = bestNext ? extraPlaces(groups,count) : 0;
  const total = groups * count + extra;
  const rounds = Math.ceil(Math.log2(total));
  const stage = ['','Final directa','Semifinales y final','Cuartos, semifinales y final',
    'Desde octavos de final','Desde dieciseisavos de final','Desde treintaidosavos de final'][rounds];
  const byes = 2 ** rounds - total;
  const place = count === 2 ? 'tercero' : count === 1 ? 'segundo' : `${count+1}.º`;
  const bonus = extra === 1 ? 'el mejor ' + place : extra + ' mejores ' + place + (count <= 2 ? 's' : '');
  return (extra ? `${groups*count} directos + ${bonus} · ` : '') + `Eliminación simple · ${total} clasificados · ${stage}` +
    (byes ? ` · ${byes} ${byes === 1 ? 'pase libre' : 'pases libres'}` : '');
}

export function validateQualifiers(size: number, groups: number, count: number, bestNext = true) {
  if (bestNext && count > maxDirect(size, groups)) throw Error('Demasiados clasificados directos por grupo.');
  if (!Number.isInteger(count) || count < 0 || count > size / groups || count * groups === 1)
    throw Error('Elige al menos dos clasificados en total, sin exceder los cupos de cada grupo, o cero para RR sin final.');
}

export function standings(draw: Draw) {
  const size = draw.slots.length / draw.groups;
  const rounds = fixture('rr', draw.slots.length, draw.groups);
  return Array.from({ length: draw.groups }, (_, group) => {
    const rows: Row[] = Array.from({ length: size }, (_, i) => ({
      slot: group * size + i, played: 0, won: 0, sets: 0, lostSets: 0, games: 0, lostGames: 0,
    }));
    const direct = new Map<string, number>();
    const pair = (a: number,b: number) => [a,b].sort().join(':');
    for (const match of rounds.filter(m => m.group === group)) {
      const result = draw.results?.[match.id];
      if (!result) continue;
      const [x,y] = match.slots!;
      direct.set(pair(x,y),result.winner);
      const sides = [rows[x % size], rows[y % size]];
      sides.forEach(row => { row.played++; if (row.slot === result.winner) row.won++; });
      const rubbers = draw.series?.[match.id];
      if (rubbers) {
        for (const game of rubbers) {
          sides[game.side].sets++;
          sides[1-game.side].lostSets++;
        }
        continue;
      }
      for (const set of result.score.split(',')) {
        const parts = set.trim().match(/^(\[?)(\d+)-(\d+)/);
        if (!parts) continue;
        const a = Number(parts[2]), b = Number(parts[3]);
        const high = Math.max(a,b), low = Math.min(a,b);
        if (!parts[1]) {
          sides[0].games += a; sides[0].lostGames += b;
          sides[1].games += b; sides[1].lostGames += a;
        }
        if (parts[1] ? high >= 10 && high-low >= 2 : high === 7 || high === 6 && low <= 4) {
          sides[a > b ? 0 : 1].sets++;
          sides[a > b ? 1 : 0].lostSets++;
        }
      }
    }
    const complete = rows.every(r => r.played === size - 1);
    const unresolved: Row[][] = [];
    const criteria = [(r: Row) => r.won, (r: Row) => r.sets - r.lostSets, (r: Row) => r.games - r.lostGames];
    function order(bucket: Row[], level: number): Row[] {
      if (bucket.length < 2) return bucket;
      if (level && bucket.length === 2) {
        const winner = direct.get(pair(bucket[0].slot,bucket[1].slot));
        if (winner !== undefined) return bucket[0].slot === winner ? bucket : bucket.reverse();
      }
      if (level === criteria.length) {
        const decision = decisionOrder(draw,group,bucket);
        if (decision) bucket.sort((a,b) => decision.indexOf(a.slot) - decision.indexOf(b.slot));
        else if (complete) unresolved.push(bucket);
        return bucket;
      }
      const key = criteria[level];
      return [...new Set(bucket.map(key))].sort((a,b) => b-a)
        .flatMap(value => order(bucket.filter(row => key(row) === value), level+1));
    }
    const sorted = order(rows,0);
    const ties: Tie[] = unresolved.map(rows => {
      const start = sorted.indexOf(rows[0]) + 1;
      return { group, rows, start, places:Math.max(0,Math.min(rows.length,(draw.qualifiers ?? 0)-start+1)) };
    });
    return { group, rows: sorted, complete, tied:ties.length > 0, ties };
  });
}

export function bestNextPlaces(draw: Draw, tables = standings(draw)) {
  const q = draw.qualifiers ?? 0;
  const extra = draw.bestNext ? extraPlaces(draw.groups,q) : 0;
  if (!extra || tables.some(t => !t.complete || t.tied)) return { slots: [] as number[], tied: false, tie:null };
  const compare = (a: Row,b: Row) => b.won-a.won || (b.sets-b.lostSets)-(a.sets-a.lostSets)
    || (b.games-b.lostGames)-(a.games-a.lostGames);
  const candidates = tables.map(t => t.rows[q]).sort(compare);
  const cutoff = candidates[extra-1];
  const rows = candidates.filter(r => compare(r,cutoff) === 0);
  const start = candidates.indexOf(rows[0]);
  const decision = decisionOrder(draw,null,rows);
  const tie: Tie | null = !decision && start + rows.length > extra
    ? { group:null, rows, start:start+1, places:extra-start } : null;
  if (decision) candidates.sort((a,b) => compare(a,b) || decision.indexOf(a.slot)-decision.indexOf(b.slot));
  return { slots: tie ? [] : candidates.slice(0,extra).map(r => r.slot), tied:!!tie, tie };
}

export function championshipMatches(draw: Draw): Match[] {
  if (!draw.slots.length) return [];
  const base = fixture(draw.format, draw.slots.length, draw.groups);
  const q = draw.qualifiers ?? 0;
  if (draw.format !== 'rr' || !q) return base;
  validateQualifiers(draw.slots.length,draw.groups,q,!!draw.bestNext);
  const tables = standings(draw);
  if (tables.some(t => !t.complete || t.tied)) return base;
  const bonus = bestNextPlaces(draw,tables);
  if (bonus.tied) return base;
  // Mirror the seed positions across the bracket (A1 vs B2, B1 vs A2).
  const seeds = Array.from({length:q}, (_, rank) => {
    const row = tables.map(t => t.rows[rank].slot);
    return row;
  }).flat();
  seeds.push(...bonus.slots);
  const size = 2 ** Math.ceil(Math.log2(seeds.length));
  // Swap opponents within the lower half of seeds to avoid immediate rematches.
  if (bonus.slots.length && draw.groups > 1) {
    const group = (i: number) => Math.floor(seeds[i] / tables[0].rows.length);
    for (let i = size/2; i < seeds.length; i++) {
      if (group(i) !== group(size-1-i)) continue;
      const j = seeds.findIndex((_,k) => k >= size/2 && group(k) !== group(i) && group(size-1-k) !== group(i));
      if (j >= 0) [seeds[i],seeds[j]] = [seeds[j],seeds[i]];
    }
  }
  return [...base, ...finalBracket(base, seeds, size)];
}

export function provisionalFinal(draw: Draw) {
  const q = draw.qualifiers ?? 0;
  const direct = draw.groups * q;
  const extra = draw.bestNext ? extraPlaces(draw.groups,q) : 0;
  const names = Array.from({length:direct+extra}, (_,i) => {
    if (i < direct) return `${Math.floor(i/draw.groups)+1}.º Grupo ${i%draw.groups+1}`;
    const place = q === 2 ? 'tercero' : q === 1 ? 'segundo' : `${q+1}.º`;
    return `Mejor ${place}${extra > 1 ? ' ' + (i-direct+1) : ''}`;
  });
  const base = fixture('rr',draw.slots.length,draw.groups);
  const matches = finalBracket(base, names.map((_,i) => i), 2 ** Math.ceil(Math.log2(names.length)));
  return { names, matches };
}

function finalBracket(base: Match[], seeds: number[], size: number) {
  let positions = [1,2];
  while (positions.length < size) positions = positions.flatMap(n => [n,positions.length*2+1-n]);
  const offset = Math.max(...base.map(m => m.round));
  const finals = fixture('elimination',size).map((m): Match => ({
    id: base.length+m.id, round: offset+m.round,
    slots: m.slots?.map(i => seeds[positions[i]-1] ?? -1) as Match['slots'],
    winners: m.winners?.map(id => base.length+id) as Match['winners'],
  }));
  return finals;
}

export function championshipFinish(draw: Draw & { drawn?: boolean }) {
  if (draw.drawn === false || !draw.results) return null;
  if (draw.format === 'rr' && !draw.qualifiers) {
    const groups = standings(draw);
    if (groups.some(t => !t.complete || t.tied)) return null;
    return groups.map(t => ({
      champion: draw.slots[t.rows[0].slot].name,
      runnerUp: draw.slots[t.rows[1].slot].name,
      score: '', group: t.group + 1,
    }));
  }
  const matches = championshipMatches(draw);
  const final = matches.at(-1);
  if (!final || final.group !== undefined || !draw.results[final.id]) return null;
  const result = draw.results[final.id];
  const sides = resolveMatches(matches, draw.slots, draw.results).at(-1)!.participants;
  const other = sides.find(index => index !== result.winner);
  if (!sides.includes(result.winner) || typeof other !== 'number') return null;
  return [{ champion: draw.slots[result.winner].name, runnerUp: draw.slots[other].name,
    score: result.score, group: 0 }];
}

export function finalsStarted(draw: Draw & { suspended?: Record<string, unknown> }) {
  if (draw.format !== 'rr' || !draw.qualifiers) return false;
  const end = fixture('rr',draw.slots.length,draw.groups).length;
  return [...Object.keys(draw.results ?? {}), ...Object.keys(draw.series ?? {}), ...Object.keys(draw.suspended ?? {})]
    .some(key => Number(key.split(':')[0]) > end);
}
