import {
  deriveSubsidiaryCode,
  SUBSIDIARY_CODE_PATTERN,
} from './subsidiary-code';

describe('deriveSubsidiaryCode', () => {
  it.each([
    ['CAAP Douala', [], 'DOU'],
    ['CaapMedia Édéa', [], 'EDE'],
    ['Siège', [], 'SIE'],
    ['CAAP', [], 'FIL'],
    ['CAAP Douala', ['DOU', 'DOU2'], 'DOU3'],
  ])('%s with %j gives %s', (name, used, expected) => {
    const code = deriveSubsidiaryCode(name, used);
    expect(code).toBe(expected);
    expect(code).toMatch(SUBSIDIARY_CODE_PATTERN);
  });
});
