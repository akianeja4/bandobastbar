export async function registerOffline() {
  if (!("serviceWorker" in navigator)) return;
  const h = location.hostname.toLowerCase();
  const preview =
    /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h) &&
    (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(h.split(".")[0] ?? "") ||
      /^project--.+-dev$/.test(h.split(".")[0] ?? ""));
  const blocked =
    !import.meta.env.PROD ||
    window.self !== window.top ||
    preview ||
    /(^|\.)lovableproject(-dev)?\.com$/.test(h) ||
    /(^|\.)beta\.lovable\.dev$/.test(h) ||
    new URLSearchParams(location.search).get("sw") === "off";
  if (blocked) {
    for (const r of await navigator.serviceWorker.getRegistrations())
      if (r.active?.scriptURL.endsWith("/sw.js")) await r.unregister();
    return;
  }
  const r = await navigator.serviceWorker.register("/sw.js");
  const warm = async () => {
    try {
      const c = await caches.open(`workbox-runtime-${r.scope}`);
      if (!(await c.match(location.pathname))) await c.add(location.pathname);
    } catch {}
  };
  if (navigator.serviceWorker.controller) await warm();
  else
    navigator.serviceWorker.addEventListener("controllerchange", () => void warm(), { once: true });
}
