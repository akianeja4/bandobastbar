export function blockedOfflineHost(host: string) {
  const h = host.toLowerCase();
  const label = h.split(".")[0] ?? "";
  return (
    ((h.endsWith(".lovable.app") || h.endsWith(".gpt-eng.com") || h.endsWith(".gptengineer.run")) &&
      (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) ||
        /^project--.+-dev$/.test(label))) ||
    h === "lovableproject.com" ||
    h.endsWith(".lovableproject.com") ||
    h === "lovableproject-dev.com" ||
    h.endsWith(".lovableproject-dev.com") ||
    h === "beta.lovable.dev" ||
    h.endsWith(".beta.lovable.dev")
  );
}
export async function setupOfflineShell() {
  if (!("serviceWorker" in navigator)) return;
  const refused =
    !import.meta.env.PROD ||
    window.self !== window.top ||
    blockedOfflineHost(location.hostname) ||
    new URLSearchParams(location.search).get("sw") === "off";
  if (refused) {
    for (const r of await navigator.serviceWorker.getRegistrations())
      if (
        r.active?.scriptURL.endsWith("/sw.js") ||
        r.installing?.scriptURL.endsWith("/sw.js") ||
        r.waiting?.scriptURL.endsWith("/sw.js")
      )
        await r.unregister();
    return;
  }
  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const cache = await caches.open(`workbox-runtime-${registration.scope}`);
  if (!(await cache.match(location.pathname))) await cache.add(location.pathname).catch(() => {});
}
