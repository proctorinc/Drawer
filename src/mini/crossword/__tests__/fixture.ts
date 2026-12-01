import type { MiniClue, MiniPuzzle } from '../../types';

/** Numbers a grid the crossword way and builds a clue for every word, texted "<answer> clue" */
export function puzzleFromGrid(
  grid: Array<string>,
  overrides: Partial<MiniPuzzle> = {},
): MiniPuzzle {
  const height = grid.length;
  const width = grid[0].length;
  const white = (row: number, col: number) =>
    row >= 0 &&
    row < height &&
    col >= 0 &&
    col < width &&
    grid[row][col] !== '#';
  const across: Array<MiniClue> = [];
  const down: Array<MiniClue> = [];
  let number = 0;
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!white(row, col)) continue;
      const startsAcross = !white(row, col - 1) && white(row, col + 1);
      const startsDown = !white(row - 1, col) && white(row + 1, col);
      if (!startsAcross && !startsDown) continue;
      number++;
      const word = (dRow: number, dCol: number) => {
        let answer = '';
        for (let r = row, c = col; white(r, c); r += dRow, c += dCol) {
          answer += grid[r][c];
        }
        return answer;
      };
      if (startsAcross) {
        const answer = word(0, 1);
        across.push({
          direction: 'across',
          number,
          text: `${answer.toLowerCase()} clue`,
          row,
          col,
          length: answer.length,
        });
      }
      if (startsDown) {
        const answer = word(1, 0);
        down.push({
          direction: 'down',
          number,
          text: `${answer.toLowerCase()} clue`,
          row,
          col,
          length: answer.length,
        });
      }
    }
  }
  return {
    nytDate: '2026-10-31',
    playDay: '2026-11-30',
    width,
    height,
    grid,
    clues: [...across, ...down],
    author: 'test',
    solve: null,
    ...overrides,
  };
}

/** A 5x5 with black squares in three corners: 1A BAT, 4A TOWN, 5A TIBET, 6A ORBS, 7A KEY */
export const fixture = puzzleFromGrid([
  '##BAT',
  '#TOWN',
  'TIBET',
  'ORBS#',
  'KEY##',
]);
