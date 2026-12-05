// The page's colors follow the list you're looking at: its occasion picks them (styles.css
// .wish-theme). WishShell holds the current one; a page sets it while it's showing.
import { createContext, useContext, useEffect, useState } from 'react';
import type { FC, ReactNode } from 'react';

/** The page color for each occasion, for the browser's toolbar (theme-color) */
const PAGE_COLORS: Record<string, string> = {
  '': '#ece1d3',
  birthday: '#efd9cf',
  christmas: '#dce4d5',
  wedding: '#ece2cf',
  baby: '#d9e4ec',
  graduation: '#e2dcea',
};

const ThemeContext = createContext<(occasion: string) => void>(() => {});

export const ThemeProvider: FC<{
  children: (occasion: string) => ReactNode;
}> = ({ children }) => {
  const [occasion, setOccasion] = useState('');
  useEffect(() => {
    const color = PAGE_COLORS[occasion] ?? PAGE_COLORS[''];
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', color);
    document.body.style.backgroundColor = color;
    return () => {
      document.body.style.backgroundColor = '';
    };
  }, [occasion]);
  return (
    <ThemeContext.Provider value={setOccasion}>
      {children(occasion)}
    </ThemeContext.Provider>
  );
};

/** Wear an occasion's colors while this page shows; back to sand after */
export const useOccasionTheme = (occasion: string) => {
  const set = useContext(ThemeContext);
  useEffect(() => {
    set(occasion);
    return () => set('');
  }, [occasion, set]);
};
