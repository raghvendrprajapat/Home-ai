/**
 * D105: loading the photo tool's own code chunk so a failed download can be tried again.
 *
 * React.lazy keeps a failed import for good, so "try again" could never work without reloading the page. This loader
 * keeps a successful result and forgets a failed one, so the next call downloads again.
 */
export function retryingLoader<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => pending ??= load().catch((error: unknown) => { pending = null; throw error; });
}

const ENTRY = /\/assets\/index-[\w-]+\.js/;

/**
 * True only when the site now serves a different main script than the one this page started with: the page is from
 * an older deploy, so its chunk names no longer exist and only a reload can help. Any doubt (no network, a local
 * development page, the Android app's bundled files, an unexpected page) answers false, which offers "Try again".
 */
export async function appIsOutdated(
  fetcher: (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'text'>> = (url, init) => fetch(url, init),
  doc: Pick<Document, 'querySelectorAll'> = document,
): Promise<boolean> {
  const own = [...doc.querySelectorAll('script[src]')].map(s => s.getAttribute('src')?.match(ENTRY)?.[0]).find(Boolean);
  if (!own) return false;
  try {
    const response = await fetcher('/', { cache: 'no-store' });
    if (!response.ok) return false;
    const served = (await response.text()).match(ENTRY)?.[0];
    return served !== undefined && served !== own;
  } catch {
    return false;
  }
}
