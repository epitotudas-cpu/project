import { describe, expect, it } from 'vitest';
import { TOOL_BRANDS } from './toolBrandsData';

describe('toolBrandsData', () => {
  it('has at least 60 unique tool brands with valid coordinates and metadata', () => {
    expect(TOOL_BRANDS.length).toBeGreaterThanOrEqual(60);

    const ids = new Set<string>();
    for (const brand of TOOL_BRANDS) {
      expect(brand.id).toBeTruthy();
      expect(ids.has(brand.id)).toBe(false);
      ids.add(brand.id);

      expect(brand.name.trim().length).toBeGreaterThan(0);
      expect(brand.city.trim().length).toBeGreaterThan(0);
      expect(brand.country.trim().length).toBeGreaterThan(0);
      expect(brand.lat).toBeGreaterThanOrEqual(-90);
      expect(brand.lat).toBeLessThanOrEqual(90);
      expect(brand.lng).toBeGreaterThanOrEqual(-180);
      expect(brand.lng).toBeLessThanOrEqual(180);
      expect(brand.categories.length).toBeGreaterThan(0);
      expect(brand.website.startsWith('https://')).toBe(true);
      expect(brand.founded).toBeGreaterThanOrEqual(1600);
    }
  });
});
