import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  ReviewTipsButton,
  ReviewTipsList,
  shouldOfferTips,
} from '../ReviewTips';
import type { ReviewTips } from '../ReviewTips';
import type { AIReview } from '@/api/Api';
import { fetchAPI } from '@/api/apiClient';

vi.mock('@/api/apiClient', () => ({ fetchAPI: vi.fn() }));
const enqueue = vi.fn();
vi.mock('@/animations/AnimationQueue', () => ({
  useAnimationQueue: () => ({ enqueue }),
}));

const judge = {
  id: 'j1',
  name: 'Sir Doodleton',
  bio: '',
  avatarUrl: '',
  decoration: '',
};

const tips = (overrides: Partial<ReviewTips> = {}): ReviewTips => ({
  prompt: 'complete',
  promptMissing: '',
  promptParts: [],
  extras: [],
  extraQuality: null,
  extraBonus: 0,
  tips: {
    judge: ['Fill the square with the goalie.'],
    general: ['Erase a thin gap between the arms.'],
  },
  ...overrides,
});

const renderButton = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReviewTipsButton submissionId="s1" judge={judge} />
    </QueryClientProvider>,
  );

describe('ReviewTipsList', () => {
  it('groups tips by the judge and drawing in general', () => {
    render(<ReviewTipsList tips={tips()} judge={judge} />);
    expect(screen.getByText('for Sir Doodleton')).toBeTruthy();
    expect(screen.getByText('Fill the square with the goalie.')).toBeTruthy();
    expect(screen.getByText('drawing & the prompt')).toBeTruthy();
    expect(screen.getByText('Erase a thin gap between the arms.')).toBeTruthy();
    expect(
      screen.getByText('You showed every part of the prompt.'),
    ).toBeTruthy();
  });

  it('calls out the parts of the prompt you missed', () => {
    render(
      <ReviewTipsList
        tips={tips({ prompt: 'partial', promptMissing: 'the goal' })}
        judge={judge}
      />,
    );
    const note = screen.getByText(
      'You missed part of the prompt',
    ).parentElement;
    expect(note?.textContent).toBe('You missed part of the prompt: the goal');
  });
});

describe('ReviewTipsList with the prompt in parts', () => {
  it('shows what each part of the prompt looked for, and what you drew', () => {
    render(
      <ReviewTipsList
        tips={tips({
          prompt: 'partial',
          promptMissing: 'scoring',
          promptParts: [
            {
              part: 'a goalie',
              lookingFor: 'someone guarding a net',
              found: 'the stick figure in gloves',
              shown: true,
            },
            {
              part: 'scoring',
              lookingFor: 'a ball flying into the net',
              found: '',
              shown: false,
            },
          ],
        })}
        judge={judge}
      />,
    );
    expect(screen.getByText('the prompt was looking for')).toBeTruthy();
    expect(screen.getByText('looking for someone guarding a net')).toBeTruthy();
    expect(
      screen.getByText('you drew the stick figure in gloves'),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('missing').parentElement?.textContent,
    ).toContain('scoring');
    // The parts say it all, so the old one-line note is left out
    expect(screen.queryByText('You missed part of the prompt')).toBeNull();
  });
});

describe('ReviewTipsList quality bonus', () => {
  it('shows the bonus, what earned it and how to earn more', () => {
    render(
      <ReviewTipsList
        tips={tips({
          extras: [{ id: 'shading', where: 'the shadow under the ball' }],
          extraQuality: 6,
          extraBonus: 1,
          tips: { judge: [], general: [], quality: 'Shade the gloves too.' },
        })}
        judge={judge}
      />,
    );
    expect(screen.getByText('quality bonus')).toBeTruthy();
    expect(screen.getByText('+1').parentElement?.textContent).toBe(
      '+1 to your score, for extra craft rated 6/10',
    );
    expect(screen.getByText('shading')).toBeTruthy();
    expect(screen.getByText('Shade the gloves too.')).toBeTruthy();
  });

  it('leaves it out for older reviews and judges that score backwards', () => {
    const { unmount } = render(<ReviewTipsList tips={tips()} judge={judge} />);
    expect(screen.queryByText('quality bonus')).toBeNull();
    unmount();
    render(
      <ReviewTipsList
        tips={tips({ extraQuality: 6, extraBonus: 1 })}
        judge={{ ...judge, scoresBackwards: true }}
      />,
    );
    expect(screen.queryByText('quality bonus')).toBeNull();
  });
});

describe('ReviewTipsButton', () => {
  it('opens the tips in a modal', async () => {
    vi.mocked(fetchAPI).mockResolvedValue(new Response(JSON.stringify(tips())));
    renderButton();
    fireEvent.click(
      await screen.findByRole('button', { name: /How to improve my drawing/ }),
    );
    expect(enqueue).toHaveBeenCalledWith({
      id: 'review-tips-s1',
      kind: 'reviewTips',
      payload: { submissionId: 's1', judge },
    });
  });

  it('flags a missed prompt on the button', async () => {
    vi.mocked(fetchAPI).mockResolvedValue(
      new Response(JSON.stringify(tips({ prompt: 'missed' }))),
    );
    renderButton();
    const button = await screen.findByRole('button', {
      name: /How to improve my drawing/,
    });
    expect(button.textContent).toContain('you missed part of the prompt');
  });

  it('shows nothing for a doodle judged before tips', async () => {
    vi.mocked(fetchAPI).mockResolvedValue(new Response(null, { status: 404 }));
    renderButton();
    await vi.waitFor(() => expect(fetchAPI).toHaveBeenCalled());
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('shouldOfferTips', () => {
  beforeEach(() => localStorage.clear());

  const review = (overrides: Partial<AIReview> = {}): AIReview => ({
    submissionId: 's1',
    judge,
    status: 'done',
    score: 3.5,
    criteria: [],
    comment: 'Hm.',
    createdAt: '',
    ...overrides,
  });

  it('offers them once after a low score', () => {
    expect(shouldOfferTips(review())).toBe(true);
    expect(shouldOfferTips(review())).toBe(false);
  });

  it("doesn't offer them for a decent score", () => {
    expect(shouldOfferTips(review({ score: 4 }))).toBe(false);
  });

  it("doesn't offer them when a low score is good news (the Grinch)", () => {
    expect(
      shouldOfferTips(review({ judge: { ...judge, scoresBackwards: true } })),
    ).toBe(false);
  });
});
