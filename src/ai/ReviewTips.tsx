import { useQuery } from '@tanstack/react-query';
import { extraQualityName } from './extraQuality';
import { formatScore } from './score';
import type { AIExtra } from './extraQuality';
import type { FC, ReactNode } from 'react';
import type { AIJudge, AIPromptPart, AIReview } from '@/api/Api';
import { useAnimationQueue } from '@/animations/AnimationQueue';
import { fetchAPI } from '@/api/apiClient';
import { CheckIcon, InfoIcon } from '@/components/icons';
import { cn } from '@/utils';

/** How you could draw your doodle better, as its judge sees it */
export interface ReviewTips {
  /** How well it showed the prompt */
  prompt: 'nailed' | 'complete' | 'partial' | 'missed';
  /** The parts of the prompt the judge found missing; "" for none */
  promptMissing: string;
  /**
   * Each part of the prompt, what it takes to show it, and whether you did;
   * empty for doodles judged before these were kept
   */
  promptParts: Array<AIPromptPart>;
  /** The craft beyond the basics it pulled off, worth a bonus */
  extras: Array<AIExtra>;
  /** The judge's 0..10 rating of that craft; null for doodles judged before it was rated */
  extraQuality: number | null;
  /** What the rating added to the score */
  extraBonus: number;
  tips: {
    /** For what that judge scores */
    judge: Array<string>;
    /** For drawing well and showing the prompt */
    general: Array<string>;
    /** For a bigger quality bonus next time */
    quality?: string;
  };
}

/** Your doodle's tips; null when it has none (judged before tips were kept) */
export function useReviewTips(submissionId: string) {
  return useQuery({
    queryKey: ['ai', 'review', submissionId, 'tips'],
    queryFn: async (): Promise<ReviewTips | null> => {
      const response = await fetchAPI(
        'GET',
        `/ai/reviews/${encodeURIComponent(submissionId)}/tips`,
      );
      if (response.status === 404) return null;
      if (!response.ok) throw new Error('Failed to load the tips');
      return response.json();
    },
    staleTime: Infinity,
    retry: false,
  });
}

const missedPrompt = (tips: ReviewTips) =>
  tips.prompt === 'partial' || tips.prompt === 'missed';

/** Scores under this open the tips on their own, the first time you hear the review */
export const LOW_SCORE = 4;

const offeredKey = (submissionId: string) =>
  `review-tips-offered:${submissionId}`;

/**
 * Whether the tips should open on their own after you hear this review: a
 * low score (from a judge that scores the usual way round), the first time.
 * Remembers that it asked, so replaying the review doesn't bring them back.
 */
export function shouldOfferTips(review: AIReview): boolean {
  if (review.judge.scoresBackwards) return false;
  if (review.score === null || review.score >= LOW_SCORE) return false;
  try {
    if (localStorage.getItem(offeredKey(review.submissionId))) return false;
    localStorage.setItem(offeredKey(review.submissionId), '1');
  } catch {
    // No storage: offer it anyway, at worst it comes up once per replay
  }
  return true;
}

/**
 * "How to improve my drawing", under the judge's comment on your own doodle
 * (or anyone's, for an admin). Tapping it opens the judge's tips. Shows
 * nothing when there are none.
 */
export const ReviewTipsButton: FC<{
  submissionId: string;
  judge: AIJudge;
  /** Your own doodle, not someone else's an admin is looking over */
  mine?: boolean;
}> = ({ submissionId, judge, mine = true }) => {
  const { data: tips } = useReviewTips(submissionId);
  const { enqueue } = useAnimationQueue();
  if (!tips) return null;
  const missed = missedPrompt(tips);

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() =>
        void enqueue({
          id: `review-tips-${submissionId}`,
          kind: 'reviewTips',
          payload: { submissionId, judge },
        })
      }
      className="self-start flex items-center gap-1.5 text-sm text-left text-pencil cursor-pointer transition-colors hover:text-ink"
    >
      <InfoIcon size={16} className={cn('flex-none', missed && 'text-coral')} />
      <span>
        <span className="font-semibold text-ink">
          How to improve {mine ? 'my' : 'this'} drawing
        </span>
        {missed && ` · ${mine ? 'you' : 'they'} missed part of the prompt`}
      </span>
    </button>
  );
};

/** What the judge made of how well you showed the prompt */
const PromptNote: FC<{ tips: ReviewTips }> = ({ tips }) => {
  if (missedPrompt(tips)) {
    return (
      <p className="px-3 py-2 border-2 border-ink rounded-sketch-alt bg-coral/20 leading-snug">
        <b>You missed part of the prompt</b>
        {tips.promptMissing && <>: {tips.promptMissing}</>}
      </p>
    );
  }
  return (
    <p className="text-secondary leading-snug">
      {tips.prompt === 'nailed'
        ? 'You nailed the prompt.'
        : 'You showed every part of the prompt.'}
    </p>
  );
};

/** Each part of the prompt: what the judge looked for, and what you drew for it */
const PromptParts: FC<{ parts: Array<AIPromptPart> }> = ({ parts }) => (
  <ul className="flex flex-col gap-2">
    {parts.map((part) => (
      <li key={part.part} className="flex gap-2.5 leading-snug">
        <span
          className={cn(
            'grid place-items-center size-6 flex-none mt-px rounded-full border-2',
            part.shown ? 'bg-sky border-ink' : 'border-dashed border-coral',
          )}
          aria-label={part.shown ? 'shown' : 'missing'}
        >
          {part.shown && <CheckIcon size={14} />}
        </span>
        <span className="flex flex-col">
          <b>{part.part}</b>
          <span className="text-secondary text-sm">
            looking for {part.lookingFor}
          </span>
          {part.shown && part.found && (
            <span className="text-sm">you drew {part.found}</span>
          )}
        </span>
      </li>
    ))}
  </ul>
);

/** The quality bonus: its rating, what earned it, and how to earn more */
const QualityBonus: FC<{ tips: ReviewTips; quality: number }> = ({
  tips,
  quality,
}) => (
  <TipSection
    title="quality bonus"
    tips={tips.tips.quality ? [tips.tips.quality] : []}
  >
    <p className="leading-snug">
      <b className="font-accent text-xl">+{formatScore(tips.extraBonus)}</b> to
      your score, for extra craft rated {formatScore(quality)}/10
    </p>
    {tips.extras.length > 0 && (
      <ul className="flex flex-col gap-1 leading-snug">
        {tips.extras.map((extra) => (
          <li key={extra.id} className="flex gap-2">
            <CheckIcon size={16} className="flex-none mt-0.5" />
            <span>
              <b>{extraQualityName(extra.id)}</b>
              <span className="text-secondary text-sm"> · {extra.where}</span>
            </span>
          </li>
        ))}
      </ul>
    )}
  </TipSection>
);

const TipSection: FC<{
  title: string;
  tips: Array<string>;
  children?: ReactNode;
}> = ({ title, tips, children }) => (
  <section className="flex flex-col gap-2">
    <h3 className="font-accent font-bold text-2xl leading-none">{title}</h3>
    {children}
    {tips.length > 0 && (
      <ul className="flex flex-col gap-1.5 pl-5 list-disc leading-snug">
        {tips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
    )}
  </section>
);

/**
 * What the prompt was looking for, part by part, then the tips in two groups:
 * for this judge, and for drawing in general
 */
export const ReviewTipsList: FC<{ tips: ReviewTips; judge: AIJudge }> = ({
  tips,
  judge,
}) => {
  const parts = tips.promptParts;
  return (
    <>
      {parts.length > 0 && (
        <TipSection title="the prompt was looking for" tips={[]}>
          <PromptParts parts={parts} />
        </TipSection>
      )}
      {tips.tips.judge.length > 0 && (
        <TipSection title={`for ${judge.name}`} tips={tips.tips.judge} />
      )}
      <TipSection title="drawing & the prompt" tips={tips.tips.general}>
        {parts.length === 0 && <PromptNote tips={tips} />}
      </TipSection>
      {/* A judge that scores backwards gives no bonus for craft */}
      {tips.extraQuality !== null && !judge.scoresBackwards && (
        <QualityBonus tips={tips} quality={tips.extraQuality} />
      )}
    </>
  );
};
