/**
 * The theme catalogue is findable.
 *
 * THE DEFECT THIS FIXES
 *
 * The catalogue was a 3,190-px block of 51 swatches in eight family
 * sections, all open. To find "Arctic" a person scrolled. There was
 * no search, no filter, and no way to collapse a family - and the
 * catalogue is the single largest contributor to the studio's right
 * column's height.
 *
 * WHAT IS ASSERTED
 *
 *  - The search filters what is SHOWN. It never narrows what is
 *    AVAILABLE: clearing the box brings all 51 themes back.
 *  - The count follows the filter.
 *  - A family is a disclosure, closed by default.
 *  - A family holding the form's current theme is open regardless.
 *  - A search opens every family that has a match, because a filtered
 *    result hidden behind a closed family is a result nobody can see.
 *
 * TWO COUNTS, AND THE DIFFERENCE MATTERS
 *
 * "Available" and "visible" are not the same number. A closed family
 * is `hidden`, so its swatches are in the DOM but not in the
 * accessibility tree - which is exactly right, because a closed
 * family is not on screen and so is not reachable.
 *
 *   availableThemes() - every theme swatch in the DOM.
 *   visibleThemes()   - the theme swatches a person can actually see.
 *
 * The filter assertions use `availableThemes`, because the search
 * filters what is available to be CHOSEN. The disclosure assertions
 * use `visibleThemes`.
 */

import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';

import { CataloguePicker } from '../src/studio/CataloguePicker.js';
import type { FormDefinition } from '../src/core/registry/registry.js';

/*
 * The form carries a catalogue THEME, so the field is `themeId` -
 * the theme and the template are separate fields, and the catalogue
 * picker writes the theme one.
 */
const FORM = {
  id: 'form-1',
  name: 'Race Registration',
  templateId: 'noetroniq-light',
  themeId: 'catalogue:nq:arctic:light',
} as FormDefinition;

/** Every theme swatch in the DOM, whether or not its family is open. */
function availableThemes(): number {
  return document.querySelectorAll('input[name="fx-catalogue-theme"]').length;
}

/** The theme swatches a person can actually see right now. */
function visibleThemes(): number {
  return screen.queryAllByRole('radio', { name: /— Light$/ }).length;
}

function renderPicker(overrides: Partial<React.ComponentProps<typeof CataloguePicker>> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <CataloguePicker
      form={FORM}
      brand="nq"
      onBrandChange={() => {}}
      mode="light"
      onModeChange={() => {}}
      onChange={onChange}
      {...overrides}
    />,
  );
  return { ...utils, onChange };
}

/** The button that toggles a family. */
function familyToggle(hue: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${hue}`, 'i') });
}

/**
 * The panel holding a family's swatches.
 *
 * Found by its DOM attribute rather than by role, because a `hidden`
 * element is removed from the accessibility tree ENTIRELY - it is
 * not a radiogroup with a hidden flag as far as assistive technology
 * is concerned. That is the point: a closed family is not on screen
 * and so is not reachable.
 */
function familyPanel(hue: string): HTMLElement {
  const panel = document.querySelector(`[role="radiogroup"][aria-label="${hue} themes"]`);
  if (!panel) throw new Error(`no panel for the ${hue} family`);
  return panel as HTMLElement;
}

describe('the theme catalogue', () => {
  it('offers every theme of the brand and mode before anything is searched', () => {
    renderPicker();
    // 51 themes in the nq brand, one mode.
    expect(availableThemes()).toBe(51);
  });

  it('filters the swatches by the theme name', () => {
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'arctic' } });

    // "Arctic" is one theme in the nq brand.
    expect(availableThemes()).toBe(1);
    expect(screen.getByRole('radio', { name: /Arctic/ })).toBeTruthy();
  });

  it('filters the swatches by the family', () => {
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'burgundy' } });

    // EIGHT, and that is the design. Five are canonically burgundy
    // (the brand calls them "orange" - it has no true burgundy in its
    // palette), and three more are themes the brand calls "burgundy"
    // whose canonical family is grey. A person searching either
    // naming finds all of them, so the search cannot miss a theme
    // that the picker would have shown.
    expect(availableThemes()).toBe(8);
  });

  it('matches the family under the brand\'s own naming as well as the canonical one', () => {
    // The nq brand calls its burgundy themes "orange" - the
    // canonical family is "burgundy", the brand's own naming is
    // "orange". A person who searched either word must find them,
    // because the brand's naming is what the swatch is filed under in
    // that brand.
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'orange' } });
    const orange = availableThemes();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'burgundy' } });
    const burgundy = availableThemes();

    expect(orange).toBeGreaterThan(0);
    expect(burgundy).toBeGreaterThan(0);
  });

  it('shows no swatches for a search that matches nothing', () => {
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'zzzznotatheme' } });

    expect(availableThemes()).toBe(0);
  });

  it('brings every theme back when the search is cleared', () => {
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'arctic' } });
    expect(availableThemes()).toBe(1);

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: '' } });
    expect(availableThemes()).toBe(51);
  });

  it('the count says how many themes there are', () => {
    renderPicker();
    expect(screen.getByText('51 themes')).toBeTruthy();
  });

  it('the count follows the filter', () => {
    renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'arctic' } });

    expect(screen.getByText('1 of 51 themes')).toBeTruthy();
  });

  it('every theme stays selectable - the search hides, it does not remove', () => {
    const { onChange } = renderPicker();

    // The search narrows what is on offer.
    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'cerulean' } });
    expect(availableThemes()).toBe(1);

    // And the visible one is still choosable.
    fireEvent.click(screen.getByRole('radio', { name: /Cerulean/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('catalogue:nq:cerulean:light');
  });

  it('a theme that is off screen is still choosable once the search is cleared', () => {
    const { onChange } = renderPicker();

    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'arctic' } });
    fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: '' } });

    // Cerulean is in the blue family, which is open because it holds
    // the form's current theme.
    fireEvent.click(screen.getByRole('radio', { name: /Cerulean/ }));
    expect(onChange).toHaveBeenCalledWith('catalogue:nq:cerulean:light');
  });

  it('every theme is choosable once every family is open', () => {
    const { onChange } = renderPicker();

    // Open all eight families.
    for (const hue of ['Blue', 'Purple', 'Burgundy', 'Amber', 'Orange', 'Green', 'Grey', 'Chrome']) {
      fireEvent.click(familyToggle(hue));
    }

    // All 51 are now on screen, and one of them can be chosen.
    expect(visibleThemes()).toBe(51);
    fireEvent.click(screen.getByRole('radio', { name: /Thistle/ }));
    expect(onChange).toHaveBeenCalled();
  });

  describe('the families are disclosures', () => {
    it('a family is closed by default', () => {
      renderPicker();

      // Purple holds no current theme, so it is shut like the rest.
      expect(familyToggle('Purple').getAttribute('aria-expanded')).toBe('false');
    });

    it('a closed family shows none of its swatches', () => {
      renderPicker();

      // Every swatch is in the DOM (the search hides, it does not
      // remove) but a closed family is not VISIBLE. The ten on
      // screen are the Blue family's - it is open because it holds
      // the form's current theme.
      expect(familyPanel('Purple').hasAttribute('hidden')).toBe(true);
      expect(visibleThemes()).toBe(10);
    });

    it('a closed family is not in the accessibility tree', () => {
      renderPicker();

      // A `hidden` element is removed from the accessibility tree
      // ENTIRELY - not a radiogroup with a hidden flag. That is what
      // makes a closed family unreachable rather than merely unseen.
      expect(screen.queryByRole('radiogroup', { name: 'Purple themes' })).toBeNull();
      expect(screen.queryByRole('radiogroup', { name: 'Blue themes' })).toBeTruthy();
    });

    it('clicking the family opens it', () => {
      renderPicker();

      fireEvent.click(familyToggle('Purple'));

      expect(familyPanel('Purple').hasAttribute('hidden')).toBe(false);
      expect(familyToggle('Purple').getAttribute('aria-expanded')).toBe('true');
    });

    it('opening a family does not close the one holding the current theme', () => {
      renderPicker();

      // Blue is open because it holds Arctic. Opening another family
      // must not close it - a person who opened Purple still needs to
      // see where the current theme is.
      fireEvent.click(familyToggle('Purple'));

      expect(familyToggle('Blue').getAttribute('aria-expanded')).toBe('true');
    });

    it('clicking it again closes it', () => {
      renderPicker();

      const toggle = familyToggle('Purple');
      fireEvent.click(toggle);
      fireEvent.click(toggle);

      expect(familyToggle('Purple').getAttribute('aria-expanded')).toBe('false');
    });

    it('the family holding the current theme is open', () => {
      // The form's template is "catalogue:nq:arctic:light" - Arctic is
      // a blue theme, so the Blue family must be open.
      renderPicker();

      expect(familyToggle('Blue').getAttribute('aria-expanded')).toBe('true');
      expect(familyPanel('Blue').hasAttribute('hidden')).toBe(false);
    });

    it('a search opens every family that has a match', () => {
      renderPicker();

      fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'a' } });

      // Every family with a match is open.
      for (const name of ['Blue', 'Purple', 'Amber', 'Green']) {
        expect(familyToggle(name).getAttribute('aria-expanded')).toBe('true');
      }
    });

    it('a family with no match is not shown at all', () => {
      renderPicker();

      fireEvent.change(screen.getByLabelText('Search themes'), { target: { value: 'arctic' } });

      // Arctic is blue. The purple family has no match, so it has
      // nothing to show and it is not rendered - an empty family
      // heading is a heading that lies about what is on screen.
      const purple = document.querySelector('[role="radiogroup"][aria-label="Purple themes"]');
      expect(purple).toBeNull();
    });

    it('the family toggle is a button, so the disclosure state is announced with the heading', () => {
      renderPicker();

      const toggle = familyToggle('Blue');
      expect(toggle.tagName).toBe('BUTTON');
      expect(toggle.getAttribute('aria-controls')).toBeTruthy();
    });

    it('the family heading is still a heading, so the outline keeps its shape', () => {
      renderPicker();

      // The families sit under the "Theme" group's h2, so they are
      // h3s. A heading that skips a level breaks the outline.
      const headings = screen.getAllByRole('heading', { level: 3 });
      const names = headings.map((h) => h.textContent ?? '');
      expect(names.some((n) => n.includes('Blue'))).toBe(true);
    });

    it('a closed family is actually hidden, not merely marked hidden', () => {
      // THE DEFECT THIS CATCHES
      //
      // The family panels were closed with the `hidden` attribute,
      // and the markup was correct - but `.fx-template-grid` sets
      // `display: grid`, which BEATS the user agent stylesheet's
      // `[hidden] { display: none }`. So a closed family was still
      // painted on screen while announcing itself as hidden: visible
      // to a person, invisible to a screen reader.
      //
      // A JSDOM test cannot see this - it applies no CSS. So the
      // rule itself is asserted, because the rule is the fix.
      const css = readFileSync(
        join(__dirname, '..', 'src', 'studio', 'studio.css'),
        'utf8',
      );
      const rule = css.match(/\.fx-template-grid\[hidden\]\s*\{[^}]*\}/);
      expect(rule).toBeTruthy();
      expect(rule?.[0]).toMatch(/display:\s*none/);
    });

    it('every family says how many themes it holds', () => {
      renderPicker();

      // Blue holds 10 in the nq brand, chrome holds 3. A person
      // deciding whether to open a family can see whether it is
      // worth opening.
      expect(familyToggle('Blue').textContent).toContain('10');
      expect(familyToggle('Chrome').textContent).toContain('3');
    });
  });
});
