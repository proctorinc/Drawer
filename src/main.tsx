import { StrictMode } from 'react';
import ReactDOM from 'react-dom/client';
import {
  Navigate,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClerkProvider } from '@clerk/react';

import './styles.css';
import reportWebVitals from './reportWebVitals.ts';
import { installButtonClicks } from './lib/buttonClicks.ts';

import App from './pages/feed/Feed.tsx';
import CreateProfilePage from './pages/auth/CreateProfilePage.tsx';
import { UserProfileProvider } from './pages/profile/context/UserProfileContext.tsx';
import { DailyPromptProvider } from './daily/DailyPromptContext.tsx';
import { AIDialogueProvider } from './ai/AIDialogue.tsx';
import { AnimationQueueProvider } from './animations/AnimationQueue.tsx';
import ProgressWatcher from './animations/ProgressWatcher.tsx';
import AnnouncementWatcher from './announcements/AnnouncementWatcher.tsx';
import JudgeIntroWatcher from './ai/JudgeIntro.tsx';
import { TodayDrawingProvider } from './daily/TodayDrawingProvider.tsx';
import { MAX_AVATAR_SLOTS } from './api/Api.ts';
import LoginPage from './pages/auth/LoginPage.tsx';
import { LoggingProvider } from './lib/posthog.tsx';
import UserProfilePage from './pages/profile/UserProfilePage.tsx';
import PromptSubmissionPage from './pages/feed/PromptSubmissionPage';
import FinishDoodlePage from './pages/feed/FinishDoodlePage.tsx';
import { RedoDeskPage, RedoListPage } from './pages/feed/RedoPages.tsx';
import { BrandProvider } from './components/logo/BrandProvider.tsx';
import EventPage from './pages/event/EventPage.tsx';
import TrophiesPage from './pages/trophies/TrophiesPage.tsx';
import AllAchievementsPage, {
  isAchievementTab,
} from './pages/achievements/AchievementsPage.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import MyProfilePage from './pages/profile/MyProfilePage.tsx';
import { MyProfilePageProvider } from './pages/profile/context/MyProfileContext.tsx';
import AuthRoute from './auth/AuthRoute.tsx';
import { NotificationProvider } from './notifications/NotificationContext.tsx';
import AdminLayout from './pages/admin/AdminLayout.tsx';
import OverviewPage from './pages/admin/pages/OverviewPage.tsx';
import ActivityPage from './pages/admin/pages/ActivityPage.tsx';
import UsersPage from './pages/admin/pages/UsersPage.tsx';
import DrawingsPage from './pages/admin/pages/DrawingsPage.tsx';
import PromptsPage from './pages/admin/pages/PromptsPage.tsx';
import SuggestionsPage from './pages/admin/pages/SuggestionsPage.tsx';
import AchievementsPage from './pages/admin/pages/AchievementsPage.tsx';
import DecorationsPage from './pages/admin/pages/DecorationsPage.tsx';
import LevelsPage from './pages/admin/pages/LevelsPage.tsx';
import ReactionsPage from './pages/admin/pages/ReactionsPage.tsx';
import ProgressionPage from './pages/admin/pages/ProgressionPage.tsx';
import EventsPage from './pages/admin/pages/EventsPage.tsx';
import AnnouncementsPage from './pages/admin/pages/AnnouncementsPage.tsx';
import AIJudgesPage from './pages/admin/pages/AIJudgesPage.tsx';
import AITestingGroundPage from './pages/admin/pages/AITestingGroundPage.tsx';
import AILogPage from './pages/admin/pages/AILogPage.tsx';
import AIMentionsPage from './pages/admin/pages/AIMentionsPage.tsx';
import DrawingDemoPage from './pages/admin/pages/DrawingDemoPage.tsx';
import BrandPage from './pages/admin/pages/BrandPage.tsx';
import DefaultAvatarsPage from './pages/admin/pages/DefaultAvatarsPage.tsx';
import SignaturePage from './pages/admin/pages/SignaturePage.tsx';
import BetaZonePage from './pages/admin/pages/BetaZonePage.tsx';
import MintedPage from './pages/admin/pages/MintedPage.tsx';
import RedosPage from './pages/admin/pages/RedosPage.tsx';
import AppSettingsPage from './pages/admin/pages/AppSettingsPage.tsx';
import DuelsPage from './beta/duel/DuelsPage.tsx';
import DuelPage from './beta/duel/DuelPage.tsx';
import MiniPage from './mini/MiniPage.tsx';
import MiniArchivePage from './mini/MiniArchivePage.tsx';
import MiniPlayPage from './mini/MiniPlayPage.tsx';
import MiniStandingsPage from './mini/MiniStandingsPage.tsx';
import LateEditionShell from './mini/LateEditionShell.tsx';
import WishShell from './wish/WishShell.tsx';
import WishHomePage from './wish/HomePage.tsx';
import NewListPage from './wish/NewListPage.tsx';
import WishListPage from './wish/ListPage.tsx';
import WishSettingsPage from './wish/SettingsPage.tsx';
import WishBackgroundPage from './wish/BackgroundPage.tsx';
import WishNotificationsPage from './wish/NotificationsPage.tsx';
import { seedWishHistory } from './wish/back.ts';
import { sheetParam } from './wish/sheetParam.ts';
import DrawProfilePicPage from './pages/profile/DrawProfilePicPage.tsx';
import ProfileDrawingsPage from './pages/profile/DrawingsPage.tsx';
import StickersPage from './pages/profile/StickersPage.tsx';
import MyDecorationsPage from './pages/profile/DecorationsPage.tsx';
import { Config } from './config/Config.ts';
import ImpersonationBanner from './components/ImpersonationBanner.tsx';
import AppShell from './components/AppShell.tsx';
import { ConfirmProvider } from './components/Confirm.tsx';
import type { SheetSearch } from './wish/sheetParam.ts';
import type { ToOptions } from '@tanstack/react-router';
import type { AchievementTab } from './pages/achievements/AchievementsPage.tsx';
import type { FC, ReactNode } from 'react';

// Each refetch costs database reads, so reuse data for a minute rather than refetching on
// every tab focus and page change. Mutations still invalidate what they change.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000 } },
});

// DEV_AUTH_BYPASS runs without Clerk at all (see AuthProvider)
const SessionProvider: FC<{ children: ReactNode }> = ({ children }) =>
  Config.DEV_AUTH_BYPASS ? (
    <>{children}</>
  ) : (
    <ClerkProvider
      publishableKey={Config.CLERK_PUBLISHABLE_KEY}
      afterSignOutUrl="/auth/login"
    >
      {children}
    </ClerkProvider>
  );

// The doodle app's popups: trophies, announcements, the judge's intro. Late Edition and
// Wishlist are their own things, so they stay out of their pages.
const DoodleWatchers = () => {
  const inOtherApp = useRouterState({
    select: (state) => /^\/(mini|wish)(\/|$)/.test(state.location.pathname),
  });
  if (inOtherApp) return null;
  return (
    <>
      <ProgressWatcher />
      <AnnouncementWatcher />
      <JudgeIntroWatcher />
    </>
  );
};

const rootRoute = createRootRoute({
  component: () => (
    <SessionProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrandProvider>
            <NotificationProvider>
              {/* Inside the router and the query client, since the stage it
                  renders uses Link and queries; AI reviews queue through it */}
              <AnimationQueueProvider>
                <AIDialogueProvider>
                  <DailyPromptProvider>
                    <ConfirmProvider>
                      <ImpersonationBanner />
                      <DoodleWatchers />
                      <Outlet />
                    </ConfirmProvider>
                  </DailyPromptProvider>
                </AIDialogueProvider>
              </AnimationQueueProvider>
            </NotificationProvider>
          </BrandProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SessionProvider>
  ),
});

// Pathless: the persistent masthead and navbar around every non-admin page
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: '_app',
  component: AppShell,
});

// Root route that redirects to /draw
const rootRedirectRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: () => (
    <AuthRoute>
      <Navigate to="/draw" replace />
    </AuthRoute>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw',
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <TodayDrawingProvider>
          <App />
        </TodayDrawingProvider>
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

// Yesterday's doodle, if the rollover interrupted it (see useUnfinishedDoodle)
const finishDoodleRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/finish',
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <FinishDoodlePage />
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

// Missed prompts you can draw with a redo an admin gave you
const redoListRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/redo',
  component: () => (
    <AuthRoute>
      <RedoListPage />
    </AuthRoute>
  ),
});

const redoDeskRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/redo/$day',
  // Where back goes: `event`, that event's tree; `from=feed`, the feed
  validateSearch: (
    search: Record<string, unknown>,
  ): { event?: string; from?: 'feed' } => ({
    event: typeof search.event === 'string' ? search.event : undefined,
    from: search.from === 'feed' ? 'feed' : undefined,
  }),
  component: () => {
    const { day } = redoDeskRoute.useParams();
    const { event, from } = redoDeskRoute.useSearch();
    const backTo: ToOptions = event
      ? { to: '/draw/event/$slug', params: { slug: event } }
      : { to: from === 'feed' ? '/draw' : '/draw/redo' };
    return (
      <AuthRoute>
        <MyProfilePageProvider>
          <RedoDeskPage key={day} day={day} backTo={backTo} />
        </MyProfilePageProvider>
      </AuthRoute>
    );
  },
});

const userProfileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/me',
  // ?try=<decoration> opens the edit sheet wearing it, from the flair page
  validateSearch: (search: Record<string, unknown>): { try?: string } => ({
    try: typeof search.try === 'string' ? search.try : undefined,
  }),
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <MyProfilePage />
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

const drawProfilePicRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/pic',
  // ?slot=0..2 draws into that face slot; without it, the next empty one
  validateSearch: (search: Record<string, unknown>): { slot?: number } => {
    const slot = Number(search.slot);
    return {
      slot:
        Number.isInteger(slot) && slot >= 0 && slot < MAX_AVATAR_SLOTS
          ? slot
          : undefined,
    };
  },
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <DrawProfilePicPage />
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

const friendProfileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/$userId',
  component: () => (
    <AuthRoute>
      <UserProfileProvider>
        <UserProfilePage />
      </UserProfileProvider>
    </AuthRoute>
  ),
});

// Your own are under /me; the static segment there outranks $userId, so
// /draw/profile/me/... needs routes of its own
const myDrawingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/me/drawings',
  component: () => (
    <AuthRoute>
      <ProfileDrawingsPage />
    </AuthRoute>
  ),
});

const myStickersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/me/stickers',
  component: () => (
    <AuthRoute>
      <StickersPage />
    </AuthRoute>
  ),
});

const myDecorationsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/me/decorations',
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <MyDecorationsPage />
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

const drawingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/$userId/drawings',
  component: () => (
    <AuthRoute>
      <ProfileDrawingsPage />
    </AuthRoute>
  ),
});

const stickersRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/profile/$userId/stickers',
  component: () => (
    <AuthRoute>
      <StickersPage />
    </AuthRoute>
  ),
});

const trophiesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/trophies',
  component: () => (
    <AuthRoute>
      <MyProfilePageProvider>
        <TrophiesPage />
      </MyProfilePageProvider>
    </AuthRoute>
  ),
});

const achievementsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/achievements',
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: AchievementTab } => ({
    tab: isAchievementTab(search.tab) ? search.tab : undefined,
  }),
  component: () => (
    <AuthRoute>
      <AllAchievementsPage />
    </AuthRoute>
  ),
});

const eventRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/event/$slug',
  validateSearch: (search: Record<string, unknown>): { user?: string } => ({
    user: typeof search.user === 'string' ? search.user : undefined,
  }),
  component: () => (
    <AuthRoute>
      <EventPage />
    </AuthRoute>
  ),
});

// Old links (push notifications, bookmarks) still point here
const legacyActivityRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/activity',
  component: () => <Navigate to="/draw/trophies" replace />,
});

const promptSubmissionRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/submission/$submissionId',
  // `book`: opened from that artist's calendar, so swipes go day to day
  validateSearch: (search: Record<string, unknown>): { book?: string } => ({
    book: typeof search.book === 'string' ? search.book : undefined,
  }),
  component: () => (
    <AuthRoute>
      <PromptSubmissionPage />
    </AuthRoute>
  ),
});

// The beta lab: admins and testers they've let in (each page checks)
const betaDuelsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/beta',
  component: () => (
    <AuthRoute>
      <DuelsPage />
    </AuthRoute>
  ),
});

const betaDuelRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/draw/beta/duel/$duelId',
  component: () => (
    <AuthRoute>
      <DuelPage />
    </AuthRoute>
  ),
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/draw/admin',
  component: () => (
    <AuthRoute>
      <AdminLayout />
    </AuthRoute>
  ),
});

const adminPage = <TPath extends string>(path: TPath, component: FC) =>
  createRoute({ getParentRoute: () => adminRoute, path, component });

const adminPages = [
  adminPage('/', OverviewPage),
  adminPage('activity', ActivityPage),
  adminPage('users', UsersPage),
  adminPage('drawings', DrawingsPage),
  createRoute({
    getParentRoute: () => adminRoute,
    path: 'prompts',
    // ?event=<slug> shows just that event's days
    validateSearch: (search: Record<string, unknown>): { event?: string } => ({
      event: typeof search.event === 'string' ? search.event : undefined,
    }),
    component: PromptsPage,
  }),
  adminPage('suggestions', SuggestionsPage),
  createRoute({
    getParentRoute: () => adminRoute,
    path: 'redos',
    // ?user=<id> picks who the next redo is for, from the users page
    validateSearch: (search: Record<string, unknown>): { user?: string } => ({
      user: typeof search.user === 'string' ? search.user : undefined,
    }),
    component: RedosPage,
  }),
  adminPage('achievements', AchievementsPage),
  adminPage('decorations', DecorationsPage),
  adminPage('reactions', ReactionsPage),
  adminPage('progression', ProgressionPage),
  adminPage('levels', LevelsPage),
  adminPage('events', EventsPage),
  adminPage('announcements', AnnouncementsPage),
  adminPage('ai', AIJudgesPage),
  adminPage('ai/test', AITestingGroundPage),
  adminPage('ai/log', AILogPage),
  adminPage('ai/mentions', AIMentionsPage),
  adminPage('minted', MintedPage),
  createRoute({
    getParentRoute: () => adminRoute,
    path: 'drawing',
    // ?day=YYYY-MM-DD previews that day's prompt
    validateSearch: (search: Record<string, unknown>): { day?: string } => ({
      day: typeof search.day === 'string' ? search.day : undefined,
    }),
    component: DrawingDemoPage,
  }),
  adminPage('brand', BrandPage),
  adminPage('avatars', DefaultAvatarsPage),
  adminPage('signature', SignaturePage),
  adminPage('settings', AppSettingsPage),
  adminPage('beta', BetaZonePage),
];

// Late Edition, the mini crossword: its own thing, at its own URLs with its own frame.
// Nothing in the doodle app links here.
const lateEditionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/mini',
  component: LateEditionShell,
});

const lateEditionPages = [
  createRoute({
    getParentRoute: () => lateEditionRoute,
    path: '/',
    component: MiniPage,
  }),
  createRoute({
    getParentRoute: () => lateEditionRoute,
    path: 'archive',
    component: MiniArchivePage,
  }),
  createRoute({
    getParentRoute: () => lateEditionRoute,
    path: '$day',
    component: MiniPlayPage,
  }),
  // Where a finished mini opens: its standings, with a view button to the grid
  createRoute({
    getParentRoute: () => lateEditionRoute,
    path: '$day/standings',
    component: MiniStandingsPage,
  }),
];

// Wishlist: lists for an occasion that friends claim gifts from. Its own thing, at its
// own URLs (wishlist.mattyp.app) with its own frame.
const wishRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/wish',
  component: WishShell,
});

const wishPages = [
  createRoute({
    getParentRoute: () => wishRoute,
    path: '/',
    component: WishHomePage,
  }),
  createRoute({
    getParentRoute: () => wishRoute,
    path: 'new',
    component: NewListPage,
  }),
  // Everything you hear from Wishlist, list by list, and a switch to pause it all
  createRoute({
    getParentRoute: () => wishRoute,
    path: 'notifications',
    component: WishNotificationsPage,
  }),
  createRoute({
    getParentRoute: () => wishRoute,
    path: '$id',
    // made: just came from the walkthrough, so the share card says so. sheet: the sheet
    // that's open (add, gift, item-<id>, questions), so back closes it
    validateSearch: (
      search: Record<string, unknown>,
    ): { made?: boolean } & SheetSearch => ({
      made: search.made === true || search.made === 'true' ? true : undefined,
      ...sheetParam(search),
    }),
    component: WishListPage,
  }),
  createRoute({
    getParentRoute: () => wishRoute,
    path: '$id/settings',
    // sheet: the setting open in a drawer on a phone (setting-<name>), so back closes it
    validateSearch: sheetParam,
    component: WishSettingsPage,
  }),
  // Picking a list's drawn background. sheet: the group open in a drawer (group-<id>),
  // so back closes it
  createRoute({
    getParentRoute: () => wishRoute,
    path: '$id/settings/background',
    validateSearch: sheetParam,
    component: WishBackgroundPage,
  }),
];

const createProfileRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/auth/sign-up',
  component: () => <CreateProfilePage />,
});

const loginRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/auth/login',
  component: () => <LoginPage />,
});

const routeTree = rootRoute.addChildren([
  appRoute.addChildren([
    rootRedirectRoute,
    indexRoute,
    finishDoodleRoute,
    redoListRoute,
    redoDeskRoute,
    userProfileRoute,
    drawProfilePicRoute,
    friendProfileRoute,
    myDrawingsRoute,
    myStickersRoute,
    myDecorationsRoute,
    drawingsRoute,
    stickersRoute,
    trophiesRoute,
    achievementsRoute,
    eventRoute,
    legacyActivityRoute,
    createProfileRoute,
    loginRoute,
    promptSubmissionRoute,
    betaDuelsRoute,
    betaDuelRoute,
  ]),
  adminRoute.addChildren(adminPages),
  lateEditionRoute.addChildren(lateEditionPages),
  wishRoute.addChildren(wishPages),
]);

// Before the router reads history: landing straight on a Wishlist page puts its parents
// behind it, so the browser's back goes up a page instead of leaving
seedWishHistory();

const router = createRouter({
  routeTree,
  context: {},
  defaultPreload: 'intent',
  scrollRestoration: true,
  defaultStructuralSharing: true,
  defaultPreloadStaleTime: 0,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById('app');
if (rootElement && !rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <StrictMode>
      <LoggingProvider>
        <RouterProvider router={router} />
      </LoggingProvider>
    </StrictMode>,
  );
}

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
installButtonClicks();
