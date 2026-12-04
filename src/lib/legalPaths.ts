export type LegalPageKind = "privacy" | "terms" | "data-deletion";

/** The public legal pages, open to everyone without signing in. nginx.conf serves
 *  index.html for these paths so a direct visit or a refresh works. */
export function legalPageFromPath(pathname: string): LegalPageKind | null {
  const match = /^\/(privacy|terms|data-deletion)\/?$/.exec(pathname);
  return match ? (match[1] as LegalPageKind) : null;
}
