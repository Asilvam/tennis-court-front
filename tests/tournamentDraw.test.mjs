import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: [new URL('../src/features/tournaments/domain/tournamentDraw.ts', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm',
});
const { assignSeed, availableSeeds, championshipList, entriesInRegistrationOrder, fixture, draw, drawDoubles, drawSingles, initialPairs, initialPlayers, initialTeams, matchRoundLabel, renamePlayer, replacePlayer, resolveMatches, saveMatchResult, seedInSlotOrder, seedLegacyTeams, seriesGames, seriesResult, tournamentDefaults, validateTeams } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const players = Array.from({ length: 16 }, (_, i) => ({ name: `Jugador ${i + 1}`, category: 'B', seed: i < 4 ? i + 1 : undefined }));
const random = () => 0.42;

test('Todo competidor is an explicit category for singles, doubles and team members', () => {
  const category = 'Todo competidor';
  const config = { rosterSize: 2, singles: 2, doubles: 1 };
  const pairs = initialPairs(2);
  const teams = initialTeams(2, config);
  for (const entries of [pairs, teams]) {
    entries.forEach((entry, i) => entry.roster.forEach((member, j) => {
      assert.equal(member.category, '');
      member.name = `Socio ${i}-${j}`;
    }));
  }
  assert.throws(() => validateTeams(teams, config), /categoría/);
  teams.forEach(team => team.roster.forEach(member => { member.category = category; }));
  assert.doesNotThrow(() => validateTeams(teams, config));
  for (const format of ['rr', 'elimination']) {
    assert.equal(drawSingles(format, initialPlayers(2), 1, category, random).length, 2);
    assert.equal(drawDoubles(format, pairs, 1, category, random).length, 2);
    assert.throws(() => drawDoubles(format, pairs, 1, '', random), /categoría/);
  }
});

test('registration order stays independent of sorted match slots, edits and replacements', () => {
  const registered = initialPlayers(8).map((player, registrationOrder) => ({ ...player, registrationOrder }));
  const slots = drawSingles('elimination', registered, 1, '1', random);
  assert.notDeepEqual(slots.map(player => player.name), registered.map(player => player.name));
  assert.deepEqual(entriesInRegistrationOrder(slots).map(entry => entry.player.name), registered.map(player => player.name));
  const matches = fixture('elimination', 8);
  const [target] = matches[0].slots;
  const originalRow = slots[target].registrationOrder;
  const renamed = renamePlayer(slots, target, 'Nombre corregido');
  assert.equal(entriesInRegistrationOrder(renamed)[originalRow].index, target);
  assert.equal(resolveMatches(matches, renamed, {})[0].participants[0], target);
  const replaced = replacePlayer(renamed, target, { name: 'Alterno', category: '1' }, 'Alterno', false, false);
  assert.equal(entriesInRegistrationOrder(replaced)[originalRow].player.name, 'Alterno');
  assert.equal(entriesInRegistrationOrder(replaced)[originalRow].index, target);
});

test('correcting a name preserves the occupied slot, its seed and recorded results', () => {
  const slots = initialPlayers(4);
  slots[0].seed = 1;
  const matches = fixture('elimination', 4);
  const results = saveMatchResult(matches, slots, {}, 1, { winner: 0, score: '6-4, 6-3' });
  const corrected = renamePlayer(slots, 0, '  aNA   péREZ  ');
  assert.deepEqual(corrected[0], { ...slots[0], name: 'Ana Pérez' });
  assert.deepEqual(corrected.slice(1), slots.slice(1));
  assert.equal(renamePlayer(slots, 0, "maría-josé o'NEILL")[0].name, "María-José O'Neill");
  assert.equal(resolveMatches(matches, corrected, results)[0].winner, 0);
  assert.equal(resolveMatches(matches, corrected, results)[2].participants[0], 0);
  assert.throws(() => renamePlayer(slots, 0, ' player 2 '), /ya está/);
  assert.throws(() => renamePlayer(slots, 0, ' '), /nombre/);
});

test('new doubles entries number both players in registration order with no assigned seed', () => {
  const pairs = initialPairs(4);
  assert.deepEqual(pairs.flatMap(pair => pair.roster.map(p => p.name)),
    Array.from({ length: 8 }, (_, i) => 'Player ' + (i + 1)));
  assert.ok(pairs.every(pair => pair.seed === undefined));
  assert.equal(drawDoubles('elimination', pairs, 1, 'Todo competidor', random).length, 4);
});

test('old doubles drafts restore real names without replacing edited players or redrawing', async () => {
  const { restoreDoublesNames } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
  const draft = { doubles:true, drawn:false, slots:initialPairs(4) };
  draft.slots.forEach(pair => pair.roster.forEach(member => { member.name = ''; }));
  draft.slots[0].roster[1].name = 'Ana Silva';
  draft.slots[0].seed = 1;
  const restored = restoreDoublesNames(draft);
  assert.equal(restored.slots[0].seed, 1);
  assert.equal(restored.slots[0].roster[1].name, 'Ana Silva');
  assert.equal(restored.slots[3].roster[1].name, 'Player 8');
  for (const format of ['rr','elimination']) {
    const pairs = drawDoubles(format, restored.slots, 1, 'Todo competidor', random);
    assert.ok(pairs.some(pair => pair.name === 'Player 1 / Ana Silva'));
  }
  restored.slots[0].roster[0].name = '';
  assert.equal(restoreDoublesNames(restored).slots[0].roster[0].name, '');
  const drawn = {...draft, drawn:true};
  assert.equal(restoreDoublesNames(drawn), drawn);
});

test('doubles require two distinct players per pair and no player in multiple pairs', () => {
  const pairs = initialPairs(4);
  pairs[0].roster[0].name = '';
  assert.throws(() => drawDoubles('rr', pairs, 1, '1', random), /dos jugadores/);
  pairs.forEach((pair, i) => pair.roster.forEach((player, j) => { player.name = `Jugador ${i}-${j}`; }));
  for (const format of ['rr', 'elimination']) {
    const slots = drawDoubles(format, pairs, 1, '1', random);
    assert.ok(slots.every(pair => pair.name === pair.roster.map(player => player.name).join(' / ')));
    const matches = fixture(format, 4);
    const [a] = matches[0].slots;
    const results = saveMatchResult(matches, slots, {}, 1, { winner: a, score: '6-3, 6-4' });
    assert.equal(resolveMatches(matches, slots, results)[0].winner, a);
    if (format === 'elimination') assert.ok(resolveMatches(matches, slots, results)[2].participants.includes(a));
  }
  pairs[1].roster[1].name = pairs[0].roster[0].name.toUpperCase();
  assert.throws(() => drawDoubles('elimination', pairs, 1, '1', random), /más de una vez/);
});

test('new singles defaults produce an eight-slot knockout or a single RR group', () => {
  assert.deepEqual(tournamentDefaults, { format: 'elimination', size: 8, groups: 1 });
  assert.equal(fixture(tournamentDefaults.format, tournamentDefaults.size).length, 7);
  const rr = fixture('rr', tournamentDefaults.size, tournamentDefaults.groups);
  assert.equal(rr.length, 28);
  assert.ok(rr.every(match => match.group === 0));
});

test('the championship list includes current and archived contests without duplicating a reopened draw', () => {
  const saved = [{ title: 'Cuadro anterior' }, { id: 'a', title: 'Masters 1' }, { id: 'b', title: 'Masters 2' }];
  const edited = { id: 'a', title: 'Masters 1 actualizado' };
  assert.deepEqual(championshipList(saved, edited), [saved[0], saved[2], edited]);
  assert.deepEqual(championshipList(saved, { title: 'Cuadro anterior editado' }).map(item => item.title),
    ['Masters 1', 'Masters 2', 'Cuadro anterior editado']);
  assert.deepEqual(championshipList([], null), []);
});

test('only the semifinal and final have special elimination labels', () => {
  assert.deepEqual(fixture('elimination', 8).map(m => matchRoundLabel('elimination', 8, m.round)),
    ['Ronda 1', 'Ronda 1', 'Ronda 1', 'Ronda 1', 'Semifinales', 'Semifinales', 'Final']);
  assert.equal(matchRoundLabel('elimination', 16, 1), 'Ronda 1');
  assert.equal(matchRoundLabel('elimination', 16, 2), 'Ronda 2');
  assert.equal(matchRoundLabel('elimination', 2, 1), 'Final');
  assert.equal(matchRoundLabel('rr', 8, 3), 'Ronda 3');
});

for (const modality of ['singles', 'teams']) {
  for (const format of ['rr', 'elimination']) {
    test(`${modality} / ${format}: generates a draw, saves results and restores the same participants`, () => {
      const config = { rosterSize: 3, singles: 2, doubles: 1 };
      const entrants = modality === 'singles' ? initialPlayers(8) : initialTeams(8, config);
      if (modality === 'teams') {
        for (const [i, team] of entrants.entries()) team.roster = team.roster.map((_, j) => ({ name: `Jugador ${i}-${j}`, category: '2' }));
        validateTeams(entrants, config);
      }
      const groups = format === 'rr' ? 2 : 1;
      const matches = fixture(format, entrants.length, groups);
      const slots = modality === 'singles' ? drawSingles(format, entrants, groups, '2', random) : draw(format, entrants, groups, random);
      assert.equal(matches.length, format === 'rr' ? 12 : 7);
      assert.deepEqual(slots.map(p => p.name).sort(), entrants.map(p => p.name).sort());
      const first = resolveMatches(matches, slots, {})[0];
      const [left, right] = first.participants;
      const result = modality === 'singles' ? { winner: left, score: '6-4, 6-3' } :
        seriesResult(config, [{ side: 0, score: '6-4' }, { side: 1, score: '4-6' }, { side: 0, score: '6-3' }], [left, right]);
      assert.ok(result);
      const results = saveMatchResult(matches, slots, {}, first.id, result);
      const restored = JSON.parse(JSON.stringify({ slots, results }));
      const resolved = resolveMatches(matches, restored.slots, restored.results);
      assert.equal(resolved[0].winner, left);
      if (format === 'elimination') {
        const child = resolved.find(item => item.winners?.includes(first.id));
        assert.ok(child.participants.includes(left));
        assert.ok(!child.participants.includes(right));
        assert.ok(child.participants.includes(undefined));
      } else {
        assert.deepEqual(resolved.map(item => item.participants), matches.map(item => item.slots));
        assert.ok(matches.every(item => item.slots.every(slot => Math.floor(slot / 4) === item.group)));
      }
    });
  }
}

test('legacy duplicated or skipped seeds are rejected until the administrator fixes them', () => {
  const slots = initialPlayers(8);
  for (const invalid of [[1, 1], [1, 3], [2]]) {
    assert.throws(() => drawSingles('elimination', slots.map((p, i) => ({ ...p, seed: invalid[i] })), 1, '1', random), /sin saltos ni repetidos/);
  }
  const corrected = assignSeed(slots.map((p, i) => ({ ...p, seed: [1, 1, 3][i] })), 1, 2);
  assert.doesNotThrow(() => drawSingles('elimination', corrected, 1, '1', random));
});

test('only the next consecutive unused seed can be assigned to a new slot', () => {
  let slots = initialPlayers(8);
  assert.deepEqual(availableSeeds(slots, 4), [1]);
  slots = assignSeed(slots, 4, 1);
  slots = assignSeed(slots, 7, 2);
  slots = assignSeed(slots, 0, 3);
  assert.deepEqual(availableSeeds(slots, 2), [4]);
  assert.throws(() => assignSeed(slots, 2, 1), /sin repetir/);
  assert.throws(() => assignSeed(slots, 2, 5), /en orden/);
  slots = assignSeed(slots, 7);
  assert.equal(slots[0].seed, 2);
  assert.deepEqual(availableSeeds(slots, 2), [3]);
});

test('the first eight seeds do not meet in the opening round of a 16-slot draw', () => {
  const slots = initialPlayers(16).map((player, i) => ({ ...player, seed: i < 8 ? i + 1 : undefined }));
  for (const value of [0, 0.42, 0.99]) {
    const result = draw('elimination', slots, 1, () => value);
    const positions = result.flatMap((player, i) => player.seed ? [[player.seed, i]] : []);
    assert.equal(new Set(positions.map(([, i]) => Math.floor(i / 2))).size, 8);
    assert.equal(new Set(positions.filter(([seed]) => seed <= 4).map(([, i]) => Math.floor(i / 4))).size, 4);
    assert.equal(new Set(positions.filter(([seed]) => seed <= 2).map(([, i]) => Math.floor(i / 8))).size, 2);
  }
});

test('old unseeded team drafts get numbered seeds without changing edited seeds or empty slots', () => {
  const slots = [{ name: 'Equipo 1' }, { name: '' }, { name: 'Equipo 2' }];
  assert.deepEqual(seedLegacyTeams(slots).map(team => team.seed), [1, undefined, 2]);
  const edited = [{ ...slots[0], seed: 2 }, ...slots.slice(1)];
  assert.equal(seedLegacyTeams(edited), edited);
});

test('teams share the chosen roster size and need named, categorized players before either draw', () => {
  const config = { rosterSize: 3, singles: 2, doubles: 1 };
  const slots = initialTeams(4, config);
  assert.deepEqual(slots.map(team => team.seed), [1, 2, 3, 4]);
  assert.ok(slots.every(team => team.roster.length === 3));
  assert.throws(() => validateTeams(slots, config), /categoría/);
  slots.forEach((team, i) => team.roster.forEach((member, j) => Object.assign(member, { name: `Persona ${i}-${j}`, category: 'B' })));
  validateTeams(slots, config);
  for (const format of ['rr', 'elimination']) {
    for (const team of draw(format, slots, 1, random)) {
      assert.deepEqual(team.roster, slots.find(slot => slot.name === team.name).roster);
    }
  }
  slots[1].roster[0].name = slots[0].roster[0].name;
  assert.throws(() => validateTeams(slots, config), /más de una vez/);
});

test('the configured singles and doubles produce a winner only after every result is present', () => {
  const config = { rosterSize: 4, singles: 1, doubles: 2 };
  assert.deepEqual(seriesGames(config), ['Singles 1', 'Dobles 1', 'Dobles 2']);
  assert.throws(() => seriesGames({ ...config, singles: 2 }), /impar/);
  const games = [];
  games[2] = { side: 1, score: '6-2' };
  assert.equal(seriesResult(config, games, [7, 9]), null);
  games[0] = { side: 0, score: '6-4' };
  games[1] = { side: 1, score: '6-1' };
  assert.deepEqual(seriesResult(config, games, [7, 9]), { winner: 9, score: '1–2' });
});

test('slot edits preserve RR pairings and each result stays with its match', () => {
  const slots = initialPlayers(4);
  const matches = fixture('rr', 4);
  slots[0].name = 'Nombre editado';
  const match = resolveMatches(matches, slots, {})[0];
  assert.equal(slots[match.participants[0]].name, 'Nombre editado');
  const result = saveMatchResult(matches, slots, {}, 1, { winner: 0, score: '6-4, 6-3' });
  assert.equal(resolveMatches(matches, slots, result)[0].winner, 0);
  assert.equal(resolveMatches(matches, slots, result)[1].winner, undefined);
});

test('elimination advances winners and protects recorded downstream results', () => {
  const slots = initialPlayers(4);
  const matches = fixture('elimination', 4);
  assert.throws(() => saveMatchResult(matches, slots, {}, 3, { winner: 0, score: '6-0' }), /ganador/);
  let result = saveMatchResult(matches, slots, {}, 1, { winner: 0, score: '6-0' });
  result = saveMatchResult(matches, slots, result, 2, { winner: 3, score: '6-2' });
  assert.deepEqual(resolveMatches(matches, slots, result)[2].participants, [0, 3]);
  result = saveMatchResult(matches, slots, result, 3, { winner: 3, score: '6-3' });
  assert.throws(() => saveMatchResult(matches, slots, result, 1, { winner: 1, score: '6-0' }), /ronda posterior/);
  assert.equal(resolveMatches(matches, slots, result)[2].winner, 3);
});

test('elimination advances a bye but waits for the other match winner', () => {
  const slots = initialPlayers(4);
  slots[1].name = '';
  const matches = fixture('elimination', 4);
  assert.deepEqual(resolveMatches(matches, slots, {})[2].participants, [0, undefined]);
});

test('new draws start with numbered editable player names', () => {
  const slots = initialPlayers(16);
  assert.deepEqual(slots.map(p => p.name), Array.from({ length: 16 }, (_, index) => `Player ${index + 1}`));
  assert.ok(slots.every(p => p.category === '' && p.seed === undefined));
});

test('singles requires one official draw category and accepts zero or manually assigned seeds', () => {
  const slots = initialPlayers(4);
  for (const format of ['rr', 'elimination']) {
    assert.throws(() => drawSingles(format, slots, 1, '', random), /categoría del cuadro/);
    assert.throws(() => drawSingles(format, slots, 1, 'B', random), /categoría del cuadro/);
    assert.ok(drawSingles(format, slots, 1, 'Damas', random).every(p => p.seed === undefined));
    const manualSeed = [{ ...slots[0], seed: 1 }, ...slots.slice(1)];
    const result = drawSingles(format, manualSeed, 1, '2', random);
    assert.equal(result.find(p => p.seed === 1).name, slots[0].name);
    assert.equal(result.filter(p => p.seed !== undefined).length, 1);
  }
});

test('renumbering follows the existing order and clears seeds from empty slots', () => {
  const slots = [{ name: 'Ana', seed: 4 }, { name: '', seed: 2 }, { name: 'Luis' }];
  const result = seedInSlotOrder(slots);
  assert.deepEqual(result.map(p => p.name), slots.map(p => p.name));
  assert.deepEqual(result.map(p => p.seed), [1, undefined, 2]);
});

test('RR generates unique pairs, even with an odd group', () => {
  for (const size of [4, 5]) {
    const matches = fixture('rr', size);
    assert.equal(matches.length, size * (size - 1) / 2);
    assert.equal(new Set(matches.map(m => [...m.slots].sort().join(':'))).size, matches.length);
    for (const round of new Set(matches.map(m => m.round))) {
      const slots = matches.filter(m => m.round === round).flatMap(m => m.slots);
      assert.equal(new Set(slots).size, slots.length);
    }
  }
});

test('elimination generates 15 matches for 16 slots and references earlier winners', () => {
  const matches = fixture('elimination', 16);
  assert.equal(matches.length, 15);
  assert.equal(matches.filter(m => m.slots).length, 8);
  assert.deepEqual(matches.at(-1).winners, [13, 14]);
});

test('draws keep all entrants and separate the top four seeds', () => {
  for (const format of ['rr', 'elimination']) {
    const result = draw(format, players, 4, random);
    assert.deepEqual(result.map(p => p.name).sort(), players.map(p => p.name).sort());
    assert.equal(new Set(result.flatMap((p, i) => p.seed ? [Math.floor(i / 4)] : [])).size, 4);
    if (format === 'elimination') assert.notEqual(Math.floor(result.findIndex(p => p.seed === 1) / 8), Math.floor(result.findIndex(p => p.seed === 2) / 8));
  }
  assert.throws(() => draw('rr', players.map((p, i) => i === 1 ? { ...p, seed: 1 } : p), 4), /sin saltos ni repetidos/);
});

test('byes do not leave empty first-round matches when the draw is more than half full', () => {
  const slots = players.map((p, i) => i < 12 ? p : { name: '', category: '' });
  const result = draw('elimination', slots, 1, random);
  assert.equal(result.filter(p => !p.name).length, 4);
  for (const { slots: [a, b] } of fixture('elimination', 16).slice(0, 8)) assert.ok(result[a].name || result[b].name);
});

test('alternates and LL preserve the original slot seed, instead of the incoming seed', () => {
  const replacement = { name: 'Suplente', category: 'B', seed: 8 };
  for (const kind of ['Alterno', 'LL']) {
    const result = replacePlayer(players, 0, replacement, kind, true, false);
    assert.deepEqual(result[0], { ...players[0], name: 'Suplente', category: 'B' });
    assert.deepEqual(result.slice(1), players.slice(1));
  }
  assert.throws(() => replacePlayer(players, 0, replacement, 'LL', false, false), /clasificatoria/);
  assert.throws(() => replacePlayer(players, 0, replacement, 'Alterno', true, true), /disputó/);
  assert.throws(() => replacePlayer(players, 0, players[1], 'Alterno', true, false), /ya está/);
});
