const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Direkt die Logik der ausgelieferten Einzeldatei testen, ohne DOM und ohne Kopie der Regeln.
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const code = html.match(/<script>([\s\S]*?)\/\* Vignetten von Alt-Kramm/);
assert.ok(code, 'Spielregeln vor den Vignetten in index.html nicht gefunden');
const saveLogic = html.match(/function plain\(text\)[\s\S]*?(?=let canStore=)/);
assert.ok(saveLogic, 'Spielstand-Parser in index.html nicht gefunden');
module.exports = Function(code[1] + saveLogic[0] + `
  return {
    fresh, advance, forecast, build, toggleLaw, charter, choose, deliver, deal, possible,
    ALL, E, B, BUILDINGS, LAWS, GUILD, RES, LOG_MAX, season, year, cost, timber, capacity, launch, ROUTES,
    REGIMES, decodeSave, newPolitics, influence, agenda, decide, stage
  };
`)();
