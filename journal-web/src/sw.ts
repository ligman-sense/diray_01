/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { registerRoute, NavigationRoute } from "workbox-routing";
import Dexie, { type Table } from "dexie";
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};
class ShareDB extends Dexie {
  shares!: Table<
    { id: string; title: string; text: string; files: File[] },
    string
  >;
  constructor() {
    super("journal-share-inbox");
    this.version(1).stores({ shares: "id" });
  }
}
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html")));
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== "/share-target" ||
    event.request.method !== "POST"
  )
    return;
  event.respondWith(
    (async () => {
      try {
        const data = await event.request.formData();
        const id = crypto.randomUUID();
        await new ShareDB().shares.put({
          id,
          title: String(data.get("title") ?? ""),
          text: [data.get("text"), data.get("url")].filter(Boolean).join("\n"),
          files: data
            .getAll("files")
            .filter((value): value is File => value instanceof File),
        });
        return Response.redirect(
          new URL("/?share=" + id, self.location.origin),
          303,
        );
      } catch {
        return Response.redirect(
          new URL("/?shareError=1", self.location.origin),
          303,
        );
      }
    })(),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.openWindow(
      event.notification.tag === "journal-memory" ? "/memories" : "/new",
    ),
  );
});
