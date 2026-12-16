import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints:['src/features/tournaments/domain/roundRobin.ts'],bundle:true,write:false,format:'esm' });
const { decideTie, invalidateTies, championshipFinish, standings, championshipMatches, validateQualifiers, finalsStarted, finalPreview, bestNextPlaces, maxDirect } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const draw = (size,groups,qualifiers) => ({
  format:'rr', slots:Array.from({length:size},(_,i)=>({name:'P'+i})), groups, qualifiers, results:{},
});
test('RR preview reflects group count, final rounds and byes', () => {
  assert.match(finalPreview(2,0), /tabla de posiciones/);
  assert.match(finalPreview(2,1), /2 clasificados · Final directa/);
  assert.match(finalPreview(2,2), /4 clasificados · Semifinales y final/);
  assert.match(finalPreview(3,2), /Cuartos, semifinales y final · 2 BYE/);
});
function complete(d) {
  for (const m of championshipMatches(d)) {
    const [a,b] = m.slots;
    d.results[m.id] = { winner: Math.min(a,b), score: a<b ? '6-3, 6-2' : '3-6, 2-6' };
  }
  return d;
}
test('three groups of four: two direct qualifiers plus two best thirds', () => {
  assert.equal(maxDirect(12,3),2);
  assert.throws(() => validateQualifiers(12,3,3));
  assert.match(finalPreview(3,2,true), /6 directos .* 2 mejores terceros .*8 clasificados/);
  assert.match(finalPreview(3,1,true), /el mejor segundo/);
  const d = complete({...draw(12,3,2),bestNext:true});
  assert.equal(bestNextPlaces(d).tied,true);
  assert.equal(championshipMatches(d).length,18);
  d.tieOrder = [10,6,2];
  assert.deepEqual(bestNextPlaces(d).slots,[10,6]);
  delete d.tieOrder;
  for (const match of championshipMatches(d)) {
    const [a,b] = match.slots;
    if (Math.min(a,b) === 2) d.results[match.id].score = a===2 ? '6-4, 6-4' : '4-6, 4-6';
  }
  assert.deepEqual(bestNextPlaces(d).slots,[6,10]);
  const finals = championshipMatches(d).slice(18);
  assert.equal(finals.length,7);
  const pairs = finals.slice(0,4).map(m=>m.slots);
  assert.deepEqual(new Set(pairs.flat()), new Set([0,1,4,5,6,8,9,10]));
  for (const [a,b] of pairs) assert.notEqual(Math.floor(a/4),Math.floor(b/4));
});

const scheduleBundle = await build({stdin:{contents: `
  export { scheduleMatches } from './src/features/tournaments/domain/tournamentSchedule';
  export { proposeSchedule, scheduleIssue } from './src/features/tournaments/domain/mastersSchedule';
`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm'});
const {scheduleMatches, proposeSchedule, scheduleIssue} = await import('data:text/javascript;base64,' + Buffer.from(scheduleBundle.outputFiles[0].text).toString('base64'));
const days = Array.from({length:6},(_,i)=>'2027-01-1'+i);
const turns = days.flatMap(date=>['A','B','C'].flatMap(court=>['08:15-10:00','10:15-12:00'].map(time=>({date,court,time}))));

test('schedule 18 group matches and 7 finals across six days; resolving ties preserves turns',()=>{
  const d = {...draw(12,3,2),title:'Masters',id:'rr',drawn:true,bestNext:true};
  const rows = scheduleMatches(d);
  assert.equal(rows.length,25);
  assert.ok(rows.slice(18).every(m=>m.provisional));
  assert.match(rows[18].stage,/Cuartos/);
  assert.match(rows[22].stage,/Semifinales/);
  assert.match(rows[24].stage,/Final/);
  const assigned = proposeSchedule(rows,turns,[],0);
  assert.equal(new Set(Object.values(assigned).map(t=>JSON.stringify(t))).size,25);
  assert.deepEqual(days.map(day=>Object.values(assigned).filter(t=>t.date===day).length),[6,6,6,4,2,1]);
  for (const row of rows) assert.equal(assigned[row.id].date,days[row.jornada.round-1]);
  complete(d);
  assert.ok(scheduleMatches(d)[18].provisional);
  d.tieOrder = [10,6,2];
  const resolved = scheduleMatches(d);
  assert.deepEqual(resolved.map(m=>m.id),rows.map(m=>m.id));
  assert.ok(resolved.slice(18,22).every(m=>!m.provisional && m.label.includes('P')));
  assert.deepEqual(proposeSchedule(resolved,turns,[],0,assigned),assigned);
});

test('provisional playoffs require group turns and respect possible qualifiers in other bookings',()=>{
  const rows = scheduleMatches({...draw(12,3,2),drawn:true,bestNext:true});
  const target = rows[18], slot = turns[18];
  assert.match(scheduleIssue(target,slot,rows,{},turns,[],0),/Primero programa/);
  const assigned = proposeSchedule(rows,turns,[],0);
  const blocked = {...assigned[target.id],court:'D',players:['P11']};
  assert.match(scheduleIssue(target,assigned[target.id],rows,assigned,turns,[blocked],0),/reserva/);
  assert.equal(Object.keys(proposeSchedule(rows,turns.slice(0,30),[],0)).length,24);
});

test('RR final closes only after recording it and correction swaps podium',()=>{
  const d = complete(draw(4,2,1));
  assert.equal(championshipFinish(d),null);
  d.results[3] = {winner:0,score:'6-2, 6-1'};
  assert.deepEqual(championshipFinish(d),[{champion:'P0',runnerUp:'P2',score:'6-2, 6-1',group:0}]);
  d.results[3] = {winner:2,score:'2-6, 1-6'};
  assert.deepEqual(championshipFinish(d),[{champion:'P2',runnerUp:'P0',score:'2-6, 1-6',group:0}]);
});
test('pure RR closes per group; elimination uses the final score',()=>{
  const groups = complete(draw(4,2,0));
  assert.deepEqual(championshipFinish(groups).map(row=>row.champion),['P0','P2']);
  const d = {...draw(2,1,0),format:'elimination'};
  assert.equal(championshipFinish(d),null);
  d.results[1]={winner:1,score:'2–3'};
  assert.deepEqual(championshipFinish(d),[{champion:'P1',runnerUp:'P0',score:'2–3',group:0}]);
});

test('eight singles: group standings, crossed semis, final and correction lock',()=>{
  const d = draw(8,2,2);
  assert.equal(championshipMatches(d).length,12);
  complete(d);
  const table = standings(d)[0];
  assert.equal(table.rows[0].won,3);
  assert.equal(table.rows[0].games,36);
  const finals = championshipMatches(d).slice(12);
  assert.deepEqual(finals.map(m=>m.slots),[[0,5],[4,1],undefined]);
  assert.deepEqual(finals[2].winners,[13,14]);
  assert.equal(finalsStarted(d),false);
  d.results[13]={winner:0,score:'W.O.'};
  assert.equal(finalsStarted(d),true);
});
function cyclicGroups() {
  const d = draw(6,2,1);
  for (const m of championshipMatches(d)) {
    const [a,b] = m.slots;
    const winner = (a+1)%3 === b%3 ? a : b;
    d.results[m.id] = {winner,score:winner===a?'6-4, 6-4':'4-6, 4-6'};
  }
  return d;
}
test('manual decision requires a reason and a permutation of only the tied players',()=>{
  const [tie] = standings(cyclicGroups())[0].ties;
  assert.throws(()=>decideTie(tie,'manual',[1,2,0],'  '),/motivo/);
  for (const order of [[1,2],[1,1,0],[3,2,0]]) {
    assert.throws(()=>decideTie(tie,'manual',order,'Presencial'),/posiciones/);
  }
  const decision = decideTie(tie,'manual',[2,0,1],'  Presencial  ');
  assert.equal(decision.reason,'Presencial');
});
test('manual and random decisions resolve independent groups, preserving the other group on corrections',()=>{
  const d = cyclicGroups();
  const [a,b] = standings(d);
  const first = decideTie(a.ties[0],'manual',[2,0,1],'Partido de desempate');
  d.decisions = [first];
  assert.deepEqual(standings(d).map(t=>t.tied),[false,true]);
  assert.equal(championshipMatches(d).length,6);
  const second = decideTie(b.ties[0],'random',[],'',()=>0);
  assert.deepEqual(new Set(second.order),new Set([3,4,5]));
  d.decisions.push(second);
  const saved = JSON.parse(JSON.stringify(d));
  assert.deepEqual(championshipMatches(saved).at(-1).slots,[2,second.order[0]]);
  assert.deepEqual(invalidateTies(saved,0).decisions,[second]);
  assert.deepEqual(invalidateTies(saved,undefined).decisions,d.decisions);
});
test('the best-third cutoff is resolved separately and only after group results',()=>{
  const d = complete({...draw(12,3,2),bestNext:true});
  const tie = bestNextPlaces(d).tie;
  assert.equal(tie.places,2);
  d.decisions=[decideTie(tie,'manual',[10,6,2],'Sorteo presencial')];
  assert.deepEqual(bestNextPlaces(d).slots,[10,6]);
  assert.equal(championshipMatches(d).length,25);
  assert.deepEqual(invalidateTies(d,1).decisions,[]);
});
test('team series tie orders teams, not their players',()=>{
  const d = cyclicGroups();
  d.series = {};
  for (const match of championshipMatches(d)) {
    const side = match.slots.indexOf(d.results[match.id].winner);
    d.series[match.id] = [{side},{side},{side:1-side}];
  }
  d.decisions=[decideTie(standings(d)[0].ties[0],'manual',[1,2,0],'Sorteo presencial')];
  assert.deepEqual(standings(d)[0].rows.map(r=>r.slot),[1,2,0]);
});

test('three-way tie waits for draw, game difference breaks tie then direct meeting',()=>{
  const d = draw(3,1,2);
  for(const m of championshipMatches(d)){
    const [a,b] = m.slots;
    const winner = (a+1)%3===b ? a : b;
    d.results[m.id]={winner,score:winner===a?'6-4, 6-4':'4-6, 4-6'};
  }
  assert.equal(standings(d)[0].tied,true);
  assert.equal(championshipMatches(d).length,3);
  assert.deepEqual(championshipMatches({...d,tieOrder:[2,0,1]})[3].slots,[2,0]);
  d.results[1].score='6-0, 6-0';
  assert.equal(standings(d)[0].tied,false);
  assert.equal(championshipMatches(d).length,4);
});
test('pure RR, uneven final, and invalid qualifier counts',()=>{
  assert.equal(championshipMatches(complete(draw(4,1,0))).length,6);
  const finals = championshipMatches(complete(draw(6,3,1))).slice(3);
  assert.deepEqual(finals[0].slots,[0,-1]);
  assert.throws(()=>validateQualifiers(8,2,5));
  assert.throws(()=>validateQualifiers(8,1,1));
});
test('super tie-break is a set not ten games, WO has no invented games, team rubbers counted',()=>{
  const d=draw(2,1,0);
  d.results[1]={winner:1,score:'6-3, 2-6, [8-10]'};
  const row=standings(d)[0].rows[0];
  assert.equal(row.games,9);
  assert.equal(row.sets,2);
  d.results[1].score='W.O.';
  assert.equal(standings(d)[0].rows[0].games,0);
  d.series={1:[{side:1},{side:0},{side:1}]};
  assert.equal(standings(d)[0].rows[0].sets,2);
});

test('four-game and nine-game championships count completed sets and tiebreak sets in group standings', () => {
  for (const [gamesPerSet, score] of [[4,'4-2, 3-4(5), 4-0'], [9,'9-7, 8-9(5), 9-4']]) {
    const d = {...draw(2,1,0), scoring:{gamesPerSet,bestOf:3,tieBreakPoints:7,decidingSet:'FULL_SET',noAd:false}};
    const match = championshipMatches(d)[0];
    const [a,b] = match.slots;
    d.results[match.id] = {winner:a,score};
    const table = standings(d)[0];
    assert.equal(table.complete,true);
    assert.deepEqual(table.rows.map(row=>[row.slot,row.sets,row.lostSets]),[[a,2,1],[b,1,2]]);
    assert.equal(championshipFinish(d)[0].champion,d.slots[a].name);
  }
});

test('retirement does not count an unfinished long set as a completed set', () => {
  const d = {...draw(2,1,0),scoring:{gamesPerSet:9,bestOf:3,tieBreakPoints:7,decidingSet:'FULL_SET',noAd:false}};
  const match = championshipMatches(d)[0];
  const [a,b] = match.slots;
  d.results[match.id] = {winner:b,score:'9-4, 3-7 RET'};
  const table = standings(d)[0];
  assert.deepEqual(table.rows.map(row=>[row.slot,row.sets,row.lostSets]),[[b,0,1],[a,1,0]]);
});

test('decisive super tiebreak counts as a set but not as games', () => {
  const d = {...draw(2,1,0),scoring:{gamesPerSet:4,bestOf:3,tieBreakPoints:7,decidingSet:'SUPER_TIEBREAK',noAd:false}};
  const match = championshipMatches(d)[0];
  const [a,b] = match.slots;
  d.results[match.id] = {winner:a,score:'4-1, 1-4, [10-8]'};
  assert.deepEqual(standings(d)[0].rows.map(row=>[row.slot,row.sets,row.lostSets,row.games,row.lostGames]),[[a,2,1,5,5],[b,1,2,5,5]]);
});
