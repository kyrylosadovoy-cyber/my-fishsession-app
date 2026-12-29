const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const saved = new Map();
const context = vm.createContext({
  document: { documentElement: {} },
  localStorage: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) }
});
for (const file of ['i18n.js', 'weather.js', 'advisor.js', 'advice-i18n.js'])
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
const run = source => vm.runInContext(source, context);
run("FishI18n.set('ru')");
assert.equal(run("FishI18n.t('Settings')"), 'Настройки');
assert.equal(saved.get('fishsession-language'), 'ru');
assert.equal(run("FishI18n.format('{n} sessions', {n: 4})"), 'Рыбалок: 4');
assert.equal(run("FishAdviceI18n.text('Spinning starting plan')"), 'Начальный план со спиннингом');
run("FishI18n.set('nl')");
assert.equal(run("FishI18n.fishName('Pike')"), 'Snoek');
assert.equal(run("FishingAdvisor.speciesKey('Snoekbaars')"), 'walleye');
assert.equal(run("FishingAdvisor.suggest({species:'Snoekbaars'}).method"), 'spinning');
assert.equal(run("FishAdviceI18n.text('Place entered: My lake.')"), 'Ingevoerde plek: My lake.');
assert.ok(run("FishAdviceI18n.text(FishingAdvisor.suggest({species:'Snoek', water:'river'}).steps[0])").includes('stroom'));
run("FishI18n.set('en')");
assert.equal(run("FishI18n.t('Settings')"), 'Settings');
console.log('Language preference, templates, advice and species translations passed.');
