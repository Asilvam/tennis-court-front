import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const bundle = await build({ entryPoints: ['src/features/tournaments/components/TournamentFixture.tsx'], bundle: true,
  write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', loader: { '.css': 'empty' } });
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const render = (format, results = {}) => renderToStaticMarkup(createElement(mod.exports.default, { format, results, onResult: () => {}, title: 'M1', drawId: 'm',
  groups: 1, slots: Array.from({ length: 8 }, (_, i) => ({ name: 'Socio ' + (i+1), category: '1' })),
  assignments: { 'm:1:0': { date: '2026-12-20', time: '08:15-10:00', court: 'Cancha 2' } } }));

test('elimination renders the complete bracket, entrants, feeder and assigned turn', () => {
  const html = render('elimination');
  for (const label of ['Cuartos', 'Semifinales', 'Final', 'Campeón', 'Socio 8', 'Ganador P5', '20/12 · 08:15 · Cancha 2']) assert.ok(html.includes(label), label);
});
test('round robin identifies the group and has no elimination champion node', () => {
  const html = render('rr');
  assert.match(html, /Grupo 1/);
  assert.doesNotMatch(html, /Campeón/);
});

test('RR explains tie rules under the standings only', () => {
  assert.match(render('rr'), /<\/table>.*Criterios de desempate.*duelo directo.*diferencia de sets.*juegos.*sorteo/s);
  assert.doesNotMatch(render('elimination'), /Criterios de desempate/);
});
test('only playable matches allow results and completed matches can be edited', () => {
  const initial = render('elimination');
  assert.equal(initial.match(/aria-label="Ingresar resultado/g)?.length, 4);
  assert.equal(initial.match(/class="fixture-pencil"/g)?.length, 4);
  assert.doesNotMatch(initial, />Ingresar resultado</);
  const advanced = render('elimination', { 1: { winner: 0, score: '6-4' }, 2: { winner: 2, score: '6-2' } });
  assert.equal(advanced.match(/aria-label="Editar resultado/g)?.length, 2);
  assert.equal(advanced.match(/aria-label="Ingresar resultado/g)?.length, 3);
  assert.match(advanced, /6-4/);
});
test('RR previews all knockout matches without allowing premature results', () => {
  const html = renderToStaticMarkup(createElement(mod.exports.default, {
    title:'M1', drawId:'m', format:'rr', groups:3, qualifiers:2, bestNext:true, assignments:{},
    slots:Array.from({length:12}, (_,i)=>({name:'Socio '+i})), onResult:()=>{},
  }));
  for (const label of ['Cuartos','Semifinales','Final','Campeón','1.º Grupo 3','Mejor tercero 1','Mejor tercero 2','Ganador P25'])
    assert.ok(html.includes(label),label);
  assert.equal(html.match(/class="fixture-pencil"/g)?.length,18);
  assert.equal(html.match(/<small>Partido /g)?.length,7);
});
test('doubles fixture replaces the pending tie action with the recorded decision and final',()=>{
  const props = {format:'rr',groups:1,qualifiers:2,title:'Copa',drawId:'m',doubles:true,assignments:{},
    onDecision:()=>{}, slots:['Ana / Eva','Paz / Luz','Sol / Bea'].map(name=>({name})),
    results:{1:{winner:1,score:'6-4'},2:{winner:2,score:'4-6'},3:{winner:0,score:'6-4'}}};
  const html = renderToStaticMarkup(createElement(mod.exports.default,props));
  assert.match(html,/Resolver desempate/);
  const done = renderToStaticMarkup(createElement(mod.exports.default,{...props,
    decisions:[{group:0,method:'manual',reason:'Presencial',order:[2,1,0]}]}));
  assert.doesNotMatch(done,/Resolver desempate|Cruces provisionales/);
  assert.match(done,/Manual: Presencial/);
});

test('completed RR displays qualifiers, crossed final and champion', () => {
  const html = renderToStaticMarkup(createElement(mod.exports.default, {
    title:'M1', drawId:'m', format:'rr', groups:2, qualifiers:1, assignments:{},
    slots:['Ana','Eva','Paz','Luz'].map(name => ({name})),
    results:{1:{winner:0,score:'6-2, 6-1'},2:{winner:2,score:'6-1, 6-0'},3:{winner:2,score:'6-3, 6-3'}},
  }));
  assert.equal(html.match(/Clasificado</g)?.length,2);
  assert.match(html,/Fase final/);
  assert.match(html,/champion[\s\S]*Paz/);
  assert.match(html,/Subcampeón[\s\S]*Ana[\s\S]*Marcador de la final[\s\S]*6-3, 6-3/);
});

test('fixture shows the partial score using the championship scoring format', () => {
  for (const gamesPerSet of [4,9]) {
    const html=renderToStaticMarkup(createElement(mod.exports.default,{
      title:'Prueba',drawId:'s',format:'elimination',groups:1,assignments:{},onResult:()=>{},
      slots:[{name:'Ana',category:'3'},{name:'Berta',category:'3'}],
      scoring:{gamesPerSet,bestOf:3,tieBreakPoints:7,decidingSet:'FULL_SET',noAd:false},
      suspended:{'1:0':{sets:[[String(gamesPerSet),'1'],['2','1'],['','']],breaks:[['',''],['',''],['','']],superTie:false,ending:'normal',loser:''}},
    }));
    assert.match(html,new RegExp('Marcador parcial · '+gamesPerSet+'-1, 2-1'));
    assert.match(html,/aria-label="Reanudar partido · Partido 1"/);
  }
});
