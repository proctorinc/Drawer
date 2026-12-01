import { createContext, useContext, useEffect, useState } from 'react';
import type { FC, ReactNode } from 'react';

/**
 * Whether a puzzle's clock is running, for the frame around the page: the bottom nav
 * steps aside mid-solve so there's nothing to tap away to and the grid gets the room.
 */
const PlayingContext = createContext<{
  playing: boolean;
  setPlaying: (playing: boolean) => void;
}>({ playing: false, setPlaying: () => {} });

export const PlayingProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [playing, setPlaying] = useState(false);
  return (
    <PlayingContext.Provider value={{ playing, setPlaying }}>
      {children}
    </PlayingContext.Provider>
  );
};

export const useIsPlaying = () => useContext(PlayingContext).playing;

/** Tells the frame a solve is under way, until it isn't or the game leaves the page */
export const useReportPlaying = (playing: boolean) => {
  const { setPlaying } = useContext(PlayingContext);
  useEffect(() => {
    setPlaying(playing);
    return () => setPlaying(false);
  }, [playing, setPlaying]);
};
