import { describe, expect, it } from 'vitest';
import { hashPinWithSalt, verifyPinHash } from '@/lib/db/database';

describe('hash PIN PBKDF2', () => {
  it('hash baru berawalan pbkdf2 dan terverifikasi', async () => {
    const hash = await hashPinWithSalt('123456', 'salt-uji');
    expect(hash.startsWith('pbkdf2$210000$')).toBe(true);
    expect(await verifyPinHash('123456', 'salt-uji', hash)).toBe(true);
    expect(await verifyPinHash('654321', 'salt-uji', hash)).toBe(false);
  });
  it('hash SHA-256 lama tetap terverifikasi', async () => {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode('salt-uji:123456'),
    );
    const legacy = Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    expect(await verifyPinHash('123456', 'salt-uji', legacy)).toBe(true);
  });
});
