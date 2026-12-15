import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({entryPoints:['src/features/tournaments/components/TurnDialog.tsx'],bundle:true,write:false,
  platform:'node',format:'cjs',packages:'external',jsx:'automatic'});
const mod = {exports:{}};
new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
const current = {date:'2026-12-17',court:'Cancha 1',time:'10:15-12:00'};
const render = () => renderToStaticMarkup(createElement(mod.exports.default,{
  match:{label:'Ana vs. Luz'},current,from:'2026-12-16',to:'2026-12-18',load:async()=>[],
}));

test('shows full date range before availability arrives and disables saving',()=>{
  const html = render();
  assert.equal(html.match(/Cancha 1/g).length,1);
  assert.match(html,/16 dic/);
  assert.match(html,/aria-pressed="true"[^>]*>[^<]*17 dic/);
  assert.match(html,/18 dic/);
  assert.doesNotMatch(html,/15 dic|19 dic/);
  assert.match(html,/Consultando turnos/);
  assert.match(html,/disabled=""[^>]*>Guardar cambio/);
  assert.match(html,/Cancelar/);
  assert.match(html,/<button[^>]*type="button"[^>]*aria-pressed="false"[^>]*>Dejar sin programar<\/button>/);
});
test('day selection excludes previous day and current booking, sorts all other courts and hours',()=>{
  const other = {...current,court:'Cancha 2'};
  const early = {...current,time:'08:15-10:00'};
  const next = {...current,date:'2026-12-18'};
  const rows = [other,current,next,early];
  assert.deepEqual(mod.exports.dailyAlternatives(rows,current.date,current),[early,other]);
  assert.deepEqual(mod.exports.dailyAlternatives(rows,next.date,current),[next]);
  assert.deepEqual(mod.exports.dailyAlternatives([current],current.date,current),[]);
});
