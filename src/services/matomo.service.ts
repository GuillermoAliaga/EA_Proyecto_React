import { environment } from '../config/environment';

const isConfigured = Boolean(environment.matomoUrl && environment.matomoSiteId);
let currentUserId: string | null = null;

export function setMatomoUserId(userId: string | null) {
  currentUserId = userId;
}

function sendToMatomo(params: Record<string, string>): void {
  const payload: Record<string, string> = {
    idsite: environment.matomoSiteId,
    rec: '1',
    apiv: '1',
    ...params,
    ...(currentUserId ? { uid: currentUserId } : {}),
  };

  if (!isConfigured) {
    console.log('[Matomo]', payload);
    return;
  }

  const query = new URLSearchParams(payload).toString();
  const endpoint = `${environment.matomoUrl}/matomo.php?${query}`;
  

  // Se envía sin bloquear la UI y sin lanzar errores si la analítica cae
  fetch(endpoint, { method: 'GET',mode: 'no-cors', keepalive: true }).catch(() => {
    // Silencioso intencionadamente
  });
}

export function trackPageView(path: string, title?: string): void {
  sendToMatomo({
    url: `${window.location.origin}${path}`,
    action_name: title ?? (document.title || path),
    rand: String(Date.now()),
  });
}

export function trackEvent(
  category: string,
  action: string,
  name?: string,
  value?: number,
): void {
  const params: Record<string, string> = {
    e_c: category,
    e_a: action,
    url: window.location.href,
    rand: String(Date.now()),
  };

  if (name) {
    params.e_n = name;
  }
  if (typeof value === 'number') {
    params.e_v = String(value);
  }

  sendToMatomo(params);
}

export function trackSiteSearch(
  keyword: string,
  category?: string,
  resultsCount?: number,
): void {
  const trimmed = keyword.trim();
  if (!trimmed) return;

  const params: Record<string, string> = {
    search: trimmed,
    url: window.location.href,
    rand: String(Date.now()),
  };

  if (category) {
    params.search_cat = category;
  }
  if (typeof resultsCount === 'number') {
    params.search_count = String(resultsCount);
  }

  sendToMatomo(params);
}

