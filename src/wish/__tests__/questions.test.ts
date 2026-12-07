import { describe, expect, it } from 'vitest';
import { detailTags, questionsFor } from '../questions';

describe('questionsFor', () => {
  it("asks a kind's own questions, then whether it has to be this one", () => {
    expect(questionsFor('shoes', true).map((q) => q.key)).toEqual([
      'shoe_size',
      'width',
      'color',
      'exact',
    ]);
  });
  it('falls back to the plain questions for a kind it does not know', () => {
    // @ts-expect-error: a kind from a newer server
    expect(questionsFor('spaceships', true).map((q) => q.key)).toEqual([
      'color',
      'exact',
    ]);
  });
  it('only asks whether it has to be this one when it has a link', () => {
    expect(questionsFor('shoes', false).map((q) => q.key)).toEqual([
      'shoe_size',
      'width',
      'color',
    ]);
  });
});

describe('detailTags', () => {
  it("shows only what's answered, in the questions' order", () => {
    expect(
      detailTags(
        { exact: 'exactly this', color: '', fit: 'relaxed', size: 'M' },
        'clothing',
      ),
    ).toEqual(['size M', 'relaxed fit', 'exactly this']);
  });
  it('keeps answers from when it was another kind, after its own', () => {
    expect(
      detailTags({ platform: 'PS5', format: 'hardcover' }, 'books'),
    ).toEqual(['hardcover', 'for PS5']);
  });
  it("words an answer by its own kind's question", () => {
    expect(detailTags({ format: 'digital' }, 'gaming')).toEqual([
      'digital copy',
    ]);
  });
  it('shows nothing for nothing', () => {
    expect(detailTags({}, 'tech')).toEqual([]);
  });
});
