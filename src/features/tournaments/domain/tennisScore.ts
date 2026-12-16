export type Pair = [string, string];
export type ScoreSheet = {
  sets: Pair[];
  breaks: Pair[];
  superTie: boolean;
  ending: 'normal' | 'ret' | 'wo';
  loser: '' | '0' | '1';
};
export type ScoringConfig = {
  gamesPerSet: 4 | 6 | 9;
  bestOf: 1 | 3 | 5;
  tieBreakPoints: 7 | 10;
  decidingSet: 'FULL_SET' | 'SUPER_TIEBREAK';
  noAd: boolean;
};
export function blankScore(config?: ScoringConfig): ScoreSheet {
  return { sets: Array.from({ length: config?.bestOf ?? 3 }, (): Pair => ['', '']), breaks: Array.from({ length: config?.bestOf ?? 3 }, (): Pair => ['', '']), superTie: config?.decidingSet === 'SUPER_TIEBREAK', ending: 'normal', loser: '' };
}
export const needsTie = ([a,b]: Pair, config?: ScoringConfig) => {
  const target = config?.gamesPerSet ?? 6;
  const at = target === 6 ? 6 : target - 1;
  return Math.max(+a, +b) === at + 1 && Math.min(+a, +b) === at;
};

function finished(a: number, b: number, target: number) {
  return a >= target && a === Math.max(target, b + 2);
}

// The completed-set rule is shared with group standings, including tiebreak sets.
export function completedSet(a: number, b: number, config?: ScoringConfig, superTie = false): boolean {
  if (![a,b].every(value => Number.isInteger(value) && value >= 0)) return false;
  const high = Math.max(a,b), low = Math.min(a,b);
  if (superTie) return finished(high, low, 10);
  const target = config?.gamesPerSet ?? 6;
  const tieAt = target === 6 ? 6 : target - 1;
  return high === target && low <= target - 2
    || high === tieAt + 1 && low === tieAt
    || target === 6 && high === 7 && low === 5;
}

export function evaluateScore(sheet: ScoreSheet, config?: ScoringConfig) {
  const bestOf = config?.bestOf ?? 3;
  const required = Math.floor(bestOf / 2) + 1;
  const target = config?.gamesPerSet ?? 6;
  const tieAt = target === 6 ? 6 : target - 1;
  const tiePoints = config?.tieBreakPoints ?? 7;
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
  for (let i = 0; i < bestOf; i++) {
    deciding = bestOf > 1 && i === bestOf - 1 && wins[0] === required - 1 && wins[1] === required - 1;
    const pair = sheet.sets[i] ?? ['', ''];
    const last = !sheet.sets.slice(i+1).some(row => row.some(Boolean));
    if (retired && last && !pair.some(Boolean)) break;
    if (!pair.every(v => /^(0|[1-9]\d{0,2})$/.test(v))) return fail('Completa el set ' + (i+1) + '.');
    const [a,b] = pair.map(Number);
    const high = Math.max(a,b), low = Math.min(a,b);
    const side = a > b ? 0 : 1;
    const superTie = deciding && (config ? config.decidingSet === 'SUPER_TIEBREAK' : sheet.superTie);
    let label = pair.join('-');
    if (superTie) {
      if (!finished(high,low,10) && !(retired && last && (high < 10 || high-low < 2)))
        return fail('El super tie-break se gana desde 10 puntos con dos de ventaja.');
      label = '[' + label + ']';
    } else if (needsTie(pair, config)) {
      const points = sheet.breaks[i] ?? ['', ''];
      if (!points.every(v => /^(0|[1-9]\d{0,2})$/.test(v)) || !finished(+points[side], +points[1-side], tiePoints))
        return fail('Revisa el tie-break del set ' + (i+1) + ': desde ' + tiePoints + ' puntos, con dos de ventaja y el mismo ganador.');
      label += '(' + points[1-side] + ')';
    } else if (!completedSet(a,b,config)) {
      if (retired && last && (high < target || tieAt === target && high === target && low >= target - 1 && low <= target)) {
        parts.push(label);
        break;
      }
      return fail('Marcador inválido en el set ' + (i+1) + '.');
    }
    parts.push(label);
    if (superTie && !finished(high,low,10)) break;
    if (++wins[side] === required) {
      if (sheet.sets.slice(i+1).some(row => row.some(Boolean))) return fail('Hay sets informados después del final del partido.');
      if (retired) return fail('El partido ya terminó. Selecciona Partido completo.');
      return result(side, parts.join(', '));
    }
  }
  if (!retired) return fail('Completa el partido.');
  if (!sheet.loser) return fail('Indica quién se retiró.');
  return result(sheet.loser === '0' ? 1 : 0, (parts.join(', ') + ' RET').trim());
}

export function partialScore(sheet: ScoreSheet, config?: ScoringConfig) {
  if (sheet.ending !== 'normal' || !sheet.sets[0].some(Boolean)) return null;
  const partial = evaluateScore({ ...sheet, ending: 'ret', loser: '0' }, config).result;
  return partial?.score.replace(/ RET$/, '') ?? null;
}

