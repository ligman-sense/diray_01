import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, reconcileDays } from "../data/db";
import { displayDate } from "../data/days";
import { notify } from "../data/ui";
import { openFile } from "../data/crypto";
import { Button, Check, Input, Select } from "../design/ui";
import { Heading, useEntries } from "../features/Views";
import { importFiles, sources, type Source } from "./importers";
import type { Archive, Format } from "./archive";
import { planPortable } from "./portable";
import { download } from "./download";
export async function collect(
  entries: Archive["entries"],
  include: boolean,
): Promise<Archive> {
  return db.transaction(
    "r",
    db.tags,
    db.people,
    db.templates,
    db.attachments,
    db.sync,
    async () => ({
      schemaVersion: 1,
      entries,
      tags: await db.tags.toArray(),
      people: await db.people.toArray(),
      templates: await db.templates.toArray(),
      attachments:
        include && entries.length
          ? await db.attachments
              .where("entryId")
              .anyOf(entries.map((e) => e.id))
              .toArray()
          : [],
      deletedIds: (await db.sync.get("tombstones"))?.deletedIds,
    }),
  );
}
const initial = {
  format: "zip" as Format,
  from: "",
  to: "",
  tag: "",
  attachments: true,
  tags: true,
  location: true,
  rating: true,
  weather: true,
  cover: false,
  pageNumbers: true,
};
function remembered() {
  try {
    return {
      ...initial,
      ...(JSON.parse(localStorage.getItem("journal-export") ?? "{}") as Partial<
        typeof initial
      >),
    };
  } catch {
    return initial;
  }
}
export function ExportPage() {
  const [options, setOptions] = useState(remembered);
  const [selected, setSelected] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const encrypted = useLiveQuery(
    () => db.vault.get("vault").then((value) => !!value),
    [],
    false,
  );
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const entries = useEntries();
  const tags = useLiveQuery(() => db.tags.toArray(), [], []);
  const filtered = entries.filter(
    (e) =>
      (!options.from || e.date >= options.from) &&
      (!options.to || e.date <= options.to) &&
      (!options.tag || e.tagIds.includes(options.tag)) &&
      (!selected.length || selected.includes(e.id)),
  );
  function change(patch: Partial<typeof initial>) {
    const value = { ...options, ...patch };
    setOptions(value);
    localStorage.setItem("journal-export", JSON.stringify(value));
  }
  async function run() {
    if (encrypted && password.length < 8) {
      setError("Enter a password for the encrypted archive.");
      return;
    }
    setError("");
    setProgress(0);
    try {
      const archive = await collect(
        filtered.map((e) => ({
          ...e,
          tagIds: options.tags ? e.tagIds : [],
          trackerValues: options.tags ? e.trackerValues : {},
          location: options.location ? e.location : undefined,
          rating: options.rating ? e.rating : undefined,
          weather: options.weather ? e.weather : undefined,
        })),
        options.attachments && options.format !== "portable",
      );
      if (!options.tags) {
        archive.tags = [];
        archive.templates = archive.templates.map((t) => ({
          ...t,
          tagIds: [],
        }));
      }
      const worker = new Worker(
        new URL("./export.worker.ts", import.meta.url),
        { type: "module" },
      );
      try {
        const blob = await new Promise<Blob>((resolve, reject) => {
          worker.onmessage = (
            e: MessageEvent<{
              progress?: number;
              blob?: Blob;
              failed?: boolean;
            }>,
          ) => {
            if (e.data.failed) reject(Error());
            else if (e.data.blob) resolve(e.data.blob);
            else if (e.data.progress !== undefined)
              setProgress(e.data.progress);
          };
          worker.onerror = () => reject(Error());
          worker.postMessage({
            archive,
            format: options.format,
            options,
            password,
          });
        });
        if (
          await download(
            blob,
            "journal." + (options.format === "portable" ? "json" : options.format) + (password ? ".journalenc" : ""),
          )
        ) {
          notify(
            import.meta.env.MODE === "android"
              ? "Export saved"
              : "Export downloaded",
          );
        }
      } finally {
        worker.terminate();
      }
    } catch {
      setError("Couldn’t create the export. Try a smaller selection or retry.");
    } finally {
      setProgress(undefined);
    }
  }
  return (
    <section className="page stack">
      <Heading
        title="Export"
        description="Take your journal with you, as a document or a portable backup."
      />
      <div className="card stack">
        <Select
          label="File format"
          value={options.format}
          onChange={(e) => change({ format: e.target.value as Format })}
        >
          {Object.entries({
            zip: "ZIP backup",
            portable: "VB Diary JSON",
            json: "Legacy Journal JSON",
            pdf: "PDF",
            docx: "Word document",
            html: "Web page",
            txt: "Plain text",
          }).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <div className="grid-cards">
          <Input
            label="From"
            type="date"
            value={options.from}
            onChange={(e) => change({ from: e.target.value })}
          />
          <Input
            label="To"
            type="date"
            value={options.to}
            onChange={(e) => change({ to: e.target.value })}
          />
          <Select
            label="Tag filter"
            value={options.tag}
            onChange={(e) => change({ tag: e.target.value })}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <label className="field">
          Specific entries (optional)
          <select
            multiple
            className="input"
            size={4}
            value={selected}
            onChange={(e) =>
              setSelected(Array.from(e.target.selectedOptions, (o) => o.value))
            }
          >
            {entries.map((e) => (
              <option key={e.id} value={e.id}>
                {displayDate(e.date)} · {e.title || "Untitled entry"}
              </option>
            ))}
          </select>
        </label>
        {selected.length > 0 && (
          <Button onClick={() => setSelected([])}>Clear entry selection</Button>
        )}
        <div className="row">
          {(
            ["attachments", "tags", "location", "rating", "weather"] as const
          ).map((key) => (
            <Check
              key={key}
              label={
                {
                  attachments: "Attachments",
                  tags: "Tags",
                  location: "Locations",
                  rating: "Ratings",
                  weather: "Weather",
                }[key]
              }
              checked={options[key]}
              onChange={(e) => change({ [key]: e.target.checked })}
            />
          ))}
        </div>
        {(options.format === "pdf" || options.format === "docx") && (
          <Check
            label="Cover page"
            checked={options.cover}
            onChange={(e) => change({ cover: e.target.checked })}
          />
        )}
        {options.format === "pdf" && (
          <Check
            label="Page numbers"
            checked={options.pageNumbers}
            onChange={(e) => change({ pageNumbers: e.target.checked })}
          />
        )}
        <Input
          label="Archive password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="muted small">
          {encrypted
            ? "Your journal vault requires an encrypted export."
            : "A password is optional. Encrypted JSON and ZIP archives can be opened from Import."}{" "}
          Keep the password to restore encrypted files.
        </p>
        <p role="status">
          {filtered.length} {filtered.length === 1 ? "entry" : "entries"}{" "}
          selected
        </p>
        {progress !== undefined && (
          <progress max={100} value={progress} aria-label="Export progress" />
        )}
        {error && <p role="alert">{error}</p>}
        <Button
          variant="primary"
          disabled={
            !filtered.length ||
            ((encrypted || !!password) && password.length < 8) ||
            progress !== undefined
          }
          onClick={() => void run()}
        >
          Download export
        </Button>
      </div>
    </section>
  );
}
export function ImportPage() {
  const [source, setSource] = useState<Source>("auto");
  const [files, setFiles] = useState<File[]>([]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof importFiles>>>();
  const [merges, setMerges] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState(0);
  async function preview() {
    setError("");
    setResult(undefined);
    setBusy(true);
    try {
      const input = await Promise.all(
        files.map(async (f) =>
          f.name.endsWith(".journalenc")
            ? new File([await openFile(f, password)], f.name.slice(0, -11), {
                lastModified: f.lastModified,
              })
            : f,
        ),
      );
      const parsed = await importFiles(source, input);
      const found = await db.entries.bulkGet(
        parsed.archive.entries.map((e) => e.id),
      );
      const dates = [...new Set(parsed.portable.entries.map((entry) => entry.date))];
      const local = dates.length ? await db.entries.where("date").anyOf(dates).toArray() : [];
      const history = await db.sync.get("portable-imports");
      const plan = planPortable(parsed.portable.entries, local, history?.conflicts ?? []);
      setMerges(plan.merges);
      setDuplicates(found.filter(Boolean).length + plan.duplicates);
      setResult(parsed);
    } catch {
      setError(
        "Couldn’t open the selected files. Check the password or format.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!result) return;
    setBusy(true);
    setError("");
    try {
      const imported = await db.transaction(
        "rw",
        [db.entries, db.tags, db.people, db.templates, db.attachments, db.sync],
        async () => {
          const { archive } = result;
          const found = await db.entries.bulkGet(
            archive.entries.map((entry) => entry.id),
          );
          const entries = archive.entries.filter((_, index) => !found[index]);
          const addMissing = async <T extends { id: string }>(
            values: T[],
            table: {
              bulkGet: (ids: string[]) => Promise<(T | undefined)[]>;
              bulkAdd: (items: T[]) => Promise<unknown>;
            },
          ) => {
            const existing = await table.bulkGet(values.map((v) => v.id));
            await table.bulkAdd(values.filter((_, i) => !existing[i]));
          };
          await addMissing(archive.tags, db.tags);
          await addMissing(archive.people, db.people);
          await addMissing(archive.templates, db.templates);
          if (entries.length || archive.attachments.length)
            await reconcileDays(entries, archive.attachments);
          const dates = [...new Set(result.portable.entries.map((entry) => entry.date))];
          if (!dates.length) return entries.length;
          const local = await db.entries.where("date").anyOf(dates).toArray();
          const history = await db.sync.get("portable-imports");
          const prior = history?.conflicts ?? [];
          const plan = planPortable(result.portable.entries, local, prior);
          if (plan.accepted.length) {
            await addMissing(result.portable.tags, db.tags);
            await db.entries.bulkPut(plan.entries);
            await db.sync.put({ id: "portable-imports", cursor: 0, conflicts: [...prior, ...plan.accepted] });
          }
          return entries.length + plan.accepted.length;
        },
      );
      notify(imported + " entries imported");
      setResult(undefined);
    } catch {
      setError("Import could not be saved. Your journal was left unchanged.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page stack">
      <Heading
        title="Import"
        description="Bring entries from a backup or another journaling app."
      />
      <div className="card stack">
        <Select
          label="Source"
          value={source}
          onChange={(e) => {
            setSource(e.target.value as Source);
            setResult(undefined);
          }}
        >
          {Object.entries(sources).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
        <Input
          label="Journal files"
          type="file"
          multiple
          onChange={(e) => {
            setFiles(Array.from(e.target.files ?? []));
            setResult(undefined);
          }}
        />
        {files.some((f) => f.name.endsWith(".journalenc")) && (
          <Input
            label="Archive password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
        <Button
          variant="primary"
          loading={busy}
          disabled={!files.length}
          onClick={() => void preview()}
        >
          Preview import
        </Button>
        {error && <p role="alert">{error}</p>}
        {result && (
          <section className="stack">
            <h2>Import preview</h2>
            <p>
              {result.archive.entries.length + result.portable.entries.length} valid records ·{" "}
              {result.portable.invalid} invalid records ·{" "}
              {result.archive.tags.length} tags ·{" "}
              {result.archive.attachments.length} attachments
            </p>
            <p className="muted">
              {duplicates} existing entries will be skipped. Entries for the
              same date are combined.
            </p>
            {merges.length > 0 && <p>Dates to merge: {merges.map(displayDate).join(", ")}</p>}
            {result.warnings.map((warning, i) => (
              <p key={i}>{warning}</p>
            ))}
            <Button
              variant="primary"
              disabled={busy || result.archive.entries.length + result.portable.entries.length <= duplicates}
              onClick={() => void apply()}
            >
              Import entries
            </Button>
          </section>
        )}
      </div>
    </section>
  );
}
