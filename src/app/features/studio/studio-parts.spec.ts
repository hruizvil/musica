import { songPartBlocks } from '../novo-design/novo-data';
import { parsePartClock, partClock } from './studio-parts.component';

/** Part keys are what ties the admin's times to the blocks on the song page, so they must be stable. */
describe('songPartBlocks', () => {
  it('lists the chorus first, then each verse in order', () => {
    const blocks = songPartBlocks({ lyrics: 'a\nb\n\nc\nd', refrao: 'Zum zum zum\nCapoeira mata um' });
    expect(blocks.map(b => b.key)).toEqual(['coro', 'v1', 'v2']);
    expect(blocks[0].firstLine).toBe('Zum zum zum');
    expect(blocks[2]).toMatchObject({ kind: 'verse', n: 2, firstLine: 'c' });
  });

  it('treats the coro as the verses when a song has only a coro', () => {
    const blocks = songPartBlocks({ lyrics: '  ', refrao: 'x\n\ny' });
    expect(blocks.map(b => b.key)).toEqual(['v1', 'v2']);
  });

  it('has no blocks without lyrics', () => {
    expect(songPartBlocks({ lyrics: '', refrao: null })).toEqual([]);
  });
});

describe('part times', () => {
  it('reads minutes:seconds, tenths and plain seconds', () => {
    expect(parsePartClock('1:05')).toBe(65);
    expect(parsePartClock('1:05.5')).toBe(65.5);
    expect(parsePartClock('42')).toBe(42);
    expect(parsePartClock(' 0:18.44 ')).toBe(18.4);
  });

  it('refuses text that is not a time', () => {
    expect(parsePartClock('')).toBeNull();
    expect(parsePartClock('one minute')).toBeNull();
    expect(parsePartClock('1:2:3')).toBeNull();
  });

  it('formats back to what it reads', () => {
    expect(partClock(65.5)).toBe('1:05.5');
    expect(partClock(8)).toBe('0:08.0');
    expect(parsePartClock(partClock(131.2))).toBe(131.2);
  });
});
