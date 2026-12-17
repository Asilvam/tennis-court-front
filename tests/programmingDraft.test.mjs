import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { DateTime } from 'luxon';

const bundle = await build({
  stdin:{ contents:`export { default as Schedule } from './src/features/tournaments/components/MastersSchedule';
    export { hasProgrammingChanges } from './src/features/tournaments/domain/mastersSchedule';`, resolveDir:process.cwd() },
  bundle:true, write:false, platform:'node', format:'cjs', packages:'external', jsx:'automatic',
  define:{'import.meta.env.VITE_API_URL':'"https://fixture.invalid"'},
  plugins:[{name:'schedule-fixtures',setup(builder) {
    builder.onResolve({filter:/\.css$|\/(Move|Turn)Dialog$/}, args=>({path:args.path,namespace:'stub'}));
    builder.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default null'}));
  }}],
});
const require = createRequire(import.meta.url);
const load = new Function('module','require',bundle.outputFiles[0].text);
const nodes = n => Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n,...nodes(n.props.children)] : [];
const text = n => Array.isArray(n) ? n.map(text).join('').trim() : n?.props ? text(n.props.children) : typeof n === 'string' ? n : '';

async function fixture() {
  const day = DateTime.now().setZone('America/Santiago').plus({days:1}).toISODate();
  const match = {id:'m',players:['Ana','Eva'],label:'Final',after:[],jornada:{draw:'a',round:1,final:true}};
  const draws = [{id:'a',label:'Copa',startsAt:day,endsAt:day,matches:[match]}];
  const h = {writes:[],alerts:[],accept:true,local:null};
  let saved = [{id:'p',name:'Copa',from:day,to:day,drawIds:['a'],assignments:{},courts:[],times:[],rest:0}];
  const slots = [], effects = [];
  let cursor, tree;
  const react = {
    useCallback:fn=>fn,
    useRef:initial=>slots[cursor++] ??= {current:initial},
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];
    },
    useEffect(fn,deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((v,j)=>v!==slots[i][j])) effects.push(fn);
      slots[i]=deps;
    },
  };
  const mocks = {react, sweetalert2:{fire:async options=>{h.alerts.push(options);return {isConfirmed:h.accept};}},
    axios:{get:async url=>({data:url.includes('/available/')?[{time:'10:15-12:00',slots:[{court:'Cancha 1',available:true}]}]:[]})}};
  const mod = {exports:{}};
  load(mod, name=>mocks[name] ?? require(name));
  const {Schedule,hasProgrammingChanges} = mod.exports;
  const render = () => {
    cursor=0;
    tree=Schedule({draws,plans:h.local??saved,dirty:hasProgrammingChanges(h.local,saved),
      onEdit:plans=>{h.local=plans;},onSavePlans:async plans=>{
        h.writes.push(plans);
        if(h.fail) throw Error('Conflicto');
        saved=plans; h.local=null; return plans;
      }});
    effects.splice(0).forEach(fn=>fn());
  };
  h.click=async name=>{
    const el=nodes(tree).find(n=>n.props['aria-label']===name || text(n)===name && ['label','button'].includes(n.type));
    assert.ok(el,name);
    assert.ok(!el.props.disabled,name);
    if(el.type==='label') await nodes(el).find(n=>n.type==='input').props.onChange({target:{checked:true}});
    else await el.props.onClick();
    render(); await new Promise(setImmediate); render();
  };
  render();
  await h.click('Abrir Copa');
  return h;
}

test('filters and assignment stay local until explicit draft save',async()=>{
  const h=await fixture();
  for(const label of ['Cancha 1','10:15','Asignar partidos pendientes']) await h.click(label);
  assert.equal(h.writes.length,0);
  await h.click('Guardar borrador');
  assert.equal(h.writes.length,1);
  assert.equal(h.writes[0][0].assignments.m.court,'Cancha 1');
  assert.equal(h.local,null);
  await h.click('Volver al listado');
  assert.equal(h.alerts.length,0);
});

test('deletion can be undone and only persists on explicit save',async()=>{
  const h=await fixture();
  await h.click('Eliminar borrador');
  assert.deepEqual(h.local,[]);
  await h.click('Deshacer eliminación');
  assert.equal(h.local,null);
  await h.click('Abrir Copa');
  await h.click('Eliminar borrador');
  assert.equal(h.writes.length,0);
  await h.click('Guardar borrador');
  assert.deepEqual(h.writes,[[]]);
});

test('unchanged selection does not prompt or persist on exit',async()=>{
  const h=await fixture();
  await h.click('Volver al listado');
  assert.equal(h.alerts.length,0);
  assert.equal(h.writes.length,0);
});

test('confirmation saves all changes once without a preliminary draft write',async()=>{
  const h=await fixture();
  for(const label of ['Cancha 1','10:15','Asignar partidos pendientes','Confirmar programación']) await h.click(label);
  assert.equal(h.writes.length,1);
  assert.equal(h.writes[0][0].confirmed,true);
});

test('failed save and cancelling exit retain edits; discarding never writes',async()=>{
  const h=await fixture();
  await h.click('Cancha 1');
  h.fail=true;
  await h.click('Guardar borrador');
  h.accept=false;
  await h.click('Volver al listado');
  assert.equal(h.alerts.at(-1).title,'Cambios sin guardar');
  assert.deepEqual(h.local[0].courts,['Cancha 1']);
  h.accept=true;
  await h.click('Volver al listado');
  assert.equal(h.local,null);
  assert.equal(h.writes.length,1);
});
