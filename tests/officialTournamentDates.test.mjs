import assert from 'node:assert/strict';
import test from 'node:test';
import {
  startProgramming, newProgramming, selectProgrammingDraws, matchesForProgramming, proposeSchedule,
  scheduleIssue, canConfirmSchedule, outsideOfficialDates, releaseOutsideDates, synchronizeProgrammingDates,
  programmingDates, moveDay, turnsForDraw,
} from '../src/features/tournaments/domain/mastersSchedule.ts';

const game = id => ({ id, label: id, players: [id], after: [] });
const draw = (id, from, to, match = game(id)) => ({ id, label: id, startsAt: from, endsAt: to, matches: [match] });
const slot = date => ({ date, court: 'A', time: '10:15-12:00' });
const draft = newProgramming('p', 'P', '2026-12-16');
const a = draw('a', '2026-12-20', '2026-12-22');
const b = draw('b', '2026-12-23', '2026-12-25');

test('direct entry and restoration derive dates exclusively from the official period', () => {
  const p = startProgramming([a], [], draft, 'a');
  assert.equal(p.from, '2026-12-20');
  assert.equal(p.to, '2026-12-22');
  const restored = startProgramming([a], [{...p, from: '2026-12-16', to: '2026-12-17'}], draft, 'a');
  assert.equal(restored.from, p.from);
  assert.equal(restored.to, p.to);
  assert.equal(programmingDates(draw('x', '2026-02-30', '2026-03-02')), null);
  assert.equal(startProgramming([draw('x', undefined, undefined)], [], draft, 'x').from, '');
});

test('shared planning uses calendar envelope but each match must respect its own dates', () => {
  const p = selectProgrammingDraws(draft, [a,b], ['a','b'], []);
  assert.equal(p.from, a.startsAt);
  assert.equal(p.to, b.endsAt);
  const matches = matchesForProgramming([a,b], p.drawIds);
  const slots = [slot('2026-12-20'), slot('2026-12-23')];
  assert.deepEqual(proposeSchedule(matches, slots, [], 0), {a: slots[0], b: slots[1]});
  assert.match(scheduleIssue(matches[1], slots[0], matches, {}, slots, [], 0), /oficial/);
  assert.equal(canConfirmSchedule({...p, assignments: {a:slots[1], b:slots[0]}}, matches, slots, []), false);
  assert.throws(() => moveDay({...p, courts:['A'], times:[slots[0].time], assignments:{a:slots[0]}}, matches, slots, [], slots[0].date, slots[1].date, 'Lluvia', false), /Sin turno compatible/);
});

test('date changes preserve compatible turns and explicitly release only incompatible pending turns', () => {
  const old = selectProgrammingDraws(draft, [a,b], ['a','b'], []);
  const p = {...old, confirmed:true, assignments:{a:slot('2026-12-20'), b:slot('2026-12-24')}};
  const updated = [draw('a','2026-12-21','2026-12-22'), b];
  const matches = matchesForProgramming(updated,p.drawIds);
  const next = synchronizeProgrammingDates(p,updated);
  assert.deepEqual(next.assignments,p.assignments);
  assert.equal(next.confirmed,false);
  assert.deepEqual(outsideOfficialDates(next,matches).map(m=>m.id),['a']);
  assert.deepEqual(releaseOutsideDates(next,matches).next.assignments,{b:p.assignments.b});
  assert.throws(()=>releaseOutsideDates({...next,fixedMatchIds:['a']},matches),/aceptados/);
  assert.throws(()=>releaseOutsideDates(next,matches.map(m=>m.id==='a'?{...m,score:'4-1'}:m)),/jugados/);
});

test('expansion preserves assigned turns and enables later dates', () => {
  const p = {...startProgramming([a],[],draft,'a'), assignments:{a:slot('2026-12-20')}};
  const updated = [{...a,endsAt:'2026-12-27'}];
  const next = synchronizeProgrammingDates(p,updated);
  assert.deepEqual(next.assignments,p.assignments);
  assert.equal(next.to,'2026-12-27');
  assert.equal(scheduleIssue(matchesForProgramming(updated,['a'])[0],slot('2026-12-27'),[],{},[slot('2026-12-27')],[],0),null);
});


test('removing a draw preserves only the remaining draw history and assignments', () => {
  const plan = selectProgrammingDraws(draft, [a,b], ['a','b'], []);
  const before = {a:slot('2026-12-20'),b:slot('2026-12-23')};
  const after = {a:slot('2026-12-21'),b:slot('2026-12-24')};
  const stored = {...plan,assignments:after,fixedMatchIds:['a','b'],moves:[{reason:'Lluvia',before,after}]};
  const remaining = selectProgrammingDraws(stored,[a,b],['b'],[]);
  assert.deepEqual(remaining.assignments,{b:after.b});
  assert.deepEqual(remaining.fixedMatchIds,['b']);
  assert.deepEqual(remaining.moves,[{reason:'Lluvia',before:{b:before.b},after:{b:after.b}}]);
});
test('server catalog provides the turn without consulting browser storage', () => {
  const plan = {...selectProgrammingDraws(draft,[a,b],['a','b'],[]),assignments:{a:slot('2026-12-20')}};
  assert.deepEqual(turnsForDraw([plan],'a'),plan.assignments);
  assert.deepEqual(turnsForDraw([plan],'unknown'),{});
});
