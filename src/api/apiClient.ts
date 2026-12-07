import type {
  AchievementsAndRewardsResponse,
  ActivityFeedResponse,
  Comment,
  CustomAvatar,
  DailyActionStat,
  DailyPrompt,
  DecorationId,
  FeedPage,
  GetMeResponse,
  InvitationResponse,
  PromptSuggestion,
  ReactionResponse,
  Redos,
  User,
  UserPromptSubmission,
} from './Api';
import type { Pencil } from '@/drawing/pencils';
import { Config } from '@/config/Config';

let getAuthToken: () => Promise<string | null> = () => Promise.resolve(null);

// Called by AuthProvider so requests carry the Clerk session token
export function setAuthTokenGetter(getter: () => Promise<string | null>) {
  getAuthToken = getter;
}

// Thrown by getMe when the user is signed in to Clerk but has no profile yet
export class ProfileRequiredError extends Error {}

// Pure API client functions (no React Query dependencies)
export async function fetchAPI(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  endpoint: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(options.headers);
  const token = await getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return await fetch(`${Config.API_BASE_URL}${endpoint}`, {
    credentials: 'include',
    method,
    ...options,
    headers,
  });
}

// API functions that can be tested independently
export const apiClient = {
  // Daily prompt
  getDailyPrompt: async (): Promise<DailyPrompt> => {
    const response = await fetchAPI('GET', '/submission/daily');
    if (!response.ok) {
      throw new Error(`Error fetching daily prompt: ${response.statusText}`);
    }
    return response.json();
  },

  /** Notes the first stroke on today's prompt, so it can be finished late */
  startDailyDrawing: async (): Promise<void> => {
    const response = await fetchAPI('POST', '/submission/daily/start');
    if (!response.ok) {
      throw new Error(`Error noting drawing start: ${response.statusText}`);
    }
  },

  /** Yesterday's prompt, if you started it and can still finish it */
  getUnfinishedPrompt: async (): Promise<DailyPrompt | null> => {
    const response = await fetchAPI('GET', '/submission/daily/unfinished');
    if (!response.ok) {
      throw new Error(
        `Error fetching unfinished prompt: ${response.statusText}`,
      );
    }
    const body: { prompt: DailyPrompt | null } = await response.json();
    return body.prompt;
  },

  /** Your unused redos and the missed prompts they cover */
  getRedos: async (): Promise<Redos> => {
    const response = await fetchAPI('GET', '/submission/redos');
    if (!response.ok) {
      throw new Error(`Error fetching redos: ${response.statusText}`);
    }
    return response.json();
  },

  /** Wipes your drawing of a reset's day; resolves to that day, and whether it's today's */
  resetRedoDay: async (
    grantId: string,
  ): Promise<{ day: string; today: boolean }> => {
    const response = await fetchAPI(
      'POST',
      `/submission/redos/${grantId}/reset`,
    );
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.message ?? "Couldn't wipe your drawing");
    }
    return response.json();
  },

  // User endpoints
  getMe: async (): Promise<User> => {
    const response = await fetchAPI('GET', '/user/me');
    if (response.status === 404) {
      throw new ProfileRequiredError('Profile not found');
    }
    if (!response.ok) {
      throw new Error(`Error fetching user: ${response.statusText}`);
    }
    const data = await response.json();
    // Convert date string to Date object
    return {
      ...data,
      createdAt: new Date(data.createdAt),
    };
  },

  getMyProfile: async (): Promise<GetMeResponse> => {
    const response = await fetchAPI('GET', '/user/profile');
    if (!response.ok) {
      throw new Error(`Error fetching user profile: ${response.statusText}`);
    }
    const data = await response.json();
    // Convert date strings to Date objects
    return {
      ...data,
      user: {
        ...data.user,
        createdAt: new Date(data.user.createdAt),
      },
    };
  },

  getFeed: async (before: string): Promise<FeedPage> => {
    const query = before ? `?before=${encodeURIComponent(before)}` : '';
    const response = await fetchAPI('GET', `/feed${query}`);
    if (!response.ok) {
      throw new Error(`Error fetching feed: ${response.statusText}`);
    }
    return response.json();
  },

  getFeedDay: async (day: string): Promise<Array<UserPromptSubmission>> => {
    const response = await fetchAPI('GET', `/feed/${encodeURIComponent(day)}`);
    if (!response.ok) {
      throw new Error(
        `Error fetching ${day}'s doodles: ${response.statusText}`,
      );
    }
    const data: { submissions: Array<UserPromptSubmission> } =
      await response.json();
    return data.submissions;
  },

  getUserProfile: async (userId: string): Promise<GetMeResponse> => {
    const response = await fetchAPI('GET', `/user/${userId}/profile`);
    if (!response.ok) {
      throw new Error(`Error fetching user: ${response.statusText}`);
    }
    const data = await response.json();
    // Convert date strings to Date objects
    return {
      ...data,
      user: {
        ...data.user,
        createdAt: new Date(data.user.createdAt),
      },
    };
  },

  getUserByUsername: async (username: string): Promise<User> => {
    const response = await fetchAPI(
      'GET',
      `/user/username/${encodeURIComponent(username)}`,
    );
    if (!response.ok) {
      throw new Error(`User not found`);
    }
    return response.json();
  },

  getPromptSubmission: async (
    submissionId: string,
  ): Promise<UserPromptSubmission> => {
    const response = await fetchAPI('GET', `/submission/${submissionId}`);
    if (!response.ok) {
      throw new Error(`Error fetching submission: ${response.statusText}`);
    }
    const data = await response.json();
    // Convert date strings to Date objects
    return {
      ...data,
      user: {
        ...data.user,
        createdAt: new Date(data.user.createdAt),
      },
      comments: data.comments.map((comment: any) => ({
        ...comment,
        createdAt: new Date(comment.createdAt),
        user: {
          ...comment.user,
          createdAt: new Date(comment.user.createdAt),
        },
      })),
      reactions: data.reactions.map((reaction: any) => ({
        ...reaction,
        createdAt: new Date(reaction.createdAt),
        user: {
          ...reaction.user,
          createdAt: new Date(reaction.user.createdAt),
        },
      })),
    };
  },

  // Auth endpoints
  createUser: async (username: string): Promise<User> => {
    const response = await fetchAPI('POST', '/auth/register', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to create profile');
    }
    return response.json();
  },

  logoutUser: async (): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', '/auth/logout');
    if (!response.ok) {
      throw new Error(`Error logging out: ${response.statusText}`);
    }
    return response.json();
  },

  stopImpersonating: async (): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', '/auth/stop-impersonating');
    if (!response.ok) {
      throw new Error(`Error stopping impersonation: ${response.statusText}`);
    }
    return response.json();
  },

  // User management
  inviteFriend: async (userId: string): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', `/user/${userId}/invite`);
    if (!response.ok) {
      throw new Error(`Error inviting friend: ${response.statusText}`);
    }
    return response.json();
  },
  getInvitations: async (): Promise<InvitationResponse> => {
    const response = await fetchAPI('GET', '/user/invitations');
    if (!response.ok) {
      throw new Error(`Error fetching invitations: ${response.statusText}`);
    }
    return response.json();
  },
  acceptInvitation: async (userId: string): Promise<{ message: string }> => {
    const response = await fetchAPI(
      'POST',
      `/user/${userId}/accept-invitation`,
    );
    if (!response.ok) {
      throw new Error(`Error accepting invitation: ${response.statusText}`);
    }
    return response.json();
  },
  denyInvitation: async (userId: string): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', `/user/${userId}/deny-invitation`);
    if (!response.ok) {
      throw new Error(`Error denying invitation: ${response.statusText}`);
    }
    return response.json();
  },

  updateUsername: async (username: string): Promise<{ message: string }> => {
    const response = await fetchAPI('PUT', '/user/username', {
      body: JSON.stringify({ username }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "couldn't save your name, try again");
    }
    return response.json();
  },

  // Submissions
  /**
   * Pins a drawing for day's prompt: today's, or yesterday's if the rollover
   * interrupted it (the server checks it was started in time)
   */
  submitDailyPrompt: async ({
    png,
    day,
  }: {
    png: Blob;
    day?: string;
  }): Promise<UserPromptSubmission> => {
    // Create form data
    const formData = new FormData();
    formData.append('image', png, 'drawing.png');
    if (day) formData.append('day', day.slice(0, 10));

    const response = await fetchAPI('POST', '/submission/daily', {
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Error submitting daily prompt: ${response.text}`);
    }
    return response.json();
  },

  submitPromptSuggestion: async (
    prompt: string,
  ): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', '/prompt/suggest', {
      body: JSON.stringify({ prompt }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to toggle reaction');
    }
    return response.json();
  },

  uploadCustomAvatar: async ({
    image,
    slot,
  }: {
    image: Blob;
    /** Which face slot to draw into; whatever was there is replaced */
    slot: number;
  }): Promise<{ message: string }> => {
    const formData = new FormData();
    formData.append('image', image, 'profile-pic.png');
    formData.append('slot', String(slot));

    const response = await fetchAPI('POST', '/user/profile-pic', {
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Error uploading new profile picture: ${response.text}`);
    }
    return response.json();
  },

  getMyAvatars: async (): Promise<{ avatars: Array<CustomAvatar> }> => {
    const response = await fetchAPI('GET', '/user/avatars');
    if (!response.ok) {
      throw new Error('Failed to get your faces');
    }
    return response.json();
  },

  wearAvatar: async (slot: number): Promise<{ message: string }> => {
    const response = await fetchAPI('PUT', `/user/avatars/${slot}/wear`);
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to switch faces');
    }
    return response.json();
  },

  toggleAvatarType: async (): Promise<{ message: string }> => {
    const response = await fetchAPI('PUT', '/user/profile-pic/toggle');

    if (!response.ok) {
      throw new Error(`Error toggling avatar type: ${response.text}`);
    }
    return response.json();
  },

  updateDecoration: async (
    decoration: DecorationId | '',
  ): Promise<{ decoration: DecorationId | '' }> => {
    const response = await fetchAPI('PUT', '/user/decoration', {
      body: JSON.stringify({ decoration }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "couldn't put that on, try again");
    }
    return response.json();
  },

  /** Picks your profile color, or goes back to your name's with null */
  updateColor: async (
    colorHue: number | null,
  ): Promise<{ colorHue: number | null }> => {
    const response = await fetchAPI('PUT', '/user/color', {
      body: JSON.stringify({ colorHue }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "couldn't change your color, try again");
    }
    return response.json();
  },

  addComment: async (submissionId: string, text: string): Promise<Comment> => {
    const response = await fetchAPI(
      'POST',
      `/submission/${submissionId}/comment`,
      {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      },
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to add comment');
    }
    return response.json();
  },

  deleteComment: async (submissionId: string, commentId: string) => {
    const response = await fetchAPI(
      'DELETE',
      `/submission/${submissionId}/comment/${commentId}`,
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "couldn't delete that comment, try again");
    }
  },

  // Reactions
  toggleSubmissionReaction: async (
    submissionId: string,
    reactionId: string,
  ): Promise<ReactionResponse> => {
    const response = await fetchAPI(
      'POST',
      `/submission/${submissionId}/reaction`,
      {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reactionId }),
      },
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to toggle reaction');
    }
    return response.json();
  },

  toggleCommentReaction: async (
    submissionId: string,
    commentId: string,
    reactionId: string,
  ): Promise<ReactionResponse> => {
    const response = await fetchAPI(
      'POST',
      `/submission/${submissionId}/comment/${commentId}/reaction`,
      {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reactionId }),
      },
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to toggle reaction');
    }
    return response.json();
  },

  // Activity
  getActivityFeed: async (): Promise<ActivityFeedResponse> => {
    const response = await fetchAPI('GET', '/activity');
    if (!response.ok) {
      throw new Error('Failed to fetch activity feed');
    }

    return response.json();
  },

  /** Marks all activity up to `seenAt` (an ISO date) as read */
  markActivityRead: async (seenAt: string): Promise<{ message: string }> => {
    const response = await fetchAPI('POST', '/activity/view', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seenAt }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to mark activity as read');
    }
    return response.json();
  },

  /** You've heard the judge's review of your doodle: it reads as read everywhere */
  markAIReviewHeard: async (submissionId: string): Promise<void> => {
    const response = await fetchAPI(
      'POST',
      `/ai/reviews/${encodeURIComponent(submissionId)}/heard`,
    );
    if (!response.ok) {
      throw new Error('Failed to mark the review heard');
    }
  },

  // Favorite Submission
  toggleFavoriteSubmission: async (
    submissionId: string,
  ): Promise<{ favorited: boolean }> => {
    const response = await fetchAPI(
      'POST',
      `/submission/${submissionId}/favorite`,
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to toggle favorite');
    }
    return response.json();
  },

  swapFavoriteOrder: async (
    id1: string,
    id2: string,
  ): Promise<{ success: boolean }> => {
    const response = await fetchAPI('POST', '/favorite/swap', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id1, id2 }),
    });
    if (!response.ok) {
      throw new Error(`Error swapping favorite order: ${response.statusText}`);
    }
    return response.json();
  },

  // Push notification subscriptions
  getVapidPublicKey: async (): Promise<string> => {
    const response = await fetchAPI('GET', '/notifications/vapid-public-key');
    if (!response.ok) {
      throw new Error('Push notifications are not set up on the server');
    }
    const { publicKey } = await response.json();
    return publicKey;
  },

  /** app: which app's notifications this device gets (each app has its own) */
  subscribePush: async (
    subscription: PushSubscription,
    app: 'doodle' | 'crossword' | 'wishlist',
  ): Promise<void> => {
    const response = await fetchAPI('POST', '/notifications/subscribe', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...subscription.toJSON(), app }),
    });
    if (!response.ok) {
      throw new Error('Failed to subscribe to push notifications');
    }
  },

  unsubscribePush: async (endpoint: string): Promise<void> => {
    const response = await fetchAPI('POST', '/notifications/unsubscribe', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    if (!response.ok) {
      throw new Error('Failed to unsubscribe from push notifications');
    }
  },

  getAchievementCatalog: async (): Promise<AchievementsAndRewardsResponse> => {
    const response = await fetchAPI('GET', `/user/achievements/all`);
    if (!response.ok) {
      throw new Error('Failed to fetch achievements');
    }
    const json = await response.json();
    return { ...json, rewards: new Map(Object.entries(json.rewards)) };
  },

  getUserAchievements: async (): Promise<AchievementsAndRewardsResponse> => {
    const response = await fetchAPI('GET', `/user/achievements`);
    if (!response.ok) {
      throw new Error('Failed to fetch user achievements');
    }
    const json = await response.json();
    const test = {
      ...json,
      rewards: new Map(Object.entries(json.rewards)),
    };

    return test;
  },

  /** Records that you've seen these achievements' celebrations, so no device replays them */
  markAchievementsCelebrated: async (ids: Array<string>): Promise<void> => {
    const response = await fetchAPI('POST', '/user/achievements/celebrated', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) {
      throw new Error('Failed to mark achievements celebrated');
    }
  },

  // Admin endpoints
  getAdminDashboard: async (
    searchQuery?: string,
  ): Promise<{
    message: string;
    admin: {
      id: string;
      username: string;
      email: string;
    };
    users: Array<User>;
    futurePrompts: Array<{
      day: string;
      colors: Array<string>;
      prompt: string;
    }>;
    stats: {
      overall: {
        totalUsers: number;
        totalDrawings: number;
        totalReactions: number;
        totalComments: number;
      };
      today: {
        drawingsToday: number;
        reactionsToday: number;
        commentsToday: number;
      };
      recentUsers: Array<{
        ID: string;
        Username: string;
        Email: string;
        CreatedAt: string;
      }>;
    };
  }> => {
    const url = searchQuery
      ? `/admin/dashboard?search=${encodeURIComponent(searchQuery)}`
      : '/admin/dashboard';
    const response = await fetchAPI('GET', url);
    if (!response.ok) {
      throw new Error(`Error fetching admin dashboard: ${response.statusText}`);
    }
    return response.json();
  },

  impersonateUser: async (
    userId: string,
  ): Promise<{
    message: string;
    impersonatedUser: {
      id: string;
      username: string;
      email: string;
    };
  }> => {
    const response = await fetchAPI('POST', '/admin/impersonate', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!response.ok) {
      throw new Error(`Error impersonating user: ${response.statusText}`);
    }
    return response.json();
  },
  getPromptSuggestions: async (): Promise<Array<PromptSuggestion>> => {
    const response = await fetchAPI('GET', '/admin/prompt-suggestions');
    if (!response.ok) {
      throw new Error(
        `Error fetching prompt suggestions: ${response.statusText}`,
      );
    }
    return response.json();
  },

  createPrompt: async (data: {
    day: string;
    prompt: string;
    colors: Array<string>;
    /** The day's own pencils, or null for the usual three */
    pencils?: Array<Pencil> | null;
    /** Who it's credited to; "" or left out for nobody */
    createdBy?: string;
    /** The day's AI judge: "" for auto; leave it out to keep the current one */
    judgeId?: string;
    /** Notes for the AI judge on the prompt: "" for none; leave it out to keep them */
    aiContext?: string;
  }): Promise<{ message: string; day: string }> => {
    const response = await fetchAPI('POST', '/admin/prompt', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(
        body.error || `Error saving prompt: ${response.statusText}`,
      );
    }
    return response.json();
  },

  getAdminActionStats: async (
    start: string,
    end: string,
  ): Promise<Array<DailyActionStat>> => {
    const response = await fetchAPI(
      'GET',
      `/admin/action-stats?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
    );
    if (!response.ok) {
      throw new Error(
        `Error fetching admin action stats: ${response.statusText}`,
      );
    }
    return response.json();
  },
};
