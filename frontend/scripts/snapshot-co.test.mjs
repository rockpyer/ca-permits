import { describe, expect, it } from 'vitest';
import { confirmedSpuds } from './snapshot-co.mjs';

describe('confirmedSpuds', () => {
  it('drops spud dates on wells ECMC still lists as permitted or expired', () => {
    const rows = ['DG', 'AP', 'WO', 'EP', 'SO'].map((well_status) => ({ well_status }));
    expect(confirmedSpuds(rows).map((row) => row.well_status)).toEqual(['DG', 'WO', 'SO']);
  });
});
