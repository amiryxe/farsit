import { describe, expect, it } from 'vitest';
import { shortWaznMatch } from '../src/wazn';

describe('short-root shape proposals', () => {
  it('offers all three short vowels, not a fixed vowel for one spelling', () => {
    expect(shortWaznMatch('بتر', ['bo', 'te', 'r'])).toMatchObject({
      root: 'بتر', labels: ['ba|be|bo', 't', 'r'], start: 0,
    });
  });
  it('can locate a stem after a ZWNJ prefix', () => {
    expect(shortWaznMatch('بتر', ['x', 'bo', 'te', 'r'], 1)).toMatchObject({
      labels: ['ba|be|bo', 't', 'r'], start: 1,
    });
  });
  it('does not remove strong vowels or an e in a falling-sonority cluster', () => {
    expect(shortWaznMatch('بتر', ['bo', 'ta', 'r'])).toBeUndefined();
    expect(shortWaznMatch('بتر', ['bo', 'to', 'r'])).toBeUndefined();
    expect(shortWaznMatch('برت', ['bo', 're', 't'])).toBeUndefined();
  });
  it('offers geminate nisba for arbitrary root consonants', () => {
    expect(shortWaznMatch('بتی', ['ba', 't', 'i'])).toMatchObject({
      root: 'بت', labels: ['ba|be|bo', 'tt', 'i'],
    });
  });
  it('does not touch existing clusters, gemination, long vowels or longer stems', () => {
    expect(shortWaznMatch('بتر', ['bo', 't', 'r'])).toBeUndefined();
    expect(shortWaznMatch('بتی', ['ba', 'tt', 'i'])).toBeUndefined();
    expect(shortWaznMatch('بتی', ['bA', 't', 'i'])).toBeUndefined();
    expect(shortWaznMatch('بتری', ['ba', 't', 'r', 'i'])).toBeUndefined();
  });
});
