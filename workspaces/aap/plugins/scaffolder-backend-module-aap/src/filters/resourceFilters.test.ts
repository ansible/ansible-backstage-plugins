import { multiResourceFilter, resourceFilter } from './resourceFilters';

describe('ansible-aap:resourceFilters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  const testData = { id: 1, name: 'testName' };
  const multiTestData = [
    { id: 1, name: 'testName one' },
    { id: 2, name: 'testName two' },
    { id: 3, name: 'testName three' },
  ];
  it('should return resource id', () => {
    const result = resourceFilter(...[testData]);
    expect(result).toEqual(1);
  });

  it('should return resource name', () => {
    const result = resourceFilter(...[testData, 'name']);
    expect(result).toEqual('testName');
  });

  it('should return none', () => {
    const result = resourceFilter(...[]);
    expect(result).toEqual(null);
  });

  it('should return none when the requested resource field is missing', () => {
    expect(resourceFilter({})).toBeNull();
  });

  it('defaults to the resource id when the key is null', () => {
    expect(resourceFilter(testData, null)).toBe(1);
  });

  it('accepts numeric and boolean resource keys', () => {
    expect(resourceFilter({ '0': 'zero' }, 0)).toBe('zero');
    expect(resourceFilter({ false: 'disabled' }, false)).toBe('disabled');
  });

  it('rejects object and array resource keys', () => {
    expect(resourceFilter({ '[object Object]': 'value' }, {})).toBeNull();
    expect(resourceFilter(testData, ['name'])).toBeNull();
  });

  it('preserves zero-valued resource fields', () => {
    expect(resourceFilter({ count: 0 }, 'count')).toBe(0);
  });

  it('should return multiple resource id', () => {
    const result = multiResourceFilter(...[multiTestData]);
    expect(result).toEqual([1, 2, 3]);
  });

  it('should return multiple resource name', () => {
    const result = multiResourceFilter(...[multiTestData, 'name']);
    expect(result).toEqual(['testName one', 'testName two', 'testName three']);
  });

  it('should return none when the resource list is not an array', () => {
    expect(multiResourceFilter({ id: 1 })).toBeNull();
  });

  it('should return none when no resource list is provided', () => {
    expect(multiResourceFilter()).toBeNull();
  });
});
