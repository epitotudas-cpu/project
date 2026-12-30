import { describe, it, expect } from 'vitest';
import { sanitizeModel3dUrl } from './Model3DViewer';

describe('sanitizeModel3dUrl', () => {
  it('accepts valid HTTPS URLs on models.epitotudas.hu', () => {
    expect(
      sanitizeModel3dUrl('https://models.epitotudas.hu/models/admin/u1/test.glb'),
    ).toBe('https://models.epitotudas.hu/models/admin/u1/test.glb');
  });

  it('rejects HTTP, external domains, substring spoofs, credentials, and invalid URLs', () => {
    expect(sanitizeModel3dUrl('http://models.epitotudas.hu/models/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://evil.com/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://models.epitotudas.hu.evil.com/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://evil.com/?ref=models.epitotudas.hu')).toBeNull();
    expect(sanitizeModel3dUrl('https://user:pass@models.epitotudas.hu/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeModel3dUrl('')).toBeNull();
    expect(sanitizeModel3dUrl(undefined)).toBeNull();
  });
});
