import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/features/tournaments/domain/tennisScore.ts'], bundle: true, write: false, format: 'esm' });
const { evaluateScore, blankScore } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('a valid score needs no venue or court', () => {
  assert.equal(evaluateScore(sheet([6,2],[6,3])).result.side, 0);
});
function sheet(...pairs) {
  const state = blankScore();
  pairs.forEach((pair,i) => { state.sets[i] = pair.map(String); });
  return state;
}

test('two sets automatically decide the winner; a split enables the third', () => {
  assert.equal(evaluateScore(sheet([4,6],[5,7])).result.side, 1);
  assert.equal(evaluateScore(sheet([6,4],[6,0])).deciding, false);
  assert.equal(evaluateScore(sheet([6,4],[3,6])).deciding, true);
  assert.equal(evaluateScore(sheet([6,4],[3,6],[7,5])).result.side, 0);
  for (const invalid of [[6,5],[7,4],[8,6],[-1,6],[6,6]])
    assert.equal(evaluateScore(sheet(invalid,[6,0])).result, null);
});

test('tie-break needs the same winner, seven or more and a legal finish', () => {
  const state = sheet([7,6],[6,1]);
  for (const points of [['',''],['7','6'],['5','7'],['9','5']]) {
    state.breaks[0] = points;
    assert.equal(evaluateScore(state).result, null);
  }
  state.breaks[0] = ['9','7'];
  assert.equal(evaluateScore(state).result.score, '7-6(7), 6-1');
});

test('super tie-break replaces the decider, persists and rejects premature or late finishes', () => {
  for (const points of [[9,10],[6,4],[8,12]]) {
    assert.equal(evaluateScore({ ...sheet([6,1],[1,6],points), superTie:true }).result, null);
  }
  const { result } = evaluateScore({ ...sheet([6,1],[1,6],[10,12]), superTie:true });
  assert.equal(result.side, 1);
  assert.equal(result.score, '6-1, 1-6, [10-12]');
  assert.deepEqual(evaluateScore(JSON.parse(JSON.stringify(result.sheet))).result, result);
});

test('retirement permits incomplete games but not a completed match', () => {
  const ret = { ending:'ret', loser:'0' };
  const { result } = evaluateScore({ ...sheet([6,1],[4,2]), ...ret });
  assert.equal(result.side, 1);
  assert.equal(result.score, '6-1, 4-2 RET');
  assert.equal(evaluateScore({ ...sheet([6,1],[6,0]), ...ret }).result, null);
});

test('walkover needs the absent side and no sets', () => {
  const wo = { ...blankScore(), ending:'wo' };
  assert.equal(evaluateScore(wo).result, null);
  const { result } = evaluateScore({ ...wo, loser:'1' });
  assert.equal(result.side, 0);
  assert.equal(result.score, 'W.O.');
});
test('suspension preserves an unfinished score without a winner and allows resuming', async () => {
  const { partialScore } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
  const state = sheet([6,2],[3,1]);
  assert.equal(partialScore(state),'6-2, 3-1');
  assert.equal(evaluateScore(state).result,null);
  state.sets[1] = ['6','1'];
  assert.equal(partialScore(state),null);
  assert.equal(evaluateScore(state).result.side,0);
});

test('official short and long sets validate using their own tiebreak thresholds', () => {
  for (const target of [4,9]) {
    const config = {gamesPerSet:target,bestOf:1,tieBreakPoints:7,decidingSet:'FULL_SET',noAd:false};
    const state = blankScore(config);
    state.sets[0] = [String(target),String(target-1)];
    assert.equal(evaluateScore(state,config).result,null);
    state.breaks[0] = ['7','5'];
    assert.equal(evaluateScore(state,config).result.score,`${target}-${target-1}(5)`);
    state.sets[0] = [String(target-1),String(target-2)];
    assert.equal(evaluateScore(state,config).result,null);
  }
});
