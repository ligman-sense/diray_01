import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import Dexie, { type Table } from "dexie";
import { db, reconcileDays, getSettings, newEntry } from "./data/db";
import { localDate, localTime, paragraph, type Settings } from "./data/types";
import { notify } from "./data/ui";
import { Shell } from "./features/Shell";
import Onboarding from "./features/Onboarding";
import { PrivacyGate } from "./features/Privacy";
import { Button } from "./design/ui";
const Guide = lazy(() => import("./design/Guide"));
const Editor = lazy(() => import("./features/Editor"));
const NewEntry = lazy(() =>
  import("./features/Editor").then((m) => ({ default: m.NewEntry })),
);
const Today = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Today })),
);
const Calendar = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Calendar })),
);
const Timeline = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Timeline })),
);
const Gallery = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Gallery })),
);
const Memories = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Memories })),
);
const Stats = lazy(() =>
  import("./features/Views").then((m) => ({ default: m.Stats })),
);
const MapView = lazy(() => import("./features/MapView"));
const SettingsPage = lazy(() => import("./features/SettingsPage"));
const Demo = lazy(() => import("./features/Demo"));
const ExportPage = lazy(() =>
  import("./transfer/Transfer").then((m) => ({ default: m.ExportPage })),
);
const ImportPage = lazy(() =>
  import("./transfer/Transfer").then((m) => ({ default: m.ImportPage })),
);
const SyncPage = lazy(() => import("./transfer/SyncPage"));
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
function SharedItem() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const id = params.get("share");
  const failed = params.has("shareError");
  useEffect(() => {
    if (failed) {
      notify("Couldn’t import the shared item");
      void nav("/", { replace: true });
      return;
    }
    if (!id || !/^[\w-]+$/.test(id)) return;
    const inbox = new ShareDB();
    void (async () => {
      const shared = await inbox.shares.get(id);
      if (!shared) {
        void nav("/", { replace: true });
        return;
      }
      const entry = {
        ...newEntry(),
        id,
        title: shared.title,
        plainText: shared.text,
        contentJSON: paragraph(shared.text),
      };
      const sharedFiles = shared.files.map((file, i) => ({
        id: id + "-" + i,
        entryId: id,
        blob: file,
        name: file.name,
        type: file.type,
        size: file.size,
        order: i,
        createdAt: entry.createdAt,
      }));
      await reconcileDays([entry], sharedFiles);
      await inbox.shares.delete(id);
      void nav("/entry/" + id, { replace: true });
    })()
      .catch(() =>
        notify("Couldn’t open the shared item", () => location.reload()),
      )
      .finally(() => inbox.close());
  }, [id, failed, nav]);
  return null;
}
function DailyEntries({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    let active = true;
    void reconcileDays()
      .then(() => {
        if (active) setState("ready");
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, []);
  if (state === "loading")
    return (
      <section className="welcome">
        <div className="skeleton" aria-label="Opening diary" />
      </section>
    );
  if (state === "error")
    return (
      <section className="welcome stack">
        <p>Couldn’t open your diary.</p>
        <Button onClick={() => location.reload()}>Retry</Button>
      </section>
    );
  return children;
}
function Reminders({ settings }: { settings: Settings }) {
  useEffect(() => {
    if (!settings.reminder && !settings.memories) return;
    async function show(title: string, body: string, tag: string) {
      if ("Notification" in window && Notification.permission === "granted") {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration) {
          await registration.showNotification(title, {
            body,
            tag,
            icon: "/icon-192.png",
          });
          return;
        }
      }
      notify(body);
    }
    async function check() {
      const date = localDate();
      if (
        settings.reminder &&
        localTime() >= settings.reminder &&
        localStorage.getItem("journal-reminder") !== date
      ) {
        localStorage.setItem("journal-reminder", date);
        await show(
          "Journal reminder",
          "Take a moment to write about your day.",
          "journal-reminder",
        );
      }
      if (
        settings.memories &&
        localStorage.getItem("journal-memory") !== date
      ) {
        const match = await db.entries
          .filter(
            (e) =>
              !e.deletedAt &&
              e.date.slice(0, 4) !== date.slice(0, 4) &&
              e.date.slice(5) === date.slice(5),
          )
          .first();
        localStorage.setItem("journal-memory", date);
        if (match)
          await show(
            "On this day",
            "You have a journal memory from this date.",
            "journal-memory",
          );
      }
    }
    const run = () => void check().catch(() => {});
    const timer = setInterval(run, 30000);
    run();
    return () => clearInterval(timer);
  }, [settings.reminder, settings.memories]);
  return null;
}
export default function App() {
  const settings = useLiveQuery(getSettings, []);
  useEffect(() => {
    if (!settings) return;
    const system = matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      const theme =
        settings.theme === "system"
          ? system.matches
            ? "dark"
            : "light"
          : settings.theme;
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.accent = settings.accent;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", theme === "dark" ? "#171c19" : "#f6f3ec");
    };
    update();
    system.addEventListener("change", update);
    return () => system.removeEventListener("change", update);
  }, [settings]);

  if (!settings)
    return (
      <section className="welcome">
        <div className="skeleton" aria-label="Loading journal" />
      </section>
    );
  return (
    <PrivacyGate settings={settings}>
      {!settings.onboarded ? (
        <Onboarding settings={settings} />
      ) : (
        <DailyEntries>
          <Shell>
            <SharedItem />
            <Reminders settings={settings} />
            <Suspense
              fallback={
                <div className="page">
                  <div className="skeleton" aria-label="Loading" />
                </div>
              }
            >
              <Routes>
                <Route path="/" element={<Calendar settings={settings} />} />
                <Route path="/new" element={<NewEntry settings={settings} />} />
                <Route
                  path="/day/:date"
                  element={<NewEntry settings={settings} />}
                />
                <Route path="/today" element={<Today settings={settings} />} />
                <Route
                  path="/entry/:id"
                  element={<Editor settings={settings} />}
                />
                <Route
                  path="/calendar"
                  element={<Calendar settings={settings} />}
                />
                <Route path="/timeline" element={<Timeline />} />
                <Route path="/search" element={<Timeline search />} />
                <Route path="/gallery" element={<Gallery />} />
                <Route path="/map" element={<MapView />} />
                <Route path="/memories" element={<Memories />} />
                <Route path="/stats" element={<Stats />} />
                <Route
                  path="/settings"
                  element={<SettingsPage settings={settings} />}
                />
                <Route path="/demo" element={<Demo />} />
                <Route path="/export" element={<ExportPage />} />
                <Route path="/import" element={<ImportPage />} />
                <Route path="/sync" element={<SyncPage />} />
                <Route path="/design" element={<Guide />} />
                <Route
                  path="*"
                  element={
                    <section className="page stack">
                      <h1>Page unavailable</h1>
                      <Button onClick={() => location.assign("/")}>
                        Back to today
                      </Button>
                    </section>
                  }
                />
              </Routes>
            </Suspense>
          </Shell>
        </DailyEntries>
      )}
    </PrivacyGate>
  );
}
