import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({ entryPoints: ['src/features/tournaments/components/ResultDialog.tsx'], bundle:true, write:false,
  platform:'node', format:'cjs', packages:'external', jsx:'automatic', loader:{'.css':'empty'} });
const mod = { exports:{} };
new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const names = ['Ana / Luz','Paz / Sol'];
const sheet = { ending:'normal', loser:'', sets:[['3','2'],['',''],['','']], breaks:[['',''],['',''],['','']] };
const render = (score, results) => renderToStaticMarkup(createElement(mod.exports.default, { id:1, game:0,
  item:{ format:'elimination', groups:1, doubles:true, slots:names.map(name=>({name})), results, suspended:{'1:0':score} } }));

test('assigned turn shows date, start time and court without assuming draft status', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const turn = { date:'2027-01-22', time:'10:15-12:00', court:'Cancha 1' };
  const plan = { drawIds:['local'], assignments:{ 'local:1:0':turn } };
  Object.defineProperty(globalThis, 'localStorage', { configurable:true, value:{
    getItem: () => JSON.stringify({ plans:[plan] })
  } });
  try {
    const html = render();
    assert.ok(html.includes('22/01/2027 · 10:15 · Cancha 1'));
    assert.doesNotMatch(html,/borrador/i);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});

test('four actions stay above the scoreboard, pause requires a valid partial', () => {
  const html = render();
  assert.doesNotMatch(html,/Completa el/);
  assert.equal(html.match(/<input disabled=""[^>]*Set 2/g)?.length,2);
  assert.doesNotMatch(html,/<input disabled=""[^>]*Set 1/);
  assert.doesNotMatch(render({...sheet,sets:[['6','2'],['',''],['','']]}),/<input disabled=""[^>]*Set 2/);
  assert.match(html,/Completo.*Retiro.*W\.O\..*disabled=""[^>]*>Suspender.*<table/);
  assert.doesNotMatch(html,/¿Quién/);
  assert.doesNotMatch(render(sheet),/disabled=""[^>]*>Suspender/);
  assert.match(render({...sheet,sets:[['9','2'],['',''],['','']]}),/disabled=""[^>]*>Suspender/);
});
test('WO keeps scoreboard visible but disabled when editing a saved match', () => {
  const html = render(null,{1:{winner:1,score:'W.O.',sheet:{...sheet,ending:'wo',loser:'0'}}});
  assert.match(html,/disabled=""[^>]*>Suspender/);
  assert.match(html,/<table.*<input disabled=""[^>]*value=""/);
  assert.ok(html.includes('Ganador: Paz / Sol'));
});
for (const action of ['ret','wo','pause']) test('secondary dialog: '+action, () => {
  const html = renderToStaticMarkup(createElement(mod.exports.ActionDialog,{action,names,sheet,partial:'3-2'}));
  assert.match(html,/aria-label="Cerrar"/);
  assert.match(html,/score-heading-icon/);
  for (const name of names) assert.ok(html.includes(name));
  if (action === 'pause') {
    assert.match(html,/Marcador parcial: 3-2/);
    assert.doesNotMatch(html,/radio/);
  } else {
    assert.equal(html.match(/type="radio"/g)?.length,2);
    assert.equal(html.match(/class="score-choice"/g)?.length,2);
    const selected = renderToStaticMarkup(createElement(mod.exports.ActionDialog,{
      action,names,sheet:{...sheet,ending:action,loser:'1'},partial:null
    }));
    assert.equal(selected.match(/checked=""/g)?.length,1);
    assert.doesNotMatch(selected,/disabled=""[^>]*>Confirmar/);
    assert.match(html,/disabled=""[^>]*>Confirmar/);
  }
});
