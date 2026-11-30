// Vite replaces these at build time; kept apart so tests can mock them.
export const COLLEGE_BASE_DOMAIN = (import.meta.env.VITE_COLLEGE_BASE_DOMAIN as string | undefined) || "skilldara.com";
/** Where Google sign-in happens for a college subdomain (Google only returns to registered addresses). */
export const MAIN_ORIGIN = (import.meta.env.VITE_MAIN_ORIGIN as string | undefined) || `https://www.${COLLEGE_BASE_DOMAIN}`;
