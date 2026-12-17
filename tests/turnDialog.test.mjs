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
  assert.match(html,/disabled=""[^>]*>Aplicar cambio/);
  assert.match(html,/Cancelar/);
  assert.doesNotMatch(html,/Dejar sin programar|Quitar turno|turnos no aceptados/);
  assert.match(html,/aria-label="Cerrar"/);
});
test('one row per hour keeps court positions and excludes current or unavailable turns',()=>{
  const third = {...current,court:'Cancha 3'};
  const early = {...current,time:'08:15-10:00'};
  const turns = mod.exports.dailyAlternatives([current,third,early,{...early,court:'Cancha 2'}],current.date,current);
  const html = renderToStaticMarkup(createElement(mod.exports.TurnGrid,{
    turns,courts:['Cancha 3','Cancha 2','Cancha 1'],disabled:false,
    choice:JSON.stringify([third.date,third.court,third.time]),
  }));
  assert.equal(html.match(/scope="row"/g).length,2);
  assert.equal(html.match(/<button/g).length,3);
  assert.match(html,/10:15<\/th><td><\/td><td><\/td><td><button[^>]*10:15 Cancha 3" aria-pressed="true">3/);
  assert.doesNotMatch(html,/10:15 Cancha [12]/);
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
