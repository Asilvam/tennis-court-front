import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const bundle = await build({entryPoints:['src/features/tournaments/domain/mastersSchedule.ts'],bundle:true,write:false,format:'esm'});
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const game = (id,round = 1,final = false,draw = 'm') => ({
  id, label:id, players:[id], after:[], jornada:{draw,round,final},
});
const turn = (day,court='A',time='10:15-12:00') => ({date:'2026-12-'+day, court, time});
const plan = () => ({...api.newProgramming('p','Masters','2026-12-20'),to:'2026-12-24',drawIds:['m'],courts:['A','B'],times:['10:15-12:00']});
const played = {...game('played'),score:'6-2, 6-4'};

test('regenerate previews changes without touching the original or moving played and accepted matches',()=>{
  const games = [played,game('locked'),game('open'),game('final',2,true)];
  const original = {...plan(),fixedMatchIds:['locked'],assignments:{
    played:turn(20,'D'),locked:turn(20,'C'),open:turn(20,'A'),final:turn(21),
  }};
  const snapshot = structuredClone(original);
  const slots = [turn(20,'A'),turn(20,'B'),turn(21),turn(22)];
  const occupied = [{...turn(20,'A'),players:[]}];
  assert.deepEqual(api.proposeSchedule(games,slots,occupied,0,original.assignments),original.assignments);
  const result = api.regenerateSchedule(original,games,slots,occupied);
  assert.deepEqual(original,snapshot);
  assert.deepEqual(result.assignments,{...original.assignments,open:turn(20,'B')});
  assert.equal(result.changed,1);
  assert.equal(result.pending,0);
  assert.throws(()=>api.regenerateSchedule({...original,confirmed:true},games,slots,occupied));
});

test('regeneration respects selected hours, date range and courts, and reports missing matches',()=>{
  const games = [game('a'),game('f',2,true)];
  const p = {...plan(),assignments:{a:turn(20),f:turn(21)}};
  const result = api.regenerateSchedule(p,games,[turn(19),turn(20,'X'),turn(21,'B','08:15-10:00'),turn(22),turn(25)],[]);
  assert.deepEqual(result.assignments,{a:turn(22)});
  assert.equal(result.pending,1);
  assert.equal(result.changed,2);
});

test('an incomplete first day is skipped for a full round and the finals stay together',()=>{
  const games = [game('a'),game('b'),game('f',2,true),game('g',1,true,'other')];
  const slots = [turn(20),turn(21),turn(21,'B'),turn(22),turn(23),turn(23,'B')];
  const result = api.proposeSchedule(games,slots,[],0);
  assert.deepEqual(games.map(m=>result[m.id].date),[21,21,23,23].map(d=>turn(d).date));
});

test('local storage discards empty drafts and restores protected turns without changing other plans',async()=>{
  const bundle = await build({entryPoints:['src/features/tournaments/services/programmingStorage.ts'],bundle:true,write:false,format:'cjs'});
  const cache = new Map();
  const mod = {exports:{}};
  new Function('module','localStorage',bundle.outputFiles[0].text)(mod,{
    getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value),
  });
  const {savePrograms,restorePrograms,deleteDrawSchedule} = mod.exports;
  const active = {...plan(),fixedMatchIds:['m:1'],assignments:{'m:1':turn(21)}};
  const other = {...plan(),id:'other',drawIds:['n'],confirmed:true};
  savePrograms([active,other,api.newProgramming('empty','Nueva','2026-12-20')]);
  assert.deepEqual(restorePrograms([]).plans,[active,other]);
  deleteDrawSchedule([],'m');
  assert.deepEqual(restorePrograms([]).plans,[other]);
});

test('direct entry selects the origin or reopens its shared programming',()=>{
  const draws = [{id:'m',label:'Masters',matches:[game('a')]},{id:'n',label:'Dobles',matches:[]}];
  const draft = api.newProgramming('new','Nueva','2026-12-20');
  const first = api.startProgramming(draws,[],draft,'m');
  assert.deepEqual(first.drawIds,['m']);
  const both = api.selectProgrammingDraws(first,draws,['m','n'],[]);
  assert.equal(api.programmingLabel(both,draws),'Masters + Dobles');
  assert.equal(api.startProgramming(draws,[both],draft,'n'),both);
  assert.throws(()=>api.startProgramming([{...draws[0],finished:true}],[],draft,'m'));
});

test('available capacity excludes local turns and overlapping reservations',()=>{
  const p = plan();
  p.assignments.a = turn(20);
  const slots = [turn(20),turn(20,'B'),turn(21)];
  const games = [game('a'),game('b'),game('c',2,true)];
  const stats = api.scheduleCapacity(p,games,slots,[{...turn(21,'A','11:00-13:00'),players:[]}]);
  assert.equal(stats.free,1);
  assert.equal(stats.missingTurns,1);
  assert.equal(stats.missingDays,1);
});

test('RR, doubles and teams share dates and a single final day',async()=>{
  const code = await build({entryPoints:['src/features/tournaments/domain/tournamentSchedule.ts'],bundle:true,write:false,format:'esm'});
  const {scheduleMatches} = await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));
  const slots = Array.from({length:12},(_,i)=>({name:'Player '+i}));
  const rr = scheduleMatches({drawn:true,id:'rr',title:'RR',slots,groups:3,format:'rr',qualifiers:2,bestNext:true});
  const base = {drawn:true,groups:1,format:'elimination',slots:slots.slice(0,4).map(s=>({...s,roster:[s,{name:'Pareja '+s.name}]}))};
  const doubles = scheduleMatches({...base,id:'d',title:'Dobles',doubles:true});
  const teams = scheduleMatches({...base,id:'t',title:'Equipos',teamFormat:{rosterSize:2,singles:2,doubles:1}});
  assert.deepEqual([rr.length,doubles.length,teams.length],[25,3,9]);
  assert.equal(api.scheduleCapacity(plan(),[...rr,...doubles,...teams],[],[]).days,6);
  assert.equal(api.scheduleCapacity(plan(),[...doubles,...teams],[],[]).days,2);
});

test('empty plans are not persisted, finished championships cannot enter a new draft',()=>{
  const empty = api.newProgramming('p','Masters','2026-12-20');
  assert.deepEqual(api.savedPlans([empty]),[]);
  const draws = [{id:'m',finished:true,matches:[played]}];
  assert.equal(api.canCreateProgramming(draws,[]),false);
  assert.deepEqual(api.selectProgrammingDraws(empty,draws,['m'],[]).drawIds,[]);
  assert.deepEqual(api.selectProgrammingDraws(plan(),draws,['m'],[]).drawIds,['m']);
});
test('completed without a slot no longer blocks confirmation; previously scheduled results are protected',()=>{
  const p = plan();
  const final = game('f',2,true);
  p.assignments.f = turn(22);
  assert.ok(api.canConfirmSchedule(p,[played,final],[turn(22)],[]));
  p.assignments.played = turn(20);
  assert.throws(()=>api.selectProgrammingDraws(p,[{id:'m',matches:[played]}],[],[]),/jugados/);
  assert.deepEqual(api.unassignMatch([played],p.assignments,'played'),p.assignments);
});
test('filter changes are reversible and protect accepted slots and results',()=>{
  const p = {...plan(),fixedMatchIds:['a'],assignments:{a:turn(21),b:turn(20),played:turn(20)}};
  const games = [game('a'),game('b'),played];
  for (const patch of [{from:turn(21).date},{courts:['B']},{times:[]}]) {
    const {removed,next} = api.reviseFilters(p,games,patch);
    assert.deepEqual(removed,['b']);
    assert.deepEqual(next.assignments,{a:turn(21),played:turn(20)});
    assert.deepEqual(p.assignments.b,turn(20));
  }
  assert.throws(()=>api.reviseFilters(p,games,{from:turn(22).date}),/aceptado/);
});
test('a full day cannot push a later RR round or final ahead of a pending group match',()=>{
  const games = [game('a'),game('b'),game('c',2),game('f',3,true)];
  assert.deepEqual(api.proposeSchedule(games,[turn(20),turn(21),turn(22)],[],0),{a:turn(20)});
});

test('suspended match in agenda uses the scoring format and keeps its stable id when resumed', async () => {
  const code = await build({entryPoints:['src/features/tournaments/domain/tournamentSchedule.ts'],bundle:true,write:false,format:'esm'});
  const {scheduleMatches} = await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));
  for (const gamesPerSet of [4,9]) {
    const scoring = {gamesPerSet,bestOf:3,tieBreakPoints:7,decidingSet:'FULL_SET',noAd:false};
    const d = {id:'s',title:'Prueba',category:'3',drawn:true,format:'elimination',groups:1,scoring,
      slots:[{name:'Ana',category:'3'},{name:'Berta',category:'3'}],results:{},
      suspended:{'1:0':{sets:[[String(gamesPerSet),'1'],['2','1'],['','']],breaks:[['',''],['',''],['','']],superTie:false,ending:'normal',loser:''}}};
    const [match] = scheduleMatches(d);
    assert.equal(match.id,'s:1:0');
    assert.match(match.label,new RegExp('Suspendido · '+gamesPerSet+'-1, 2-1'));
    assert.equal(match.score,undefined);
    const [resumed] = scheduleMatches({...d,suspended:{},results:{1:{winner:0,score:gamesPerSet+'-1, '+gamesPerSet+'-2'}}});
    assert.equal(resumed.id,match.id);
    assert.equal(resumed.score,gamesPerSet+'-1, '+gamesPerSet+'-2');
  }
});
