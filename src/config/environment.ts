// Ajustes de la app. UN solo fichero: la URL de la API se cambia aquí y en ningún sitio más.

export const environment = {
  apiUrl: 'http://localhost:1337',
  socketUrl: 'http://localhost:1337',
  matomoUrl: (import.meta.env.VITE_MATOMO_URL as string | undefined)?.replace(/\/$/, '') ?? '',
  matomoSiteId: (import.meta.env.VITE_MATOMO_SITE_ID as string | undefined) ?? '',
};

/*export const environment = {
  production: true,
  apiUrl: 'https://ea2-api.upc.edu',
  socketUrl: 'https://ea2-api.upc.edu',
};*/
