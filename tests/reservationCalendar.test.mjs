import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';

const bundle = await build({
  entryPoints: ['src/components/ReservationCalendar.tsx'], bundle: true, write: false,
  platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
  plugins: [{ name: 'ignore-styles', setup(builder) {
    builder.onResolve({ filter: /\.css$/ }, args => ({ path: args.path, namespace: 'styles' }));
    builder.onLoad({ filter: /.*/, namespace: 'styles' }, () => ({ contents: '' }));
  } }],
});
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const calendar = (onChange = () => {}) => mod.exports.default({
  min: '2026-12-30', value: '2026-12-31', max: '2027-01-01', onChange,
});

test('reservation trigger displays a local date and an accessible Spanish label', () => {
  const picker = calendar();
  assert.match(renderToStaticMarkup(picker.props.customInput), /Elegir fecha: 31-12-2026/);
  assert.equal(picker.props.locale.code, 'es');
  assert.equal(picker.props.calendarStartDay, 1);
});

test('picker preserves inclusive booking limits across the year boundary', () => {
  const { minDate, maxDate } = calendar().props;
  assert.equal(+minDate, +new Date(2026, 11, 30));
  assert.equal(+maxDate, +new Date(2027, 0, 1));
});

test('only a changed date notifies the dashboard, using the local calendar day', () => {
  const dates = [];
  const { onChange, selected } = calendar(date => dates.push(date)).props;
  onChange(null);
  onChange(selected);
  onChange(new Date(2027, 0, 1, 23, 30));
  assert.deepEqual(dates, ['2027-01-01']);
});
