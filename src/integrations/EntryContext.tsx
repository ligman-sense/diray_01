import { useEffect, useState } from "react";
import { Button } from "../design/ui";
import { localDate, wordCount, type Entry, type Settings } from "../data/types";
import { integrations, weather, type ContextItem } from "./providers";
export default function EntryContext({
  entry,
  settings,
  save,
  add,
}: {
  entry: Entry;
  settings: Settings;
  save: (weather: Entry["weather"]) => void;
  add: (files: File[]) => void;
}) {
  const [items, setItems] = useState<ContextItem[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const contextKey = JSON.stringify([
    entry.date,
    entry.location,
    settings.integrations,
    settings.github,
    settings.icsUrl,
    settings.icsContent,
    settings.lastfmKey,
    settings.lastfmUser,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    const [
      date,
      location,
      integrationsEnabled,
      github,
      icsUrl,
      icsContent,
      lastfmKey,
      lastfmUser,
    ] = JSON.parse(contextKey) as [
      string,
      Entry["location"],
      string[],
      string,
      string,
      string,
      string,
      string,
    ];
    const enabled = integrations.filter((i) =>
      integrationsEnabled.includes(i.id),
    );
    void Promise.allSettled(
      enabled.map((i) =>
        i.load(
          { ...entry, date, location },
          { ...settings, github, icsUrl, icsContent, lastfmKey, lastfmUser },
          controller.signal,
        ),
      ),
    ).then((results) => {
      if (controller.signal.aborted) return;
      setItems(
        results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
      );
      setFailures(
        results.flatMap((r, i) =>
          r.status === "rejected" ? [enabled[i].label] : [],
        ),
      );
    });
    return () => controller.abort();
    // Context providers consume only the fields in the context key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey, attempt]);
  async function findPhotos() {
    setMessage("Finding photos…");
    setPhotos([]);
    try {
      const picker = (
        window as Window & {
          showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (!picker) throw Error();
      const folder = await picker.call(window);
      const { default: exifr } = await import("exifr");
      const results: File[] = [];
      const values = (
        folder as FileSystemDirectoryHandle & {
          values(): AsyncIterable<FileSystemHandle>;
        }
      ).values();
      for await (const handle of values) {
        if (handle.kind !== "file") continue;
        const file = await (handle as FileSystemFileHandle).getFile();
        if (!file.type.startsWith("image/")) continue;
        const result = (await exifr
          .parse(file, ["DateTimeOriginal"])
          .catch(() => undefined)) as { DateTimeOriginal?: Date } | undefined;
        if (
          result?.DateTimeOriginal &&
          localDate(result.DateTimeOriginal) === entry.date
        )
          results.push(file);
      }
      setPhotos(results);
      setMessage(
        results.length
          ? results.length + " matching photos"
          : "No photos with a matching capture date",
      );
    } catch {
      setMessage(
        "Couldn’t scan the folder. Check browser support and folder permissions.",
      );
    }
  }
  return (
    <section className="card stack">
      <div className="row spread">
        <h2>Day context</h2>
        <span className="badge">
          {wordCount(entry.plainText)} / {settings.goal} words
        </span>
      </div>
      <progress
        aria-label="Entry contribution to writing goal"
        value={Math.min(settings.goal, wordCount(entry.plainText))}
        max={settings.goal}
      />
      {entry.weather && (
        <div className="row spread">
          <span>
            {entry.weather.description} · {entry.weather.low}–
            {entry.weather.high} °C
          </span>
          <Button onClick={() => save(undefined)}>Remove weather</Button>
        </div>
      )}
      {settings.integrations.includes("weather") &&
        entry.location?.lat !== undefined && (
          <Button
            onClick={() => {
              setMessage("Getting weather…");
              void weather(entry)
                .then((value) => {
                  save(value);
                  setMessage("Weather saved");
                })
                .catch(() =>
                  setMessage(
                    "Weather is unavailable for this date. Check your connection and retry.",
                  ),
                );
            }}
          >
            Fetch weather
          </Button>
        )}
      {items.map((item, index) => (
        <div className="row spread small" key={index}>
          <span className="muted">{item.label}</span>
          <span>{item.value}</span>
        </div>
      ))}
      {failures.length > 0 && (
        <div className="row">
          <span>Unavailable: {failures.join(", ")}</span>
          <Button onClick={() => setAttempt(attempt + 1)}>Retry</Button>
        </div>
      )}
      {settings.integrations.includes("photos") && (
        <Button onClick={() => void findPhotos()}>
          Find photos from this day
        </Button>
      )}
      {photos.map((file, i) => (
        <Button key={i} onClick={() => add([file])}>
          Attach {file.name}
        </Button>
      ))}
      {message && (
        <p className="small" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
