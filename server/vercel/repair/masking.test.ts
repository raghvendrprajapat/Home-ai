import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as app from '../../../apps/web/src/repair/masking';
import { maskPersonal } from './masking';
import { MUST_MASK, MUST_NOT_MASK } from './masking-cases';

// D101 HR05 Claude-authored builder tests. The expected outputs are in masking-cases.ts, worked out by hand from R5.
describe('the table', () => {
  it('has at least 50 must-mask and 50 must-not cases (R5)', () => {
    expect(MUST_MASK.length).toBeGreaterThanOrEqual(50);
    expect(MUST_NOT_MASK.length).toBeGreaterThanOrEqual(50);
  });
  it('has no duplicate inputs', () => {
    expect(new Set(MUST_MASK.map(c => c.input)).size).toBe(MUST_MASK.length);
    expect(new Set(MUST_NOT_MASK).size).toBe(MUST_NOT_MASK.length);
  });
});

describe.each([['server copy', maskPersonal], ['app copy', app.maskPersonal]] as const)('%s', (_name, mask) => {
  it('masks every must-mask case exactly (recall 100%, target ≥ 99%)', () => {
    const wrong = MUST_MASK.filter(c => mask(c.input).text !== c.expected).map(c => `${c.input} → ${mask(c.input).text}`);
    expect(wrong).toEqual([]);
  });
  it('changes nothing in the must-not cases (no false positives)', () => {
    const changed = MUST_NOT_MASK.filter(text => mask(text).text !== text).map(text => `${text} → ${mask(text).text}`);
    expect(changed).toEqual([]);
    for (const text of MUST_NOT_MASK) expect(mask(text).hits).toEqual({ phone: 0, email: 0, id: 0, failed: false });
  });
  it('counts what it hid', () => {
    expect(mask('Raju 9876543210, raju@mail.com, Aadhaar 1234 5678 9012').hits).toEqual({ phone: 1, email: 1, id: 1, failed: false });
    expect(mask('tap leaks; call 011-2345 6789 or 98765 43210').hits).toEqual({ phone: 2, email: 0, id: 0, failed: false });
    expect(mask('x@y.in, z@w.in').hits).toEqual({ phone: 0, email: 2, id: 0, failed: false });
    expect(mask('nothing here').hits).toEqual({ phone: 0, email: 0, id: 0, failed: false });
  });
  it('fails closed: an input that is not text gives an empty text and failed = true', () => {
    for (const bad of [undefined, null, 5, {}, ['9876543210']]) {
      expect(mask(bad as unknown as string)).toEqual({ text: '', hits: { phone: 0, email: 0, id: 0, failed: true } });
    }
  });
  it('handles empty text', () => { expect(mask('')).toEqual({ text: '', hits: { phone: 0, email: 0, id: 0, failed: false } }); });
});

describe('both copies are the same code', () => {
  it('give identical output and hits on the whole table', () => {
    for (const text of [...MUST_MASK.map(c => c.input), ...MUST_NOT_MASK]) expect(app.maskPersonal(text)).toEqual(maskPersonal(text));
  });
  it('are the same file, byte for byte', () => {
    const here = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(here('./masking.ts')).toBe(here('../../../apps/web/src/repair/masking.ts'));
  });
});

describe('properties', () => {
  const piece = fc.constantFrom('0', '1', '5', '6', '7', '8', '9', ' ', '-', '+', '(', ')', 'a', 'x', '@', '.', '९', '₹', '\n');
  const text = fc.array(piece, { maxLength: 60 }).map(parts => parts.join(''));
  const tenDigitRun = /(?<!\d)[6-9]\d{9}(?!\d)/;

  it('the output never holds a 10-digit run starting 6–9', () => {
    fc.assert(fc.property(text, t => { expect(maskPersonal(t).text).not.toMatch(tenDigitRun); }));
    fc.assert(fc.property(fc.stringMatching(/^[6-9][0-9]{9}$/), fc.string({ maxLength: 8 }).filter(s => !/\d/.test(s)), fc.string({ maxLength: 8 }).filter(s => !/\d/.test(s)),
      (number, before, after) => { expect(maskPersonal(`${before} ${number} ${after}`).text).not.toMatch(tenDigitRun); }));
  });
  it('never throws, always gives text, and leaves text without digits or "@" exactly as written', () => {
    fc.assert(fc.property(fc.string({ maxLength: 200 }), t => {
      const out = maskPersonal(t);
      expect(typeof out.text).toBe('string');
      expect(out.hits.failed).toBe(false);
      if (!/[0-9०-९@]/.test(t)) expect(out.text).toBe(t);
    }));
  });
  it('masking twice gives the same result as masking once', () => {
    fc.assert(fc.property(text, t => { const once = maskPersonal(t).text; expect(maskPersonal(once).text).toBe(once); }));
  });
  it('a number put inside ordinary words is still found and the words stay', () => {
    fc.assert(fc.property(fc.stringMatching(/^[A-Za-z ]{0,12}$/), fc.stringMatching(/^[A-Za-z ]{0,12}$/), fc.stringMatching(/^[6-9][0-9]{9}$/), (before, after, number) => {
      expect(maskPersonal(`${before}\n${number}\n${after}`).text).toBe(`${before}\n[phone]\n${after}`);
    }));
  });
});
