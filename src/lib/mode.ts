/**
 * LOCAL-ONLY demo switch. Set NEXT_PUBLIC_LOCAL_DEMO=1 in .env.local to run the app against browser
 * storage with demo accounts, even when Supabase credentials are present.
 *
 * It is ignored entirely in production builds (NODE_ENV === "production"), so it can never weaken
 * the JWT / RBAC / RLS path that a deployed app uses. Both values are inlined at build time.
 */
export const LOCAL_DEMO = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_LOCAL_DEMO === "1";
