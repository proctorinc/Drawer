import { useEffect } from 'react';
import type { PromptSticker } from './stickers';
import { useAnimationQueue } from '@/animations/AnimationQueue';

// The day's sticker demo plays once on its own, per device
const SEEN_KEY = 'sticker-demo-seen';

const wasStickerDemoSeen = (day: string) => {
  try {
    return localStorage.getItem(SEEN_KEY) === day;
  } catch {
    // Blocked storage: don't pop up every visit
    return true;
  }
};

export const markStickerDemoSeen = (day: string) => {
  try {
    localStorage.setItem(SEEN_KEY, day);
  } catch {
    // Private mode or blocked storage: nothing to remember it in
  }
};

/**
 * Shows how to use the day's sticker when its desk opens, once per day and
 * device, and only while it's still to go on the doodle. Waits its turn
 * behind the judge's intro and anything else on stage.
 */
export function useStickerDemo(
  day: string,
  sticker: PromptSticker | null,
  unused: boolean,
) {
  const { enqueue } = useAnimationQueue();
  useEffect(() => {
    if (!sticker || !unused || wasStickerDemoSeen(day)) return;
    void enqueue({
      id: `sticker-demo:${day}`,
      kind: 'stickerDemo',
      payload: { sticker, day },
    });
    // Once seen (or queued under this id) it won't come again, so re-running is harmless
  }, [day, sticker, unused, enqueue]);
}
