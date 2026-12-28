// Vom Projektordner aus mit „node --test tests/game.cjs“ ausführen (Node 18+).
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fresh, advance, forecast, build, toggleLaw, charter, choose, deliver, deal, possible,
  ALL, E, B, BUILDINGS, LAWS, GUILD, RES, LOG_MAX, season, year, cost, timber, capacity, launch, ROUTES,
  REGIMES, decodeSave
} = require('./rules.js');

const stock = ['gold', 'wood', 'beer', 'food'];
const tick = s => assert.equal(advance(s, () => 0.99), true);

function fullTown() {
  const s = fresh();
  for (const b of BUILDINGS) s.lvl[b.id] = b.max;
  return Object.assign(s, {week: 49, gold: 500, food: 100, wood: 50, beer: 20, grudge: 10});
}

test('IDs der Gebäude, Gesetze und Ereignisse sind eindeutig', () => {
  for (const list of [ALL, BUILDINGS, LAWS]) {
    assert.ok(list.every(item => item.id));
    assert.equal(new Set(list.map(item => item.id)).size, list.length);
  }
  for (const b of BUILDINGS) if (b.req) assert.ok(B[b.req], b.id);
});

test('Vorschau berücksichtigt die neue Feldstufe schon in der Abschlusswoche', () => {
  const s = fresh();
  const price = cost(s, B.felder);
  const gold = s.gold;
  assert.ok(build(s, 'felder'));
  assert.equal(s.gold, gold - price);
  assert.equal(build(s, 'holz'), false);
  tick(s);
  assert.equal(s.project.left, 1);
  const before = structuredClone(s);
  const f = forecast(s);
  assert.deepEqual(s, before, 'Die Vorschau verändert die Stadt');
  assert.equal(f.b.id, 'felder');
  assert.equal(f.food, 2 * 8 + 7 - Math.round(s.pop * 0.3));
  tick(s);
  assert.equal(s.project, null);
  assert.equal(s.lvl.felder, 2);
  assert.equal(s.gold, before.gold + f.net);
  assert.equal(s.food, before.food + f.food);
});

test('Baukosten, Voraussetzungen und Höchststufen werden geprüft', () => {
  const s = fullTown();
  for (const b of BUILDINGS) assert.equal(build(s, b.id), false, b.id);
  s.lvl.esse = s.lvl.schmiede = 0;
  assert.equal(build(s, 'esse'), false);
  s.lvl.schmiede = 1;
  s.gold = cost(s, B.esse);
  s.wood = timber(s, B.esse) - 1;
  const before = structuredClone(s);
  assert.equal(build(s, 'esse'), false);
  assert.deepEqual(s, before);
  s.wood++;
  assert.ok(build(s, 'esse'));
  assert.equal(s.wood + s.gold, 0);
});

test('Die Werft braucht Holz, das Brauhaus schont die Nahrungsreserve', () => {
  const s = fresh();
  s.lvl.werft = s.lvl.brau = 2;
  s.wood = 3;
  s.food = 12;
  const a = forecast(s);
  assert.equal(a.ships, 1);
  assert.equal(a.wood, -2);
  assert.equal(a.brew, 0);
  s.food = 100;
  const b = forecast(s);
  assert.equal(b.brew, 2);
  assert.equal(b.raw, a.raw - 4);
  tick(s);
  assert.equal(s.beer, 2);
  assert.equal(s.wood, 1);
});

test('Jahreszeiten wechseln mit der Abrechnung, auch zum Jahresbeginn', () => {
  const s = fresh();
  for (const [week, next, harvest] of [[12, 1, 1], [24, 2, 2], [36, 3, -2], [48, 0, 0]]) {
    s.week = week;
    s.lastEvent = week;
    assert.equal(forecast(s).harvest, harvest * s.lvl.felder);
    tick(s);
    assert.equal(season(s.week), next);
    assert.equal(year(s.week), week === 48 ? 2 : 1);
  }
});

test('Aufträge höchstens einmal pro Gilde und Jahreszeit, Nothilfe mit Wartefrist', () => {
  const s = fullTown();
  s.week = 12;
  for (const id of Object.keys(GUILD)) {
    assert.ok(deliver(s, id));
    assert.equal(deliver(s, id), false);
    assert.equal(s.guilds[id], 60);
  }
  s.lastEvent = s.week;
  tick(s);
  assert.deepEqual(s.jobs, []);
  assert.ok(deliver(s, 'hafen'));
  s.food = capacity(s);
  assert.equal(deal(s, 'grain'), false);
  s.gold = s.food = 0;
  assert.ok(deal(s, 'aid'));
  s.gold = 0;
  assert.equal(deal(s, 'aid'), false);
});

test('Zunftzwang hat einen Preis. Ordnung und hohe Steuern wirken sich aus.', () => {
  const s = fresh();
  const start = forecast(s);
  assert.equal(toggleLaw(s, 'geleit'), false);
  assert.ok(toggleLaw(s, 'zunftzwang'));
  assert.equal(forecast(s).target, start.target - 2);
  assert.equal(forecast(s).craft, start.craft + 6);
  assert.ok(toggleLaw(s, 'marktfrieden'));
  assert.ok(toggleLaw(s, 'brotpreis'));
  assert.equal(toggleLaw(s, 'feuerordnung'), false);
  s.order = 10;
  assert.ok(forecast(s).theft > start.theft);
  s.tax = 20;
  for (let n = 0; n < 4; n++) {
    tick(s);
    if (s.active) assert.ok(choose(s, 0));
  }
  s.tax = 10;
  assert.ok(forecast(s).tax < start.tax);
});

test('Verfassungen brauchen Stadtrecht, Rückhalt und zwölf Wochen bis zur nächsten Wahl', () => {
  const s = fresh();
  s.guilds.hafen = 90;
  assert.equal(charter(s, 'doge'), false);
  s.lvl = fullTown().lvl;
  assert.equal(charter(s, 'meister'), false);
  const trade = forecast(s).trade;
  assert.ok(charter(s, 'doge'));
  assert.ok(forecast(s).trade > trade);
  s.week += 11;
  assert.equal(charter(s, 'rat'), false);
  s.week++;
  assert.ok(charter(s, 'rat'));
});

test('Tyrannei und Oligarchie drehen an echten Regeln', () => {
  const s = fullTown();
  s.gold = 1000;
  s.tax = 20;
  s.grudge = 10;
  assert.equal(charter(s, 'tyrann'), false, 'Ordnung fehlt');
  s.order = 70;
  assert.ok(charter(s, 'tyrann'));
  const tyr = forecast(s);
  const rat = forecast({...structuredClone(s), regime: 'rat'});
  assert.ok(tyr.tax > rat.tax, '+35 % Steuern');
  assert.equal(tyr.target - rat.target, -12);
  assert.equal(tyr.safety - rat.safety, 10);
  assert.equal(charter(s, 'rat'), false, 'zwölf Wochen Wartezeit');
  s.lastEvent = s.week;
  tick(s);
  assert.equal(s.grudge, 9, 'Unmut schmilzt trotz 20 % Steuern');
  s.week = 51; s.lastEvent = s.week; s.tax = 10;
  const guild = s.guilds.hafen;
  tick(s);
  assert.equal(s.guilds.hafen, guild - 1, 'Gildenmisstrauen alle vier Wochen');
  s.happy = 30; s.lastEvent = s.week; s.grudge = 0;
  const pop = s.pop;
  tick(s);
  assert.equal(s.pop, pop - 1, 'Abwanderung ab 45 Zufriedenheit');
  s.week += 11;
  s.gold = 299;
  assert.equal(charter(s, 'oligarchie'), false, 'Wahlgeld fehlt');
  s.gold = 1000;
  assert.ok(charter(s, 'oligarchie'));
  assert.equal(s.gold, 700, '300 Gold Wahlgeld');
  const oli = forecast(s);
  const base = forecast({...structuredClone(s), regime: 'rat'});
  assert.ok(oli.tax > base.tax && oli.trade > base.trade);
  assert.equal(oli.target - base.target, -6);
  assert.equal(oli.safety - base.safety, -4);
  s.lvl.felder = 0;
  assert.ok(cost(s, B.felder) < cost({...structuredClone(s), regime: 'rat'}, B.felder), 'Baukosten −20 %');
  assert.equal(decodeSave(JSON.stringify(s)).regime, 'oligarchie', 'Spielstand behält die Verfassung');
});

test('Der Tau-Streit sperrt die Woche und beeinflusst den Möwenrat auch nach dem Laden', () => {
  let s = fresh();
  assert.ok(build(s, 'fischer'));
  tick(s);
  tick(s);
  s = decodeSave(JSON.stringify(s));
  assert.equal(s.active, 'tau');
  assert.equal(advance(s), false);
  assert.equal(toggleLaw(s, 'zunftzwang'), false);
  assert.equal(deal(s, 'grain'), false);
  assert.ok(choose(s, 2));
  assert.equal(s.pending.length, 1);
  const follow = s.pending[0];
  s = decodeSave(JSON.stringify(s));
  tick(s);
  tick(s);
  tick(s);
  assert.equal(s.active, 'moewen');
  assert.equal(choose({...s, choices: {tau: 1}}, 2), false);
  assert.ok(choose(s, 2));
  assert.equal(forecast(s).need, Math.round(s.pop * 0.3) + 1);
  tick(s);
  assert.equal(s.week, follow.due);
  assert.ok(s.notices.includes(follow.text));
  assert.equal(s.pending.length, 0);
  tick(s);
  assert.equal(s.chronicle.filter(line => line.includes(follow.text)).length, 1);
});

const stories = [
  ['handel', 'heimatluft', 'kuemmelbrot'],
  ['werk', 'blechmann', 'kleinwerk'],
  ['wissen', 'leihstunde', 'fehlminute']
];

function storyTown(identity) {
  return Object.assign(fullTown(), {identity, monuments: [identity]});
}

for (const [identity, first, second] of stories) {
  test('Stadtgeschichte ' + identity + ' behält genau die passende Zusatzoption nach dem Laden', () => {
    const opening = E[first], sequel = E[second];
    assert.ok(opening && sequel, first + ' → ' + second);
    assert.equal(opening.options.length, 3);
    assert.equal(possible(opening, fullTown()), false);
    for (const i of opening.options.keys()) {
      const s = storyTown(identity);
      assert.ok(possible(opening, s));
      assert.equal(possible(sequel, s), false, 'Die Fortsetzung kommt erst nach der ersten Entscheidung');
      s.active = first;
      assert.ok(choose(s, i));
      assert.equal(s.choices[first], i);
      assert.ok(possible(sequel, s));

      // Zwei allgemeine Antworten, dann je ein eigener Zweig für die drei Vorgeschichten.
      const visible = t => sequel.options.flatMap((op, n) => !op.when || op.when(t) ? [n] : []);
      assert.deepEqual(visible(s), [0, 1, i + 2]);
      s.active = second;
      const loaded = decodeSave(JSON.stringify(s));
      assert.equal(loaded.identity, identity);
      assert.deepEqual(loaded.monuments, [identity]);
      assert.equal(loaded.choices[first], i);
      assert.equal(loaded.active, second);
      assert.ok(possible(sequel, loaded));
      assert.deepEqual(visible(loaded), [0, 1, i + 2]);
      for (const other of opening.options.keys()) {
        if (other !== i) assert.equal(choose(loaded, other + 2), false);
      }
      assert.ok(choose(loaded, i + 2));
      assert.equal(loaded.choices[second], i + 2);
      assert.equal(possible(sequel, loaded), false, 'Die Fortsetzung ist einmalig');
    }
  });
}

// Verschiedene Vorgeschichten, darunter beide Verläufe der Möwenpetition und
// unterschiedliche verärgerte Gilden. Der Index bleibt auch bei verborgenen Optionen stabil.
function scenarios() {
  const cases = [];
  for (const week of [49, 88]) {
    for (const guild of Object.keys(GUILD)) {
      for (const poor of [false, true]) {
        const s = fullTown();
        s.week = week;
        s.guilds[guild] = 15;
        s.food = 25;
        s.choices = {tau: 0, moewen: week === 49 ? 0 : 1, zirkus: 0, brunnen: 0, fundamt: 0};
        if (poor) for (const k of stock) s[k] = 0;
        cases.push(s);
      }
    }
  }
  for (const regime of Object.keys(REGIMES)) cases.push({...fullTown(), regime});
  for (const [identity, first] of stories) {
    const start = storyTown(identity);
    cases.push(start);
    for (const i of E[first].options.keys()) {
      const s = storyTown(identity);
      s.choices[first] = i;
      s.used[first] = true;
      cases.push(s);
    }
  }
  return cases;
}

test('Kein Ratsbeschluss blockiert die Stadt bei leerer Kasse', () => {
  for (const e of ALL) {
    for (const s of scenarios()) {
      s.gold = 0;
      if (!possible(e, s)) continue;
      s.active = e.id;
      assert.ok(e.options.some((_, i) => choose(structuredClone(s), i)), e.id);
    }
  }
});

test('Jede Antwort lässt sich ausführen. Unbezahlbare Optionen ändern nichts.', () => {
  for (const e of ALL) {
    for (const [i, op] of e.options.entries()) {
      const label = e.id + ' / ' + op.label;
      const s = scenarios().find(t => possible(e, t) && (!op.when || op.when(t)));
      assert.ok(s, label + ' braucht einen passenden Testfall');
      for (const k of Object.keys(op.fx)) assert.ok(Object.hasOwn(RES, k), label + ' / ' + k);
      s.active = e.id;
      for (const k of stock.filter(k => op.fx[k] < 0)) {
        const short = structuredClone(s);
        short[k] = -op.fx[k] - 1;
        const before = structuredClone(short);
        assert.equal(choose(short, i), false, label);
        assert.deepEqual(short, before, label);
      }
      assert.ok(choose(s, i), label);
      assert.equal(s.active, null, label);
      assert.equal(s.choices[e.id], i, label);
      assert.ok(s.chronicle.at(-1).includes(op.note), label);
      assert.equal(choose(s, i), false, label);
      if (e.single) assert.equal(possible(e, s), false, label);
    }
  }
});

test('Ein Jahrzehnt mit und ohne Ausbau bleibt spielbar, auch nach Hungersnöten', () => {
  for (const s of [fresh(), fullTown()]) {
    const developed = !!s.lvl.werft;
    let seed = 937;
    const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 2 ** 32;
    let hunger = false;
    for (let i = 0; i < 480; i++) {
      hunger ||= forecast(s).hunger;
      assert.ok(advance(s, random));
      if (s.active) assert.ok(E[s.active].options.some((_, n) => choose(s, n)), s.active);
      for (const k of stock) assert.ok(Number.isInteger(s[k]) && s[k] >= 0, k);
      for (const value of [s.happy, s.order, s.supers, ...Object.values(s.guilds)]) {
        assert.ok(value >= 0 && value <= 100);
      }
      assert.ok(s.pop >= 10);
      assert.ok(s.chronicle.length <= LOG_MAX);
      assert.equal(new Set(s.completed).size, s.completed.length);
    }
    if (!developed) assert.ok(hunger);
    else assert.ok(s.completed.includes('Perle des Nordens'));
  }
});

test('M1.1 behält Baustelle, Chronik und die Erinnerung an die Seiler', () => {
  const x = fresh();
  delete x.version;
  x.week = 8;
  x.chronicle = ['<b>Woche 4:</b> Der Tau-Streit &mdash; Die Seiler beg&uuml;nstigen. Frische Taue.'];
  x.used.tau = true;
  x.project = {id:'fischer', left:1};
  x.pending = [{due:9,text:'Die Gilden gr&uuml;&szlig;en.',fx:{gold:20}}];
  delete x.lvl.werft;
  const s = decodeSave(JSON.stringify(x));
  assert.equal(s.choices.tau, 0);
  assert.equal(s.lvl.werft, 0);
  tick(s);
  assert.equal(s.lvl.fischer, 2);
  assert.ok(s.notices.includes('Die Gilden grüßen.'));
  assert.equal(s.active, 'moewen');
  const reload = decodeSave(JSON.stringify(s));
  assert.equal(advance(reload), false);
  assert.ok(choose(reload, 2));
  assert.throws(() => decodeSave('{}'));
  assert.throws(() => decodeSave(JSON.stringify({...reload,active:'unbekannt'})));
});

test('Neun Funde reisen nur einmal heim, auch über einen Neustart hinweg', () => {
  let s = fullTown();
  assert.equal(launch(s,'salz'), false);
  for (const id of Object.keys(ROUTES)) {
    for(let n=0;n<3;n++) {
      Object.assign(s,{gold:5000,food:400,wood:50,beer:50});
      const ships = forecast(s).ships;
      assert.ok(launch(s,id));
      assert.equal(launch(s,id),false);
      assert.equal(forecast(s).ships,ships-1);
      const due = s.voyage.due;
      s = decodeSave(JSON.stringify(s));
      while(s.week<due) {
        assert.equal(s.atlas[id],n);
        tick(s);
        if(s.active)assert.ok(E[s.active].options.some((_,i)=>choose(s,i)));
      }
      assert.equal(s.voyage,null);
      assert.equal(s.atlas[id],n+1);
    }
    assert.equal(launch(s,id),false);
  }
  assert.equal(s.chronicle.filter(c=>c.includes('Der Atlas ist vollständig')).length,1);
});
