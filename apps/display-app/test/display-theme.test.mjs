import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DISPLAY_THEME,
  DISPLAY_THEME_IDS,
  isValidDisplayThemeValue,
  normalizeDisplayThemeValue,
  resolveDisplayThemePalette,
} from '../../../packages/shared/dist/index.js';

test('All 18 preset display themes and custom hex themes resolve high-contrast palettes', () => {
  assert.equal(DISPLAY_THEME_IDS.length, 18);
  assert.equal(DEFAULT_DISPLAY_THEME, 'green');

  for (const id of DISPLAY_THEME_IDS) {
    assert.equal(isValidDisplayThemeValue(id), true);
    const palette = resolveDisplayThemePalette(id);
    assert.equal(palette.id, id);
    assert.ok(palette.pageBgGradient.includes('linear-gradient'));
    assert.ok(palette.tableHeaderGradient.includes('linear-gradient'));
    assert.match(palette.swatchHex, /^#[0-9A-Fa-f]{6}$/);
  }

  // Custom hex themes (including bright yellow where header text contrast must auto-darken)
  assert.equal(isValidDisplayThemeValue('#facc15'), true);
  assert.equal(normalizeDisplayThemeValue('#facc15'), '#FACC15');
  const brightCustom = resolveDisplayThemePalette('#facc15');
  assert.equal(brightCustom.id, '#FACC15');
  assert.equal(brightCustom.label, 'Custom (#FACC15)');
  assert.equal(brightCustom.swatchHex, '#FACC15');
  assert.notEqual(brightCustom.primaryAccentHex, '#FACC15');

  // Invalid theme falls back safely to default green
  assert.equal(isValidDisplayThemeValue('not-a-theme'), false);
  assert.equal(normalizeDisplayThemeValue('not-a-theme'), 'green');
  assert.equal(resolveDisplayThemePalette('not-a-theme').id, 'green');
});
