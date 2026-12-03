import { describe, expect, it } from 'vitest';
import { decodePetImageRecord } from '@/store/petImages';
describe('shared avatar record compatibility', () => {
  it('preserves a legacy Blob without conversion or mutation', () => {
    const old = new Blob(['legacy'], { type: 'image/png' });
    expect(decodePetImageRecord(old)).toBe(old);
  });
  it('reconstructs portable bytes with the original MIME type', () => {
    const data = new Uint8Array([1, 2, 3]).buffer;
    const record = { version: 1, data, fileType: 'image/webp' };
    const result = decodePetImageRecord(record);
    expect(result?.size).toBe(3); expect(result?.type).toBe('image/webp');
    expect(record.data).toBe(data);
  });
  it('missing, malformed or unsupported representations fail to the existing fallback', () => {
    for (const bad of [undefined, null, 'data:x', {}, { version: 2, data: new ArrayBuffer(2), fileType: 'image/png' }, { version: 1, data: 'bad', fileType: 'image/png' }, { version: 1, data: new ArrayBuffer(0), fileType: 'image/png' }, { version: 1, data: new ArrayBuffer(2), fileType: 'text/html' }]) expect(decodePetImageRecord(bad)).toBeNull();
  });
});
