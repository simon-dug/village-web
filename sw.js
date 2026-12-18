// Service worker de l'île (version à distance).
// Rôles :
//  1. rendre l'app installable et recevoir les partages d'autres apps (menu Partager) ;
//  2. garder sur l'appareil les fichiers PUBLICS de la page (modèles 3D, polices, icônes, code et
//     style versionnés « ?v=… ») pour que l'île se rouvre vite (décision du 2026-12-01).
// Jamais mis en cache : les données (Drive, Google, tout autre site) et la page index.html elle-même,
// toujours relue sur le réseau pour qu'une nouvelle publication soit vue tout de suite.
// Un partage en transit est gardé à part (cache « partage »), effacé dès qu'il est repris.
// VERSION est remplacée à la construction par une empreinte des fichiers publiés : à chaque
// publication, un nouveau cache est créé et les anciens sont effacés.
const VERSION = '0d033f59d8f4';
const CACHE = 'ile-fichiers-' + VERSION;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom.startsWith('ile-fichiers-') && nom !== CACHE) await caches.delete(nom);
  await self.clients.claim();
})()));

// Fichiers publics qu'on peut garder : même site, lecture seule, et soit dans modeles/ (avec textures) ou polices/,
// soit une icône, soit le code ou le style versionné (?v=…, qui change à chaque publication).
function gardable(requete, url) {
  if (requete.method !== 'GET' || url.origin !== self.location.origin) return false;
  const chemin = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (/^(modeles|polices)\/[a-z0-9/-]+\.(glb|png|ttf)$/i.test(chemin)) return true;   // png : textures des modèles
  if (/^icone-\d+\.png$/.test(chemin)) return true;
  return /^ile\.(js|css)$/.test(chemin) && url.searchParams.has('v');
}

async function depuisCache(requete) {
  const cache = await caches.open(CACHE);
  const garde = await cache.match(requete);
  if (garde) return garde;
  const r = await fetch(requete);
  if (r.ok) cache.put(requete, r.clone()).catch(() => {});   // stockage plein ou refusé : on continue sans
  return r;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/partage')) {
    e.respondWith((async () => {
      const donnees = await e.request.formData();
      const cache = await caches.open('partage');
      await cache.put('partage-meta', new Response(JSON.stringify({ titre: donnees.get('titre') || '', texte: donnees.get('texte') || '', url: donnees.get('url') || '' })));
      const fichier = donnees.getAll('fichiers').find((f) => f && f.size);
      if (fichier) await cache.put('partage-fichier', new Response(fichier, { headers: { 'Content-Type': fichier.type } }));
      return Response.redirect(new URL('./?partage=1', self.registration.scope).href, 303);
    })());
    return;
  }
  // Fichiers publics : depuis l'appareil s'ils y sont, sinon réseau puis mis de côté.
  if (gardable(e.request, url)) e.respondWith(depuisCache(e.request));
  // Tout le reste passe normalement par le réseau.
});
