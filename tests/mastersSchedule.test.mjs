import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const compiled = await build({ entryPoints: [fileURLToPath(new URL('../src/features/tournaments/domain/mastersSchedule.ts', import.meta.url))],
  bundle: true, write: false, format: 'esm' });
const { matchesForProgramming, newProgramming, programmingLabel, proposeSchedule, scheduleIssue, selectProgrammingDraws, storeProgramming, unassignMatch } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
test('deleting a championship removes exclusive schedules and clears selection', async () => {
  const { removeDrawFromProgramming: remove } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const plan = { id: 'p', drawIds: ['a'], assignments: {} };
  assert.deepEqual(remove({ plans: [plan], selected: 'p' }, 'a'), { plans: [], selected: '' });
  const other = { ...plan, id: 'q', drawIds: ['b'] };
  assert.deepEqual(remove({ plans: [plan, other], selected: 'p' }, 'a'), { plans: [other], selected: 'q' });
});

test('shared programming retains other draws, turns, locks and moves', async () => {
  const { removeDrawFromProgramming: remove } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const assignments = { 'a:1:0': turn('A'), 'ab:1:0': turn('B') };
  const plan = { id: 'p', drawIds: ['a','ab'], assignments, fixedMatchIds: Object.keys(assignments),
    moves: [{ before: assignments, after: assignments }] };
  const result = remove({ plans: [plan], selected: 'p' }, 'a');
  const remaining = { 'ab:1:0': turn('B') };
  assert.deepEqual(result, { selected: 'p', plans: [{ id: 'p', drawIds: ['ab'], assignments: remaining,
    fixedMatchIds: ['ab:1:0'], moves: [{ before: remaining, after: remaining }] }] });
});

const turn = (court, time = '10:15-12:00') => ({ date: '2026-12-20', court, time });
const match = (id, players, after = []) => ({ id, label: id, players, after });

test('court and hour selection constrains a balanced round, including an empty selection', async () => {
  const { selectedTurns } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
  const hours = ['08:15-10:00','10:15-12:00','12:15-14:00','16:15-18:00'];
  const all = hours.flatMap(time => ['A','B','C'].map(c => turn(c,time)));
  assert.deepEqual(selectedTurns(all,['A'],[]), []);
  const fresh = newProgramming('new','Nuevo','2026-12-20');
  assert.deepEqual(selectedTurns(all, ['A'], fresh.times), []);
  assert.deepEqual(selectedTurns(all, ['A'], [hours[1]]), [turn('A', hours[1])]);
  const slots = selectedTurns(all,['A','B'],hours.filter((_, i) => i !== 1));
  const games = ['a','b','c'].map(id => ({ ...match(id,[]), jornada: { draw:'d', round:1, final:false } }));
  const result = proposeSchedule(games,slots,[],0);
  assert.deepEqual([result.a, result.b], [turn('A',hours[0]), turn('B',hours[3])]);
  assert.equal(result.c.time,hours[2]);
});

test('Friday final must follow all three rounds and no qualifier can move past it', async () => {
  const { roundDateIssue } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const games = [1,2,3,4].map(round=>({...match(String(round),[]),jornada:{draw:'rr',round,final:round===4}}));
  const assigned = Object.fromEntries(games.map((m,i)=>[m.id,{...turn('A'),date:'2026-12-'+(15+i)}]));
  const [,,third,final] = games;
  assert.ok(roundDateIssue(final,'2026-12-16',games,assigned));
  assert.ok(roundDateIssue(final,'2026-12-17',games,assigned));
  assert.equal(roundDateIssue(final,'2026-12-18',games,assigned),null);
  assert.ok(roundDateIssue(third,'2026-12-19',games,assigned));
  assigned['3'].time='22:15-01:00';
  const early = {...assigned['4'],time:'00:15-02:00'};
  assert.match(scheduleIssue(final,early,games,assigned,[early],[],0,true,true),/otra ronda/);
  delete assigned['3'];
  assert.match(roundDateIssue(final,'2026-12-18',games,assigned),/pendientes/);
});

test('confirmation requires a complete conflict-free draft and preserves turns when reopened', async () => {
  const { canConfirmSchedule } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const slot = turn('A');
  const plan = newProgramming('p','Masters',slot.date);
  const games = [match('a',['Ana'])];
  const valid = (draft, busy=[]) => canConfirmSchedule(draft,games,[slot],busy);
  assert.equal(valid(plan),false);
  plan.assignments.a = slot;
  assert.equal(valid(plan),true);
  assert.equal(valid(plan,[{...slot,players:[]}]),false);
  const [saved] = JSON.parse(JSON.stringify(storeProgramming([plan],{...plan,confirmed:true})));
  assert.equal(valid(saved),false);
  const [reopened] = storeProgramming([saved],{...saved,confirmed:false});
  assert.deepEqual(reopened.assignments,plan.assignments);
  assert.equal(valid(reopened),true);
});

test('manual day change honors round order, occupied courts and players', () => {
  const games = ['a','b','c'].map((id,i)=>({...match(id,[id]),jornada:{draw:'d',round:i===2?2:1,final:false}}));
  const next = {...turn('A'),date:'2026-12-21'};
  const later = {...next,date:'2026-12-22'};
  const check = (slot, busy=[])=>scheduleIssue(games[0],slot,games,{b:turn('A'),c:later},[next,later],busy,0,true,true);
  assert.equal(check(next),null);
  assert.match(check(later),/ronda/);
  assert.match(check(next,[{...next,players:[]}]),/cancha/);
  assert.match(check(next,[{...next,court:'B',players:['a']}]),/jugador/);
});

test('rounds stay together and joint finals have an exclusive day, including manual edits', () => {
  const game = (id, draw, round, final = false) => ({ ...match(id, []), jornada: { draw, round, final } });
  const games = [game('q1','a',1), game('q2','a',1), game('s','a',2), game('f','a',3,true), game('g','b',2,true)];
  const slots = [20,21,22].flatMap(day => ['A','B'].map(court => ({ ...turn(court), date: '2026-12-' + day })));
  const assigned = proposeSchedule(games, slots, [], 0);
  assert.deepEqual(games.map(g => assigned[g.id].date), [20,20,21,22,22].map(day => '2026-12-' + day));
  assert.match(scheduleIssue(games[1], slots[2], games, { q1: slots[0] }, slots, [], 0, true), /ronda/);
  assert.match(scheduleIssue(games[2], slots[5], games, { g: slots[4] }, slots, [], 0, true), /finales/);
  assert.equal(proposeSchedule(games, slots.slice(0,4), [], 0).f, undefined);
});

test('deleting a draft keeps its neighbors intact and handles the last draft', async () => {
  const { removeProgramming } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
  const plans = ['a', 'b', 'c'].map(id => newProgramming(id, id, '2026-12-20'));
  assert.deepEqual(removeProgramming(plans, 'b'), { plans: [plans[0], plans[2]], selected: 'c' });
  assert.equal(removeProgramming(plans, 'c').selected, 'b');
  assert.deepEqual(removeProgramming([plans[0]], 'a'), { plans: [], selected: '' });
  assert.equal(plans.length, 3);
});

test('independent named drafts keep their own draws, dates and courts', () => {
  const draws = [
    { id: 'masters-a', label: 'Masters A', matches: [match('a:1', ['Ana'])] },
    { id: 'copa-b', label: 'Copa B', matches: [match('b:1', ['Luis'])] },
    { id: 'liga-c', label: 'Liga C', matches: [match('c:1', ['José'])] },
  ];
  const day = '2026-12-20';
  assert.throws(() => newProgramming('empty', '  ', day), /nombre/);
  const first = selectProgrammingDraws(newProgramming('p1', ' Jornada ', day), draws, ['masters-a', 'copa-b', 'copa-b'], []);
  const other = selectProgrammingDraws(newProgramming('p2', 'Liga', day), draws, ['liga-c'], [first]);
  assert.throws(() => selectProgrammingDraws(other, draws, ['masters-a'], [first, other]), /otra programación/);
  assert.equal(first.name, 'Jornada');
  assert.equal(programmingLabel(first, draws), 'Masters A + Copa B');
  assert.equal(programmingLabel({ ...first, customName: 'Anterior' }, draws), 'Masters A + Copa B');
  assert.equal(newProgramming('p', 'P', '2026-12-31').to, '2027-01-01');
  assert.equal(first.rest, 0);
  assert.equal(programmingLabel(other, draws), 'Liga C');
  assert.equal(programmingLabel(newProgramming('p3', 'Programación 3', day), draws), 'Programación 3');
  assert.deepEqual(matchesForProgramming(draws, first.drawIds).map(p => p.id), ['a:1', 'b:1']);
  const updated = { ...first, to: '2026-12-21', courts: ['Cancha 2'], assignments: { 'a:1': turn('Cancha 2'), 'b:1': turn('Cancha 1') } };
  const saved = JSON.parse(JSON.stringify(storeProgramming([first, other], updated)));
  assert.deepEqual(saved, [updated, other]);
  const reduced = selectProgrammingDraws(saved[0], draws, ['copa-b', 'missing'], saved);
  assert.deepEqual(selectProgrammingDraws(other, draws, ['masters-a'], [reduced, other]).drawIds, ['masters-a']);
  assert.deepEqual(reduced.drawIds, ['copa-b']);
  assert.deepEqual(reduced.assignments, { 'b:1': turn('Cancha 1') });
  assert.deepEqual(saved[1], other);
  assert.deepEqual(draws.map(draw => draw.matches[0].id), ['a:1', 'b:1', 'c:1']);
});

test('parallel categories can use different courts but not a shared player', () => {
  const matches = [match('a', ['José Pérez']), match('b', ['Ana']), match('c', [' jose  perez '])];
  const slots = [turn('Cancha 1'), turn('Cancha 2'), turn('Cancha 3'), turn('Cancha 1', '12:15-14:00')];
  const assigned = proposeSchedule(matches, slots, [], 15);
  assert.deepEqual(assigned, { a: slots[0], b: slots[1], c: slots[3] });
  assert.match(scheduleIssue(matches[1], slots[0], matches, assigned, slots, [], 15), /cancha/);
  assert.match(scheduleIssue(matches[2], slots[2], matches, assigned, slots, [], 15), /jugador/);
});

test('existing reservations block courts and their players even on another court', () => {
  const slots = [turn('Cancha 1'), turn('Cancha 2')];
  const occupied = [{ ...slots[0], players: ['Ana'] }];
  const matches = [match('a', ['Ana']), match('b', ['Luis'])];
  assert.deepEqual(proposeSchedule(matches, slots, occupied, 0), { b: slots[1] });
  assert.match(scheduleIssue(matches[0], slots[1], matches, {}, slots, occupied, 0), /jugador ya tiene una reserva/);
});

test('a one-court schedule respects round order and keeps insufficient slots unassigned', () => {
  const slots = [turn('Cancha 1'), turn('Cancha 1', '12:15-14:00'), turn('Cancha 1', '14:15-16:00')];
  const matches = [match('semi', ['Ana', 'Luis']), match('final', ['Ana', 'Luis', 'Leo'], ['semi'])];
  const assigned = proposeSchedule(matches, slots, [], 30);
  assert.deepEqual(assigned, { semi: slots[0], final: slots[2] });
  assert.match(scheduleIssue(matches[0], slots[1], matches, assigned, slots, [], 30), /ronda siguiente/);
  assert.deepEqual(unassignMatch(matches, assigned, 'semi'), {});
  assert.deepEqual(proposeSchedule(matches, [slots[0]], [], 30), { semi: slots[0] });
});

test('programming selected championships leaves an unselected draw and its results untouched', () => {
  const excluded = { id: 'other', label: 'Otro cuadro', matches: [match('other:1', ['Ana'])], results: { 1: { winner: 0 } } };
  const draws = [
    { id: 'singles', label: 'Singles', startsAt: '2026-12-20', endsAt: '2026-12-20', matches: [match('singles:1', ['Ana', 'Luis'])] },
    { id: 'teams', label: 'Equipos', startsAt: '2026-12-20', endsAt: '2026-12-20', matches: [match('teams:1', ['Ana', 'José'])] },
    excluded,
  ];
  const slots = [turn('Cancha 1'), turn('Cancha 2'), turn('Cancha 2', '12:15-14:00')];
  const selected = matchesForProgramming(draws, ['singles', 'teams']);
  assert.deepEqual(proposeSchedule(selected, slots, [], 15), { 'singles:1': slots[0], 'teams:1': slots[2] });
  assert.deepEqual(excluded.results, { 1: { winner: 0 } });
  assert.equal(excluded.matches[0].id, 'other:1');
});

test('a refreshed calendar rejects a previously proposed slot that became occupied', () => {
  const slots = [turn('Cancha 1'), turn('Cancha 2')];
  const matches = [match('m', ['Ana'])];
  const original = proposeSchedule(matches, slots, [], 0);
  assert.equal(original.m, slots[0]);
  const refreshed = [slots[1]];
  const occupied = [{ ...slots[0], players: ['Luis'] }];
  assert.match(scheduleIssue(matches[0], original.m, matches, original, refreshed, occupied, 0), /no está disponible/);
  assert.deepEqual(proposeSchedule(matches, refreshed, occupied, 0), { m: slots[1] });
});

test('a manually assigned final can be fixed first and the proposal schedules its ancestors before it', () => {
  const slots = [turn('Cancha 1', '08:15-10:00'), turn('Cancha 1'), turn('Cancha 1', '12:15-14:00'), turn('Cancha 1', '14:15-16:00')];
  const matches = [
    match('other', ['Sofía']),
    match('first', ['Ana', 'Luis']),
    match('semi', ['Ana', 'Luis', 'Beatriz'], ['first']),
    match('final', ['Ana', 'Luis', 'Beatriz', 'Leo'], ['semi']),
  ];
  assert.match(scheduleIssue(matches[3], slots[2], matches, {}, slots, [], 15), /ronda anterior/);
  assert.equal(scheduleIssue(matches[3], slots[2], matches, {}, slots, [], 15, true), null);
  const existing = { final: slots[2] };
  assert.deepEqual(proposeSchedule(matches, slots, [], 15, existing), {
    final: slots[2], first: slots[0], semi: slots[1], other: slots[3],
  });
  assert.deepEqual(existing, { final: slots[2] });
});

test('proposing only pending matches preserves previous assignments even if no earlier slot fits', () => {
  const early = turn('Cancha 1');
  const late = turn('Cancha 1', '12:15-14:00');
  const matches = [match('semi', ['Ana']), match('final', ['Ana'], ['semi']), match('other', ['Luis'])];
  const existing = { final: early, other: late };
  assert.deepEqual(proposeSchedule(matches, [early, late], [], 15, existing), existing);
  assert.match(scheduleIssue(matches[1], early, matches, existing, [early, late], [], 15), /ronda anterior/);
  const all = { semi: early, final: late };
  assert.deepEqual(unassignMatch(matches, all, 'semi', ['final']), { final: late });
});
test('new programming requires at least one unassigned drawn bracket', async () => {
  const { canCreateProgramming } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
  const plans = [{ drawIds: ['a'] }];
  assert.equal(canCreateProgramming([], []), false);
  assert.equal(canCreateProgramming([{ id: 'a' }], plans), false);
  assert.equal(canCreateProgramming([{ id: 'a' }, { id: 'b' }], plans), true);
});
test('programming title follows championship renames even for old custom titles', () => {
  const plan = { drawIds: ['a'], customName: 'Anterior' };
  const draws = [{ id: 'a', label: 'Master 1' }];
  assert.equal(programmingLabel(plan, draws), 'Master 1');
  draws[0].label = 'Master CTQ';
  assert.equal(programmingLabel(plan, draws), 'Master CTQ');
});

test('agenda groups by date, time and numeric court, keeps scores and puts pending last', async () => {
  const { agendaDays } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const games = ['a','b','c','d','e'].map(id => match(id, []));
  games[2].score = '6-4';
  const slots = { a: turn('Cancha 10'), b: turn('Cancha 2'), c: turn('Cancha 1','14:15-16:00'),
    d: { ...turn('Cancha 3'), date: '2026-12-19' } };
  const days = agendaDays(games, slots);
  assert.deepEqual(days.map(([day, rows]) => [day, rows.map(m => m.id)]),
    [['2026-12-19',['d']], ['2026-12-20',['b','a','c']], ['', ['e']]]);
  assert.equal(days[1][1][2].score, '6-4');
  assert.deepEqual(proposeSchedule([games[2]], [slots.a], [], 0), {});
});

test('championship, roster and alternate names share title case and initials', async () => {
  const source = await build({ entryPoints: ['src/features/tournaments/domain/tournamentDraw.ts'], bundle: true, write: false, format: 'esm' });
  const { formatDisplayName } = await import('data:text/javascript;base64,' + Buffer.from(source.outputFiles[0].text).toString('base64'));
  assert.equal(formatDisplayName('  master  1 '), 'Master 1');
  assert.equal(formatDisplayName('ctq rr'), 'CTQ RR');
  assert.equal(formatDisplayName("marÍA-josÉ o'neil"), "María-José O'Neil");
});
test('rain moves pending matches and later rounds without mutating the draft or completed games', async () => {
  const { moveDay } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const slot = (date,court='A') => ({ ...turn(court), date: '2026-12-' + date });
  const games = ['done','semi','final'].map((id,i) => ({ ...match(id,[],i===2 ? ['done','semi'] : []),
    jornada: { draw:'a', round:i===2 ? 2 : 1, final:i===2 } }));
  games[0].score = '6-1, 6-0';
  const plan = { ...newProgramming('p','Copa',slot(20).date), to:slot(22).date, courts:['A'], times:[slot(20).time],
    fixedMatchIds:['semi'], assignments:{done:slot(20,'B'),semi:slot(20),final:slot(21)} };
  const run = (cascade,occupied=[]) => moveDay(plan,games,[slot(21),slot(22)],occupied,slot(20).date,slot(21).date,'Lluvia',cascade);
  assert.throws(() => run(false), /compatible/);
  assert.throws(() => run(true,[{...slot(21),players:[]}]), /compatible/);
  const next = run(true);
  assert.deepEqual(next.assignments,{done:slot(20,'B'),semi:slot(21),final:slot(22)});
  assert.deepEqual(next.fixedMatchIds,['semi']);
  assert.equal(next.moves[0].reason,'Lluvia');
  assert.equal(plan.assignments.semi.date,slot(20).date);
});
