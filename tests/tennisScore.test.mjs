import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/features/tournaments/domain/tennisScore.ts'], bundle: true, write: false, format: 'esm' });
const { evaluateScore, blankScore, scoreEntry, partialScore } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('entry waits silently for complete sets and allows legitimate suspensions', () => {
  for (const draft of [blankScore(), sheet([6,'']), sheet([3,2]),sheet([6,5])]) {
    const state = scoreEntry(draft);
    assert.equal(state.enabledSets,1);
    assert.equal(state.issue,'');
    assert.equal(state.outcome,null);
  }
  assert.equal(partialScore(sheet([3,2])),'3-2');
  assert.match(scoreEntry(sheet([8,2])).issue,/inválido/);
  assert.equal(scoreEntry(sheet([6,2])).enabledSets,2);
});
test('next set requires a valid tie-break from the right winner', () => {
  const draft = sheet([7,6]);
  assert.equal(scoreEntry(draft).enabledSets,1);
  assert.equal(scoreEntry(draft).issue,'');
  draft.breaks[0]=['5','7'];
  assert.match(scoreEntry(draft).issue,/tie-break/);
  assert.equal(scoreEntry(draft).enabledSets,1);
  draft.breaks[0]=['7','5'];
  assert.equal(scoreEntry(draft).enabledSets,2);
});
test('editing early sets preserves later scores but excludes unnecessary sets from the saved result', () => {
  const draft = sheet([6,1],[2,6],[6,3]);
  assert.equal(scoreEntry(draft).deciding,true);
  draft.sets[0]=['','1'];
  assert.equal(scoreEntry(draft).enabledSets,1);
  assert.equal(scoreEntry(draft).outcome,null);
  draft.sets[0]=['1','6'];
  assert.equal(scoreEntry(draft).deciding,false);
  assert.deepEqual(scoreEntry(draft).outcome.sheet.sets[2],['','']);
  draft.sets[0]=['6','1'];
  assert.equal(scoreEntry(draft).outcome.score,'6-1, 2-6, 6-3');
});
test('best of five locks fourth set after a straight win and unlocks a fifth only at two each', () => {
  const config={bestOf:5,gamesPerSet:6,decidingSet:'FULL_SET',tieBreakPoints:7};
  const draft=sheet([6,1],[6,2],[6,3]);
  draft.sets.push(['1','6'],['','']);
  assert.equal(scoreEntry(draft,config).enabledSets,3);
  draft.sets[2]=['3','6'];
  assert.equal(scoreEntry(draft,config).enabledSets,5);
});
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
