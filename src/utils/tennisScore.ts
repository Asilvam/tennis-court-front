export type Pair = [string, string];
export type ScoreSheet = {
  sets: Pair[];
  breaks: Pair[];
  superTie: boolean;
  ending: 'normal' | 'ret' | 'wo';
  loser: '' | '0' | '1';
};
export function blankScore(): ScoreSheet {
  return { sets: [['',''],['',''],['','']], breaks: [['',''],['',''],['','']], superTie: false, ending: 'normal', loser: '' };
}
export const needsTie = ([a,b]: Pair) => (a === '7' && b === '6') || (a === '6' && b === '7');

function finished(a: number, b: number, target: number) {
  return a >= target && a === Math.max(target, b + 2);
}

export function evaluateScore(sheet: ScoreSheet) {
  const wins = [0,0];
  const parts: string[] = [];
  let deciding = false;
  const fail = (error: string) => ({ error, deciding, result: null });
  const result = (side: 0 | 1, score: string) => ({ error: '', deciding, result: { side, score, sheet } });
  const retired = sheet.ending === 'ret';
  if (sheet.ending === 'wo') {
    if (!sheet.loser) return fail('Indica quién no se presentó.');
    return result(sheet.loser === '0' ? 1 : 0, 'W.O.');
  }
  for (let i = 0; i < 3; i++) {
    deciding = i === 2 && wins[0] === 1 && wins[1] === 1;
    if (i === 2 && !deciding) break;
    const pair = sheet.sets[i];
    const last = !sheet.sets.slice(i+1).some(row => row.some(Boolean));
    if (retired && last && !pair.some(Boolean)) break;
    if (!pair.every(v => /^(0|[1-9]\d{0,2})$/.test(v))) return fail('Completa el set ' + (i+1) + '.');
    const [a,b] = pair.map(Number);
    const high = Math.max(a,b), low = Math.min(a,b);
    const side = a > b ? 0 : 1;
    const superTie = deciding && sheet.superTie;
    let label = pair.join('-');
    if (superTie) {
      if (!finished(high,low,10) && !(retired && last && (high < 10 || high-low < 2)))
        return fail('El super tie-break se gana desde 10 puntos con dos de ventaja.');
      label = '[' + label + ']';
    } else if (needsTie(pair)) {
      const points = sheet.breaks[i];
      if (!points.every(v => /^(0|[1-9]\d{0,2})$/.test(v)) || !finished(+points[side], +points[1-side], 7))
        return fail('Revisa el tie-break del set ' + (i+1) + ': desde 7 puntos, con dos de ventaja y el mismo ganador.');
      label += '(' + points[1-side] + ')';
    } else if (!(high === 6 && low <= 4 || high === 7 && low === 5)) {
      if (retired && last && (high < 6 || high === 6 && low >= 5)) {
        parts.push(label);
        break;
      }
      return fail('Marcador inválido en el set ' + (i+1) + '.');
    }
    parts.push(label);
    if (superTie && !finished(high,low,10)) break;
    if (++wins[side] === 2) {
      if (retired) return fail('El partido ya terminó. Selecciona Partido completo.');
      return result(side, parts.join(', '));
    }
  }
  if (!sheet.loser) return fail('Indica quién se retiró.');
  return result(sheet.loser === '0' ? 1 : 0, (parts.join(', ') + ' RET').trim());
}

export function partialScore(sheet: ScoreSheet) {
  if (sheet.ending !== 'normal' || !sheet.sets[0].some(Boolean)) return null;
  const partial = evaluateScore({ ...sheet, ending: 'ret', loser: '0' }).result;
  return partial?.score.replace(/ RET$/, '') ?? null;
}

