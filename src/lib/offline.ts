// The revised register is Cloud-authoritative. Remove only legacy app-shell workers.
export async function removeLegacyOffline() {
  if (!("serviceWorker" in navigator)) return;
  for (const r of await navigator.serviceWorker.getRegistrations()) {
    if (r.active?.scriptURL.endsWith("/sw.js")) await r.unregister();
  }
}
