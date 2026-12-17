export type Turn = { date: string; court: string; time: string };
export type OfficialDates = { from: string; to: string };
export type ScheduleMatch = { officialDates?: OfficialDates | null; id: string; label: string; stage?: string; matchId?: number; gameIndex?: number; score?: string; jornada?: { draw: string; round: number; final: boolean }; players: string[]; after: string[]; provisional?: boolean; pendingGroupStage?: boolean };
export type OccupiedTurn = Turn & { players: string[] };
export type Assignments = Record<string, Turn>;
export type Programming = {
  confirmed?: boolean;
  id: string; name: string; drawIds: string[];
  assignments: Assignments; from: string; to: string; courts: string[]; rest: number;
  fixedMatchIds?: string[];
  times?: string[];
  moves?: { reason: string; before: Assignments; after: Assignments }[];
};
export type ScheduleDraw = { id: string; label: string; matches: ScheduleMatch[]; finished?: boolean; activityRecorded?: boolean; startsAt?: string; endsAt?: string };

export function nextDate(date: string): string {
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime())) return '';
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

export function newProgramming(id: string, name: string, today: string): Programming {
  if (!name.trim()) throw Error('Ingresa un nombre para la programación.');
  return { id, name: name.trim(), drawIds: [], assignments: {}, from: today, to: nextDate(today), courts: [], rest: 0 };
}

export function matchesForProgramming(draws: ScheduleDraw[], drawIds: string[]): ScheduleMatch[] {
  const selected = new Set(drawIds);
  return draws.filter(draw => selected.has(draw.id)).flatMap(draw =>
    draw.matches.map(match => ({ ...match, officialDates: programmingDates(draw) })));
}

export function programmingLabel(plan: Programming, draws: ScheduleDraw[]): string {
  const names = draws.filter(draw => plan.drawIds.includes(draw.id)).map(draw => draw.label);
  return names.join(' + ') || plan.name;
}

export function otherProgrammingForDraw(plans: Programming[], currentId: string, drawId: string) {
  return plans.find(other => other.id !== currentId && other.drawIds.includes(drawId));
}

export function selectProgrammingDraws(plan: Programming, draws: ScheduleDraw[], drawIds: string[], plans: Programming[]): Programming {
  const availableIds = new Set(draws.filter(d => !d.finished || plan.drawIds.includes(d.id)).map(d => d.id));
  const validIds = [...new Set(drawIds)].filter(id => availableIds.has(id));
  if (validIds.some(id => !plan.drawIds.includes(id) && otherProgrammingForDraw(plans, plan.id, id)))
    throw Error('Este cuadro ya está en otra programación vigente.');
  const matchIds = new Set(matchesForProgramming(draws, validIds).map(match => match.id));
  if (matchesForProgramming(draws, plan.drawIds).some(m => !matchIds.has(m.id) && m.score && plan.assignments[m.id]))
    throw Error('No se puede quitar un campeonato con partidos jugados y agendados.');
  return synchronizeProgrammingDates({ ...plan, drawIds: validIds,
    ...(plan.fixedMatchIds ? { fixedMatchIds: plan.fixedMatchIds.filter(id => matchIds.has(id)) } : {}),
    assignments: Object.fromEntries(Object.entries(plan.assignments).filter(([id]) => matchIds.has(id))),
    ...(plan.moves ? { moves: plan.moves.map(move => ({
      ...move,
      before: Object.fromEntries(Object.entries(move.before).filter(([id]) => matchIds.has(id))),
      after: Object.fromEntries(Object.entries(move.after).filter(([id]) => matchIds.has(id))),
    })).filter(move => Object.keys(move.before).length && Object.keys(move.after).length) } : {}),
  }, draws);
}

export function canConfirmSchedule(plan: Programming, matches: ScheduleMatch[], available: Turn[] | null, occupied: OccupiedTurn[]) {
  return !plan.confirmed && !!plan.from && !!plan.to && !!available && matches.length > 0 && !outsideOfficialDates(plan, matches).length && matches.every(match => {
    if (match.score) return true;
    const turn = plan.assignments[match.id];
    if (!turn || turn.date < plan.from || turn.date > plan.to) return false;
    return !scheduleIssue(match, turn, matches, plan.assignments, available, occupied, 0, false, true);
  });
}

export function turnsForDraw(plans: Programming[], drawId: string): Assignments {
  return plans.find(plan => plan.drawIds.includes(drawId))?.assignments ?? {};
}

export function savedPlans(plans: Programming[]) {
  return plans.filter(p => p.drawIds.length > 0);
}

export function hasProgrammingChanges(local: Programming[] | null, saved: Programming[]) {
  return local !== null && JSON.stringify(savedPlans(local)) !== JSON.stringify(saved);
}

export function reviseFilters(plan: Programming, matches: ScheduleMatch[],
  patch: Partial<Pick<Programming,'from'|'to'|'courts'|'times'>>) {
  const next = { ...plan, ...patch };
  const assignments = { ...plan.assignments };
  const removed: string[] = [];
  for (const m of matches) {
    const t = assignments[m.id];
    if (!t || m.score) continue;
    const outside = t.date < next.from || t.date > next.to;
    if (plan.fixedMatchIds?.includes(m.id)) {
      if (outside) throw Error('El rango excluye un turno aceptado: ' + m.label + '. Quita su aceptación antes de cambiar las fechas.');
      continue;
    }
    if (outside || (patch.courts && !patch.courts.includes(t.court)) || (patch.times && !patch.times.includes(t.time))) {
      removed.push(m.id);
      delete assignments[m.id];
    }
  }
  return { next: { ...next, assignments }, removed };
}

export function storeProgramming(plans: Programming[], plan: Programming): Programming[] {
  return plans.some(item => item.id === plan.id) ? plans.map(item => item.id === plan.id ? plan : item) : [...plans, plan];
}

export const turnKey = ({ date, court, time }: Turn) => JSON.stringify([date, court, time]);
export function selectedTurns(slots: Turn[], courts: string[], times?: string[]) {
  return slots.filter(slot => courts.includes(slot.court) && times?.includes(slot.time));
}
const playerKey = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
const minute = (time: string) => {
  const [hour, min] = time.split(':').map(Number);
  return hour * 60 + min;
};
function bounds(turn: Turn) {
  const day = Date.parse(`${turn.date}T00:00:00Z`) / 60000;
  const [start, end] = turn.time.split('-').map(minute);
  return { start: day + start, end: day + end + (end <= start ? 1440 : 0) };
}
const sharesPlayer = (a: string[], b: string[]) => {
  const names = new Set(a.map(playerKey).filter(Boolean));
  return b.some(name => names.has(playerKey(name)));
};

export function roundDateIssue(match: ScheduleMatch, date: string, matches: ScheduleMatch[], assignments: Assignments) {
  const dateError = officialDateIssue(match, date);
  if (dateError) return dateError;
  const a = match.jornada;
  if (!a) return null;
  for (const other of matches) {
    const b = other.jornada;
    if (!b || match.id === other.id) continue;
    const slot = assignments[other.id];
    const sameDraw = a.draw === b.draw;
    const earlier = (sameDraw && b.round < a.round) || (a.final && !b.final);
    if (!slot) {
      if (earlier && !other.score) return 'Primero programa los partidos pendientes de las rondas anteriores.';
      continue;
    }
    if (earlier && date <= slot.date) return 'Elige un día posterior a las rondas anteriores.';
    if (((sameDraw && b.round > a.round) || (!a.final && b.final)) && date >= slot.date)
      return 'Elige un día anterior a la siguiente ronda.';
    if (a.final && b.final && date !== slot.date && !(other.score && date > slot.date))
      return 'Las finales comparten una jornada exclusiva.';
  }
  return null;
}

export function scheduleIssue(match: ScheduleMatch, turn: Turn, matches: ScheduleMatch[], assignments: Assignments,
  available: Turn[], occupied: OccupiedTurn[], restMinutes: number, allowPendingPredecessors = false,
  allowSplitRound = false): string | null {
  const dateError = officialDateIssue(match, turn.date);
  if (dateError) return dateError;
  if (!available.some(slot => turnKey(slot) === turnKey(turn))) return 'El turno no está disponible.';
  const current = bounds(turn);
  for (const reservation of occupied) {
    const other = bounds(reservation);
    if (current.start < other.end && other.start < current.end) {
      if (turn.court === reservation.court) return 'La cancha ya tiene una reserva.';
      if (sharesPlayer(match.players, reservation.players)) return 'Un jugador ya tiene una reserva a esa hora.';
    }
  }
  for (const other of matches) {
    if (other.id === match.id) continue;
    const assigned = assignments[other.id];
    if (!assigned) {
      if (!other.score && !allowPendingPredecessors && match.after.includes(other.id)) return 'Primero programa el partido de la ronda anterior.';
      continue;
    }
    const a = match.jornada, b = other.jornada;
    if (a && b) {
      const days = turn.date.localeCompare(assigned.date);
      const resumed = other.score && days > 0 && ((a.draw === b.draw && a.round === b.round) || (a.final && b.final));
      if (!resumed && (a.final || b.final) && Math.sign(days) !== Number(a.final) - Number(b.final))
        return 'Las finales comparten una jornada exclusiva después de las demás rondas.';
      if (!resumed && a.draw === b.draw && !(allowSplitRound && a.round === b.round) && Math.sign(days) !== Math.sign(a.round - b.round))
        return 'Cada ronda del cuadro debe jugarse en una sola fecha, posterior a la ronda anterior.';
    }
    const previous = bounds(assigned);
    if (a && b && (a.draw === b.draw || a.final !== b.final)) {
      const order = a.final !== b.final ? Number(a.final) - Number(b.final) : a.round - b.round;
      if ((order > 0 && current.start < previous.end) || (order < 0 && current.end > previous.start))
        return 'El horario se cruza con otra ronda.';
    }
    if (match.after.includes(other.id) && current.start < previous.end + restMinutes)
      return 'El partido debe ir después de la ronda anterior y su descanso.';
    if (other.after.includes(match.id) && previous.start < current.end + restMinutes)
      return 'El cambio deja sin tiempo a un partido de la ronda siguiente.';
    if (turn.court === assigned.court && current.start < previous.end && previous.start < current.end)
      return 'La cancha ya tiene un partido en ese horario.';
    // Separate ties in one knockout round cannot share a qualifier.
    const disjoint = match.pendingGroupStage && other.pendingGroupStage && a && b &&
      a.draw === b.draw && a.round === b.round && match.matchId !== other.matchId;
    if (!disjoint && sharesPlayer(match.players, other.players) &&
        current.start < previous.end + restMinutes && previous.start < current.end + restMinutes)
      return 'Un jugador coincide con otro partido o no alcanza su descanso.';
  }
  return null;
}

export function startProgramming(draws: ScheduleDraw[], plans: Programming[], draft: Programming, origin?: string) {
  const existing = origin && otherProgrammingForDraw(plans, '', origin);
  if (existing) return synchronizeProgrammingDates(existing, draws);
  if (!origin) return draft;
  const draw = draws.find(d => d.id === origin && !d.finished);
  if (!draw) throw Error('Este campeonato no está disponible para programar.');
  return selectProgrammingDraws({ ...draft, name: draw.label }, draws, [origin], plans);
}

export function scheduleCapacity(plan: Programming, matches: ScheduleMatch[], turns: Turn[], occupied: OccupiedTurn[]) {
  const rounds = new Map<string, Set<number>>();
  let finalDay = 0;
  const pending = matches.filter(m => !m.score && !plan.assignments[m.id]);
  for (const m of pending) {
    const stage = m.jornada;
    if (!stage) continue;
    if (stage.final) { finalDay = 1; continue; }
    const set = rounds.get(stage.draw) ?? new Set<number>();
    set.add(stage.round);
    rounds.set(stage.draw, set);
  }
  // Draws can run in parallel; finals share one separate day.
  const days = finalDay + Math.max(0, ...Array.from(rounds.values(), set => set.size));
  const taken = [...occupied, ...Object.values(plan.assignments)].map(t => ({ court:t.court, ...bounds(t) }));
  const free = turns.filter(t => {
    const slot = bounds(t);
    return t.date >= plan.from && t.date <= plan.to && (!pending.length || pending.some(m => !officialDateIssue(m, t.date))) && !taken.some(b =>
      b.court === t.court && slot.start < b.end && b.start < slot.end);
  });
  const availableDays = new Set(free.map(t => t.date)).size;
  return { days, availableDays, free: free.length, pending: pending.length,
    missingDays: Math.max(0, days - availableDays), missingTurns: Math.max(0, pending.length - free.length) };
}

export function regenerateSchedule(plan: Programming, matches: ScheduleMatch[], slots: Turn[], occupied: OccupiedTurn[]) {
  if (plan.confirmed) throw Error('Edita la programación antes de regenerar.');
  if (outsideOfficialDates(plan, matches).length) throw Error('Resuelve primero los turnos fuera de las fechas oficiales.');
  const fixed = new Set(plan.fixedMatchIds);
  const retained: Assignments = {};
  for (const m of matches) {
    if ((m.score || fixed.has(m.id)) && plan.assignments[m.id]) retained[m.id] = plan.assignments[m.id];
  }
  const turns = selectedTurns(slots, plan.courts, plan.times).filter(t => t.date >= plan.from && t.date <= plan.to);
  const assignments = proposeSchedule(matches,turns,occupied,0,retained);
  const pending = matches.filter(m => !m.score && !assignments[m.id]).length;
  const changed = matches.filter(m => {
    const old = plan.assignments[m.id], next = assignments[m.id];
    return old ? !next || turnKey(old) !== turnKey(next) : !!next;
  }).length;
  return { assignments, pending, changed };
}

export function proposeSchedule(matches: ScheduleMatch[], available: Turn[], occupied: OccupiedTurn[], restMinutes: number,
  existing: Assignments = {}): Assignments {
  const assignments: Assignments = { ...existing };
  const turns = [...available].sort((a, b) => bounds(a).start - bounds(b).start || a.court.localeCompare(b.court));
  const byId = new Map(matches.map(match => [match.id, match]));
  const deadline = new Map<string, number>();
  const markParents = (match: ScheduleMatch, time: number) => {
    for (const id of match.after) {
      if ((deadline.get(id) ?? Infinity) <= time) continue;
      deadline.set(id, time);
      const parent = byId.get(id);
      if (parent) markParents(parent, time);
    }
  };
  for (const match of matches) {
    if (existing[match.id]) markParents(match, bounds(existing[match.id]).start);
  }
  const ordered = [...matches].sort((a, b) => Number(!!a.jornada?.final) - Number(!!b.jornada?.final)
    || (deadline.get(a.id) ?? Infinity) - (deadline.get(b.id) ?? Infinity)
    || (a.jornada?.round ?? 0) - (b.jornada?.round ?? 0));
  const byDay = new Map<string, Turn[]>();
  for (const turn of turns) {
    if (!byDay.has(turn.date)) byDay.set(turn.date, []);
    byDay.get(turn.date)!.push(turn);
  }
  const place = (match: ScheduleMatch, candidates: Turn[], target: Assignments) => {
    const valid = (slot: Turn) => !scheduleIssue(match, slot, matches, target, [slot], occupied, restMinutes);
    if (!match.jornada) return candidates.find(valid);
    const used = Object.values(target);
    const sameDay = used.filter(slot => slot.date === candidates[0].date);
    const score = (slot: Turn) => [
      used.filter(other => other.time === slot.time).length,
      used.filter(other => other.court === slot.court).length,
      sameDay.length ? -Math.min(...sameDay.map(other => Math.abs(minute(other.time.split('-')[0]) - minute(slot.time.split('-')[0])))) : 0,
    ];
    const ranked = candidates.map(slot => ({ slot, score: score(slot) }));
    ranked.sort((a,b) => a.score[0]-b.score[0] || a.score[1]-b.score[1] || a.score[2]-b.score[2]);
    return ranked.find(({slot}) => valid(slot))?.slot;
  };
  const visited = new Set<string>();
  for (const match of ordered) {
    if (assignments[match.id] || match.score || visited.has(match.id)) continue;
    const stage = match.jornada;
    if (stage && matches.some(other => other.jornada && !other.score && !assignments[other.id] &&
      ((other.jornada.draw === stage.draw && other.jornada.round < stage.round) ||
       (stage.final && !other.jornada.final)))) continue;
    if (!stage) {
      const slot = place(match, turns, assignments);
      if (slot) assignments[match.id] = slot;
      continue;
    }
    // Try a complete round before settling for a partial day. All finals share one day.
    const round = ordered.filter(m => !m.score && !assignments[m.id] && m.jornada &&
      (stage.final ? m.jornada.final : m.jornada.draw === stage.draw && m.jornada.round === stage.round));
    round.forEach(m => visited.add(m.id));
    let best: Assignments = {};
    let count = 0;
    for (const [date, slots] of byDay) {
      if (slots.length <= count || roundDateIssue(match,date,matches,assignments)) continue;
      const trial = { ...assignments };
      let placed = 0;
      for (const m of round) {
        const slot = place(m,slots,trial);
        if (slot) { trial[m.id] = slot; placed++; }
        if (placed === slots.length) break;
      }
      if (placed > count) { best = trial; count = placed; }
      if (count === round.length) break;
    }
    Object.assign(assignments,best);
  }
  return assignments;
}

export function unassignMatch(matches: ScheduleMatch[], assignments: Assignments, id: string, fixedMatchIds: string[] = []): Assignments {
  if (matches.some(m => m.id === id && m.score)) return assignments;
  const removed = new Set([id]);
  for (const match of matches) {
    if (!match.score && match.after.some(parent => removed.has(parent))) removed.add(match.id);
  }
  const fixed = new Set(fixedMatchIds);
  return Object.fromEntries(Object.entries(assignments).filter(([key]) => !removed.has(key) || (key !== id && fixed.has(key))));
}
export function removeDrawFromProgramming(state: { plans: Programming[]; selected: string }, drawId: string) {
  const keep = (key: string) => !key.startsWith(drawId + ':');
  const clean = (items: Assignments) => Object.fromEntries(Object.entries(items).filter(([key]) => keep(key)));
  const plans = state.plans.flatMap(plan => {
    if (!plan.drawIds.includes(drawId)) return [plan];
    const drawIds = plan.drawIds.filter(id => id !== drawId);
    if (!drawIds.length) return [];
    return [{ ...plan, drawIds, assignments: clean(plan.assignments),
      fixedMatchIds: plan.fixedMatchIds?.filter(keep),
      moves: plan.moves?.map(move => ({ ...move, before: clean(move.before), after: clean(move.after) }))
        .filter(move => Object.keys(move.before).length || Object.keys(move.after).length) }];
  });
  const selected = state.selected && !plans.some(plan => plan.id === state.selected)
    ? plans[0]?.id ?? '' : state.selected;
  return { plans, selected };
}

export function removeProgramming(plans: Programming[], id: string) {
  const index = plans.findIndex(plan => plan.id === id);
  const remaining = plans.filter(plan => plan.id !== id);
  return { plans: remaining, selected: (remaining[index] ?? remaining.at(-1))?.id ?? '' };
}

export function canCreateProgramming(draws: ScheduleDraw[], plans: Programming[]) {
  return draws.some(draw => !draw.finished && !plans.some(plan => plan.drawIds.includes(draw.id)));
}

export function moveDay(plan: Programming, matches: ScheduleMatch[], slots: Turn[], occupied: OccupiedTurn[],
  day: string, target: string, reason: string, cascade: boolean): Programming {
  if (outsideOfficialDates(plan, matches).length) throw Error('Resuelve primero los turnos fuera de las fechas oficiales.');
  if (!reason.trim() || target <= day || target > plan.to) throw Error('Selecciona una fecha posterior dentro del rango y un motivo.');
  const moving = matches.filter(m => !m.score && plan.assignments[m.id]?.date === day);
  if (!moving.length) throw Error('No quedan partidos pendientes en esta jornada.');
  const affected = new Set(moving.map(m => m.jornada?.draw));
  if (cascade) {
    const later = matches.filter(m => !m.score && plan.assignments[m.id]?.date > day);
    const shiftFinals = later.some(m => m.jornada?.final && affected.has(m.jornada.draw));
    moving.push(...later.filter(m => affected.has(m.jornada?.draw) || (shiftFinals && m.jornada?.final)));
  }
  const assignments = { ...plan.assignments };
  const before: Assignments = {}, after: Assignments = {};
  for (const m of moving) {
    before[m.id] = assignments[m.id];
    delete assignments[m.id];
  }
  const delta = Date.parse(target) - Date.parse(day);
  const allowed = selectedTurns(slots, plan.courts, plan.times);
  for (const [, rows] of agendaDays(moving, before)) {
    for (const m of rows) {
      const old = before[m.id];
      const date = new Date(Date.parse(old.date) + delta).toISOString().slice(0,10);
      if (date > plan.to) throw Error('Edita las fechas oficiales del campeonato para incluir las rondas posteriores.');
      const cost = (t: Turn) => Number(t.time !== old.time) * 2 + Number(t.court !== old.court);
      const turn = allowed.filter(t => t.date === date).sort((a,b) => cost(a)-cost(b))
        .find(t => !scheduleIssue(m, t, matches, assignments, allowed, occupied, 0, true));
      if (!turn) throw Error('Sin turno compatible para ' + m.label + ' el ' + date + '. Revisa las canchas, horarios y rondas posteriores.');
      assignments[m.id] = after[m.id] = turn;
    }
  }
  return { ...plan, assignments, moves: [...(plan.moves ?? []), { reason: reason.trim(), before, after }] };
}


export function agendaDays(matches: ScheduleMatch[], assignments: Assignments) {
  const days = new Map<string, ScheduleMatch[]>();
  const sorted = [...matches].sort((a,b) => {
    const x = assignments[a.id], y = assignments[b.id];
    if (!x || !y) return Number(!!y) - Number(!!x);
    return bounds(x).start - bounds(y).start || x.court.localeCompare(y.court, 'es', { numeric: true });
  });
  for (const match of sorted) {
    const day = assignments[match.id]?.date ?? '';
    if (!days.has(day)) days.set(day, []);
    days.get(day)!.push(match);
  }
  return [...days];
}


export function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function programmingDates(draw: ScheduleDraw): OfficialDates | null {
  const from = draw.startsAt?.slice(0, 10) ?? '';
  const to = draw.endsAt?.slice(0, 10) ?? '';
  return validCalendarDate(from) && validCalendarDate(to) && from <= to ? { from, to } : null;
}

// The local range is a derived calendar envelope, never an independent choice.
export function synchronizeProgrammingDates(plan: Programming, draws: ScheduleDraw[]): Programming {
  if (!plan.drawIds.length) return plan;
  const ranges = plan.drawIds.map(id => {
    const draw = draws.find(item => item.id === id);
    return draw ? programmingDates(draw) : null;
  });
  const valid = ranges.filter((range): range is OfficialDates => range !== null);
  const from = valid.length === ranges.length ? valid.map(range => range.from).sort()[0] : '';
  const to = valid.length === ranges.length ? valid.map(range => range.to).sort().at(-1)! : '';
  if (plan.from === from && plan.to === to) return plan;
  return { ...plan, from, to, confirmed: false };
}

export function officialDateIssue(match: ScheduleMatch, date: string): string | null {
  const range = match.officialDates;
  if (range === undefined) return null;
  if (!range) return 'El campeonato no tiene fechas oficiales válidas.';
  return date < range.from || date > range.to ? 'Fecha fuera del período oficial del campeonato.' : null;
}

export function outsideOfficialDates(plan: Programming, matches: ScheduleMatch[]) {
  return matches.filter(m => plan.assignments[m.id] && officialDateIssue(m, plan.assignments[m.id].date));
}

// Never discard a protected turn automatically, including historical results.
export function releaseOutsideDates(plan: Programming, matches: ScheduleMatch[]) {
  const outside = outsideOfficialDates(plan, matches);
  if (outside.some(m => m.score || plan.fixedMatchIds?.includes(m.id)))
    throw Error('Hay partidos jugados o turnos aceptados fuera del período oficial. Corrige las fechas o quita la aceptación antes de liberar turnos.');
  const assignments = { ...plan.assignments };
  for (const m of outside) delete assignments[m.id];
  return { next: { ...plan, assignments, confirmed: false }, removed: outside.length };
}
