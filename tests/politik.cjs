const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fresh, BUILDINGS, build, advance, choose, E, forecast, decodeSave,
  newPolitics, influence, agenda, decide, stage
} = require('./rules.js');

const reload = s => decodeSave(JSON.stringify(s));
function town() {
  const s = fresh();
  for (const b of BUILDINGS) s.lvl[b.id] = b.max;
  return Object.assign(s, {week: 49, gold: 5000, food: 150, wood: 80, beer: 20});
}
function weeks(s, n) {
  while (n-- > 0) {
    assert.ok(advance(s, () => 0.99));
    if (s.active) assert.ok(E[s.active].options.some((_, i) => choose(s, i)));
  }
}
function rejected(s, id, guild) {
  const before = structuredClone(s);
  assert.equal(decide(s, id, guild), false);
  assert.deepEqual(s, before, 'Ein abgelehnter Antrag darf nichts verändern');
}

test('Erster Antrag benötigt zwei Stimmen und verrechnet die Zusage genau einmal', () => {
  const s = fresh();
  assert.equal(agenda(s, 'korn').votes, 1);
  rejected(s, 'korn');
  rejected(s, 'korn', 'hafen'); // stimmt schon zu
  rejected(s, 'korn', 'fremde');
  rejected(s, 'fremder Antrag');
  rejected({...s, active: 'tau'}, 'korn', 'handwerk');
  rejected({...s, wood: 3}, 'korn', 'handwerk');
  rejected({...s, gold: 79}, 'korn', 'gelehrte');
  assert.deepEqual(agenda(s, 'korn', 'gelehrte').cost, {gold: 80});
  assert.equal(agenda(s, 'korn', 'handwerk').votes, 2);
  assert.ok(decide(s, 'korn', 'handwerk'));
  assert.deepEqual([s.gold, s.wood, s.guilds.handwerk], [205, 4, 53]);
  assert.deepEqual([forecast(s).raw, forecast(s).net], [-5, 23]);
  assert.match(s.civicRecord[0].text, /2 von 3 Stimmen.*45 Gold, 4 Holz/);
  rejected(s, 'korn', 'handwerk');
});

test('Acht Abrechnungen, nächste Vorlage in Woche 13, nur ein dauerhafter Punkt je Gilde', () => {
  let s = fresh();
  const start = influence(s, 'handel').score;
  assert.ok(decide(s, 'korn', 'handwerk'));
  for (let i = 8; i > 0; i--) {
    s = reload(s);
    assert.deepEqual(s.initiative, {id: 'korn', left: i});
    const a = forecast(s);
    const base = forecast({...s, initiative: null});
    assert.equal(a.grain, base.grain + 6);
    assert.equal(a.trade, base.trade - 3);
    weeks(s, 1);
    assert.equal(s.lastReport.food, a.food);
  }
  assert.equal(s.initiative, null);
  assert.equal(s.nextMotion, 13);
  assert.equal(forecast(s).civic.grain, 0);
  weeks(s, 3);
  assert.equal(s.week, 12);
  rejected(s, 'schule');
  s.guilds.hafen = s.guilds.handwerk = 70;
  rejected(s, 'korn');
  weeks(s, 1);
  assert.ok(decide(s, 'korn'));
  assert.deepEqual(s.patrons, ['hafen']);
  assert.equal(influence(s, 'handel').score, start + 2); // Ansehen und Förderung
});

test('Schleusen und Abendschule haben unterschiedliche laufende Kosten und Wirkungen', () => {
  const s = fresh(), a = forecast(s);
  assert.ok(decide(s, 'wasser', 'hafen'));
  assert.equal(s.food, 88);
  assert.equal(forecast(s).wood, a.wood + 4);
  assert.equal(forecast(s).safety, a.safety + 10);
  assert.equal(forecast(s).target, a.target - 3);
  const t = fresh();
  assert.ok(decide(t, 'schule', 'handwerk'));
  assert.equal(forecast(t).target, a.target + 7);
  assert.equal(forecast(t).safety, a.safety - 4);
  weeks(t, 1);
  assert.equal(t.supers, 49);
});

test('Verfassung beeinflusst Mehrheit, Amtsbonus und Preis eines Dekrets', () => {
  const s = town();
  s.regime = 'parlament';
  assert.equal(agenda(s, 'korn').need, 2);
  assert.equal(agenda(s, 'handel').need, 3);
  assert.equal(agenda(s, 'handel').votes, 2);
  rejected(s, 'handel');
  assert.ok(decide(s, 'handel', 'handwerk'));
  assert.equal(s.wood, 80 - 18 - 4);
  const t = town();
  t.regime = 'tyrann';
  rejected(t, 'werk', 'hafen');
  assert.equal(agenda(t, 'werk').need, 0);
  assert.ok(decide(t, 'werk'));
  assert.deepEqual(t.guilds, {hafen: 47, handwerk: 47, gelehrte: 47});
  assert.equal(t.gold, 5000 - 780);
  assert.match(t.civicRecord[0].text, /Dekret/);
  rejected(t, 'handel');
});

test('Stadtrecht, Einfluss und freie Baustelle sind nötig. Ein Antrag bleibt parallel möglich.', () => {
  const s = town();
  s.lvl = fresh().lvl;
  Object.assign(s.lvl, {markt: 3, zoll: 1});
  assert.equal(influence(s, 'handel').score, 5);
  assert.equal(stage(s), false);
  rejected(s, 'handel', 'handwerk');
  Object.assign(s.lvl, {holz: 3, speicher: 2, wache: 1, schmiede: 2});
  assert.equal(stage(s), true);
  rejected(s, 'wissen', 'handwerk');
  assert.ok(build(s, 'felder'));
  rejected(s, 'handel', 'handwerk');
  weeks(s, 2);
  assert.ok(decide(s, 'handel', 'handwerk'));
  assert.equal(build(s, 'felder'), false);
  rejected(s, 'werk', 'hafen');
  assert.ok(decide(s, 'schule'));
  assert.deepEqual(reload(s).works, {id: 'handel', left: 4});
  assert.deepEqual(reload(s).initiative, {id: 'schule', left: 8});
});

test('Vorschau zählt das neue Wahrzeichen in der vierten Woche. Nur ein Profil wirkt.', () => {
  let s = town();
  for (const id of ['handel', 'werk', 'wissen']) {
    s.guilds = {hafen: 90, handwerk: 90, gelehrte: 90};
    const old = s.identity;
    assert.ok(decide(s, id));
    for (let i = 4; i > 1; i--) {
      assert.equal(s.works.left, i);
      assert.equal(forecast(s).civic.city, old);
      weeks(s, 1);
    }
    s = reload(s);
    const a = forecast(s), base = forecast({...s, works: null, identity: null});
    assert.equal(s.identity, old);
    assert.equal(a.civic.city, id);
    const deltas = ['trade', 'need', 'craft', 'cut', 'grain', 'maint', 'target'].map(k => a[k] - base[k]);
    assert.deepEqual(deltas, {
      handel: [24, 3, 0, 0, 0, 0, 0],
      werk: [0, 0, 18, 4, 0, 0, -3],
      wissen: [0, 0, 0, 0, 6, 12, 6]
    }[id]);
    weeks(s, 1);
    assert.equal(s.lastReport.net, a.net);
    assert.equal(s.works, null);
    assert.equal(s.identity, id);
    rejected(s, id);
  }
  const gold = s.gold;
  assert.ok(decide(s, 'handel'));
  assert.equal(s.gold, gold - 180);
  assert.equal(s.works.left, 1);
  s = reload(s);
  weeks(s, 1);
  assert.equal(s.identity, 'handel');
  assert.deepEqual(s.monuments, ['handel', 'werk', 'wissen']);
});

test('Alte Spielstände bleiben gültig. Widersprüchliche laufende Projekte werden abgewiesen.', () => {
  const s = town();
  s.regime = 'oligarchie';
  s.completed = ['Stadtrecht', 'Brot für alle'];
  s.jobs = ['gelehrte', 'hafen'];
  s.lvl.felder = 2;
  for (const key of Object.keys(newPolitics())) delete s[key];
  const loaded = reload(s);
  assert.deepEqual(loaded, {...s, ...newPolitics()});
  assert.ok(decide(loaded, 'korn', 'handwerk'));
  assert.ok(decide(loaded, 'handel', 'handwerk'));
  assert.deepEqual(reload(loaded), loaded);
  for (const bad of [
    {identity: 'handel'}, {monuments: ['werk', 'werk']}, {monuments: ['fremd']},
    {works: {id: 'handel', left: 5}}, {project: {id: 'felder', left: 1}},
    {patrons: ['stadt']}, {nextMotion: loaded.week + 1}, {initiative: {id: 'werk', left: 8}}
  ]) assert.throws(() => reload({...loaded, ...bad}), /Spielstand/);
});
