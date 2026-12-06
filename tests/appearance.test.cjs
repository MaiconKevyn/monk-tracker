const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {habitIcons, habitColors} = require('../web/model');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('every gallery symbol has a web glyph and an Android widget drawable', () => {
  const glyphs = vm.runInNewContext(read('web/icons.js') + '\npaths');
  const widgetIcons = read('android/app/src/main/java/app/retiro/habitos/HabitIcons.java');
  for (const key of Object.keys(habitIcons)) {
    assert.ok(widgetIcons.includes('case "' + key + '":'), key);
    assert.ok(Object.hasOwn(glyphs, key), key);
    assert.match(read('android/app/src/main/res/drawable/ic_habit_' + key + '.xml'), /android:pathData=/);
  }
});

test('every gallery color defines light and dark widget and diary accents', () => {
  const css = read('web/habit-appearance.css');
  for (const key of Object.keys(habitColors)) {
    for (const mode of ['light', 'dark']) {
      assert.match(css, new RegExp('--habit-' + key + '-' + mode + ': #[0-9a-f]{6};'), key);
    }
    assert.ok(css.includes('[data-habit-color="' + key + '"]'), key);
  }
});
