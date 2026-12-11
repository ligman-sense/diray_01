import { useLiveQuery } from "dexie-react-hooks";
import {
  useEditor,
  EditorContent,
  type Editor as TipEditor,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle, Color } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Tag as TagIcon,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  ListTodo,
  Link2,
  Maximize,
  Paperclip,
  Mic,
  PenLine,
  Star,
  Share2,
  Trash2,
  ChevronUp,
  ChevronDown,
  Check,
  MapPin,
} from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { attachFiles, db, flushEntries, newEntry, saveEntry } from "../data/db";
import {
  builtinTemplates,
  moveDay,
  wordCount,
  type Attachment,
  type Entry,
  type Settings,
} from "../data/types";
import { notify, useUI } from "../data/ui";
import { Button, IconButton, Input, Modal, Select } from "../design/ui";
import EntryContext from "../integrations/EntryContext";
import { dayPath, displayDate, lastEntryDateKey } from "../data/days";
import { download } from "../transfer/download";
import "./editor.css";
const extensions = [
  StarterKit.configure({ link: { openOnClick: false } }),
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  TaskList,
  TaskItem.configure({ nested: true }),
];
export function AttachmentMedia({
  file,
  large = false,
}: {
  file: Attachment;
  large?: boolean;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const value = URL.createObjectURL(file.blob);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file.blob]);
  if (!url) return <div className="skeleton" />;
  if (/^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(file.type))
    return (
      <img
        className={large ? "media-large" : "entry-thumb"}
        src={url}
        alt={file.name}
        loading="lazy"
      />
    );
  if (file.type.startsWith("video/"))
    return (
      <video className="media-large" src={url} controls preload="metadata" />
    );
  if (file.type.startsWith("audio/"))
    return <audio src={url} controls preload="none" />;
  return (
    <Button
      onClick={() =>
        void download(file.blob, file.name).catch(() =>
          notify("Couldn’t save the attachment"),
        )
      }
    >
      Download {file.name}
    </Button>
  );
}
function Drawing({
  close,
  add,
}: {
  close: () => void;
  add: (file: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [color, setColor] = useState("#24483f");
  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) * 720) / r.width,
      y: ((e.clientY - r.top) * 420) / r.height,
    };
  }
  return (
    <Modal
      title="Drawing"
      description="Draw with a finger, stylus, or mouse."
      close={close}
    >
      <div className="row">
        <Input
          label="Ink color"
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <Button onClick={() => setColor("erase")}>Eraser</Button>
        <Button
          onClick={() =>
            canvas.current?.getContext("2d")?.clearRect(0, 0, 720, 420)
          }
        >
          Clear
        </Button>
      </div>
      <canvas
        ref={canvas}
        width={720}
        height={420}
        className="drawing"
        aria-label="Drawing surface"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = point(e);
        }}
        onPointerUp={() => {
          last.current = null;
        }}
        onPointerCancel={() => {
          last.current = null;
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const ctx = e.currentTarget.getContext("2d");
          if (!ctx) return;
          const next = point(e);
          ctx.globalCompositeOperation =
            color === "erase" ? "destination-out" : "source-over";
          ctx.strokeStyle = color === "erase" ? "#000000" : color;
          ctx.lineWidth = color === "erase" ? 22 : 4;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(last.current.x, last.current.y);
          ctx.lineTo(next.x, next.y);
          ctx.stroke();
          last.current = next;
        }}
      />
      <Button
        variant="primary"
        onClick={() =>
          canvas.current?.toBlob((blob) => {
            if (blob) {
              add(new File([blob], "Drawing.png", { type: "image/png" }));
              close();
            }
          })
        }
      >
        Attach drawing
      </Button>
    </Modal>
  );
}
export function NewEntry({ settings }: { settings: Settings }) {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { date } = useParams();
  const requested = date ?? params.get("date");
  const valid =
    requested &&
    /^\d{4}-\d{2}-\d{2}$/.test(requested) &&
    !Number.isNaN(Date.parse(requested)) &&
    new Date(requested).toISOString().slice(0, 10) === requested;
  const templateId = params.get("template") ?? settings.templateId;
  const [draft, setDraft] = useState<{ entry: Entry; stored: boolean }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (!valid || !requested) {
      void nav(
        "/calendar?choose=1" +
          (params.has("template")
            ? "&template=" + encodeURIComponent(templateId)
            : ""),
        { replace: true },
      );
      return;
    }
    void (async () => {
      await flushEntries();
      const existing = await db.entries.where("date").equals(requested).first();
      const template = existing
        ? undefined
        : (builtinTemplates.find((t) => t.id === templateId) ??
          (await db.templates.get(templateId)));
      if (active)
        setDraft({
          entry: existing ?? {
            ...newEntry(requested, template, settings.tagIds),
            id: "day-" + requested,
          },
          stored: !!existing,
        });
    })().catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
    };
  }, [requested, valid, templateId, settings.tagIds, nav, attempt, params]);

  if (error)
    return (
      <section className="page">
        <Button
          onClick={() => {
            setError(false);
            setAttempt(attempt + 1);
          }}
        >
          Retry opening entry
        </Button>
      </section>
    );
  if (!valid || !draft || draft.entry.date !== requested)
    return (
      <section className="page">
        <div className="skeleton" aria-label="Opening editor" />
      </section>
    );
  return (
    <Editor
      key={draft.entry.id}
      initial={draft.entry}
      settings={settings}
      stored={draft.stored}
    />
  );
}
function Tools({
  editor,
  compact = false,
  keyboard = false,
  link,
}: {
  editor: TipEditor;
  compact?: boolean;
  keyboard?: boolean;
  link: () => void;
}) {
  const bar = [
    ["Bold", Bold, () => editor.chain().focus(undefined, { scrollIntoView: false }).toggleBold().run(), "bold"],
    [
      "Italic",
      Italic,
      () => editor.chain().focus(undefined, { scrollIntoView: false }).toggleItalic().run(),
      "italic",
    ],
    [
      "Underline",
      Underline,
      () => editor.chain().focus().toggleUnderline().run(),
      "underline",
    ],
    [
      "Strikethrough",
      Strikethrough,
      () => editor.chain().focus().toggleStrike().run(),
      "strike",
    ],
    [
      "Bulleted list",
      List,
      () => editor.chain().focus().toggleBulletList().run(),
      "bulletList",
    ],
    [
      "Numbered list",
      ListOrdered,
      () => editor.chain().focus().toggleOrderedList().run(),
      "orderedList",
    ],
    [
      "Checklist",
      ListTodo,
      () => editor.chain().focus().toggleTaskList().run(),
      "taskList",
    ],
  ] as const;
  return (
    <div className="toolbar row" role="group" aria-label="Text formatting">
      {bar.slice(0, keyboard ? 2 : compact ? 4 : 7).map(([label, icon, run, mark]) => (
        <IconButton
          key={label}
          label={label}
          icon={icon}
          onPointerDown={(e) => e.preventDefault()}
          onClick={run}
          aria-pressed={editor.isActive(mark)}
        />
      ))}
      {!keyboard && <IconButton label="Insert link" icon={Link2} onClick={link} />}
      {!compact && !keyboard && (
        <>
          <label className="field small">
            Text
            <input
              aria-label="Text color"
              type="color"
              defaultValue="#34715e"
              onChange={(e) =>
                editor.chain().focus().setColor(e.target.value).run()
              }
            />
          </label>
          <label className="field small">
            Highlight
            <input
              aria-label="Highlight color"
              type="color"
              defaultValue="#e7bd72"
              onChange={(e) =>
                editor
                  .chain()
                  .focus()
                  .toggleHighlight({ color: e.target.value })
                  .run()
              }
            />
          </label>
        </>
      )}
    </div>
  );
}
function KeyboardFormatting({ editor }: { editor: TipEditor }) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const sync = () => {
      const bottom = viewport
        ? Math.max(0, document.documentElement.clientHeight - viewport.height - viewport.offsetTop)
        : 0;
      document.documentElement.style.setProperty("--keyboard-inset", bottom + "px");
    };
    sync();
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      document.documentElement.style.removeProperty("--keyboard-inset");
    };
  }, []);
  return createPortal(
    <div className="keyboard-formatting no-print" aria-label="Quick formatting">
      <Tools editor={editor} keyboard link={() => {}} />
    </div>,
    document.body,
  );
}

export default function EntryRoute({ settings }: { settings: Settings }) {
  const { id } = useParams();
  const entry = useLiveQuery(async () => {
    if (!id) return null;
    const existing = await db.entries.get(id);
    if (existing) return existing;
    const aliases = (await db.sync.get("day-aliases"))?.conflicts ?? [];
    const target = aliases
      .find((alias) => alias.startsWith(id + ":"))
      ?.split(":")[1];
    return target ? ((await db.entries.get(target)) ?? null) : null;
  }, [id]);
  const nav = useNavigate();
  if (entry === undefined)
    return (
      <div className="page">
        <div className="skeleton" aria-label="Opening entry" />
      </div>
    );
  if (!entry || entry.deletedAt)
    return (
      <div className="page stack">
        <h1>Entry unavailable</h1>
        <Button onClick={() => void nav("/timeline")}>Open timeline</Button>
      </div>
    );
  return <Editor key={entry.id} initial={entry} settings={settings} />;
}
function Editor({
  initial,
  settings,
  stored = true,
}: {
  initial: Entry;
  settings: Settings;
  stored?: boolean;
}) {
  const [entry, setEntry] = useState(initial);
  const [saved, setSaved] = useState<
    "Ready to write" | "Saved" | "Saving…" | "Couldn’t save"
  >(stored ? "Saved" : "Ready to write");
  const persisted = useRef(stored);
  const started = useRef(stored);
  const draftBody = useRef(initial.plainText);
  const [overlay, setOverlay] = useState("");
  const [link, setLink] = useState("");
  const [label, setLabel] = useState("");
  const [lightbox, setLightbox] = useState<Attachment>();
  const [recording, setRecording] = useState(false);
  const [writingFocused, setWritingFocused] = useState(false);
  const [split, setSplit] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const counter = useRef(0);
  const failed = useRef<Partial<Entry>>({});
  const current = useRef(initial);
  const nav = useNavigate();
  const { focus, setFocus } = useUI();
  useEffect(() => {
    localStorage.setItem(lastEntryDateKey, initial.date);
  }, [initial.date]);
  const neighbors = useLiveQuery(
    () => Promise.all([
      db.entries.where("date").below(initial.date).reverse()
        .filter((value) => !value.deletedAt).first(),
      db.entries.where("date").above(initial.date)
        .filter((value) => !value.deletedAt).first(),
    ]),
    [initial.date],
  );
  function openPage(path: string) {
    const save = started.current && Object.keys(failed.current).length
      ? saveEntry(current.current, failed.current)
      : flushEntries();
    void save
      .then(() => nav(path))
      .catch(() => notify("Couldn’t save your changes. Retry saving before leaving."));
  }
  function revealDetails(target: string) {
    if (details.current) details.current.open = true;
    document.getElementById(target)?.scrollIntoView({ block: "nearest" });
  }
  function pickFiles(photos: boolean) {
    const input = fileInput.current;
    if (!input) return;
    input.accept = photos ? "image/*" : "";
    input.value = "";
    input.click();
  }
  const tags = useLiveQuery(() => db.tags.toArray(), [], []);
  const people = useLiveQuery(() => db.people.toArray(), [], []);
  const attachments = useLiveQuery(
    () => db.attachments.where("entryId").equals(initial.id).sortBy("order"),
    [initial.id],
    [],
  );
  const recent = useLiveQuery(
    () =>
      db.entries
        .orderBy("[date+time]")
        .reverse()
        .filter((value) => !value.deletedAt)
        .limit(16)
        .toArray(),
    [],
    [],
  );
  function change(patch: Partial<Entry>) {
    current.current = { ...current.current, ...patch };
    setEntry(current.current);
    failed.current = { ...failed.current, ...patch };
    if (!started.current && !current.current.plainText.trim()) return;
    if (!started.current && current.current.plainText === draftBody.current)
      return;
    started.current = true;
    const attempt = ++counter.current;
    setSaved("Saving…");
    void saveEntry(current.current, failed.current)
      .then(() => {
        persisted.current = true;
        if (attempt === counter.current) {
          failed.current = {};
          setSaved("Saved");
        }
      })
      .catch(() => {
        if (attempt === counter.current) setSaved("Couldn’t save");
      });
  }
  const editor = useEditor({
    extensions,
    content: initial.contentJSON,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        "aria-label": "Journal text",
        role: "textbox",
        "aria-multiline": "true",
        "data-placeholder": "Start writing…",
      },
    },
    onFocus: () => setWritingFocused(true),
    onBlur: () => setWritingFocused(false),
    onUpdate: ({ editor }) => {
      change({
        title: titleInput.current?.value.replace(/[\r\n]+/g, " ") ?? current.current.title,
        contentJSON: editor.getJSON(),
        plainText: editor.getText(),
      });
      if (settings.typewriter) {
        const selection = window.getSelection();
        selection?.anchorNode?.parentElement?.scrollIntoView({
          block: "center",
          behavior: "instant",
        });
      }
    },
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (Object.keys(failed.current).length && started.current)
          void saveEntry(current.current, failed.current)
            .then(() => setSaved("Saved"))
            .catch(() => setSaved("Couldn’t save"));
      }
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        void nav(
          dayPath(
            moveDay(current.current.date, e.key === "ArrowLeft" ? -1 : 1),
          ),
        );
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [nav]);
  useEffect(
    () => () => {
      const value = recorder.current;
      if (value && value.state !== "inactive") {
        value.onstop = null;
        value.stream.getTracks().forEach((track) => track.stop());
      }
      setFocus(false);
    },
    [setFocus],
  );
  function add(files: File[]) {
    if (files.length)
      void flushEntries()
        .then(() => {
          if (!persisted.current) {
            notify("Write something before adding an attachment");
            return;
          }
          return attachFiles(current.current, files).then(() =>
            notify("Attachments added"),
          );
        })
        .catch(() => notify("Couldn’t save attachments", () => add(files)));
  }
  async function record() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      setRecording(false);
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream);
      recorder.current = media;
      const pieces: Blob[] = [];
      media.ondataavailable = (e) => pieces.push(e.data);
      media.onstop = () => {
        media.stream.getTracks().forEach((track) => track.stop());
        add([
          new File(
            pieces,
            media.mimeType.includes("mp4") ? "Recording.m4a" : "Recording.webm",
            { type: media.mimeType },
          ),
        ]);
      };
      media.start();
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      notify("Microphone access is unavailable", () => void record());
    }
  }
  async function share() {
    try {
      const text = [entry.title, displayDate(entry.date), entry.plainText]
        .filter(Boolean)
        .join("\n\n");
      if (navigator.share) {
        await navigator.share({ title: entry.title || "Journal entry", text });
        return;
      }
      await download(
        new Blob([text], { type: "text/plain" }),
        entry.date + ".txt",
      );
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        notify("Couldn’t share this entry", () => void share());
    }
  }
  function locate() {
    if (!navigator.geolocation) {
      notify("Location is unavailable");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude: lat, longitude: lng } = position.coords;
        change({
          location: {
            name: current.current.location?.name || "Current location",
            lat,
            lng,
          },
        });
        if (settings.integrations.includes("places"))
          void fetch(
            "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=" +
              lat +
              "&lon=" +
              lng,
          )
            .then((r) => {
              if (!r.ok) throw Error();
              return r.json() as Promise<{
                display_name?: string;
                address?: { country?: string };
              }>;
            })
            .then((r) => {
              if (current.current.location?.lat === lat && r.display_name)
                change({
                  location: {
                    name: r.display_name,
                    country: r.address?.country,
                    lat,
                    lng,
                  },
                });
            })
            .catch(() =>
              notify("Coordinates saved. Place name lookup is unavailable."),
            );
      },
      () => notify("Location permission was unavailable", locate),
      { timeout: 10000 },
    );
  }
  async function reorder(index: number, offset: number) {
    const a = attachments[index],
      b = attachments[index + offset];
    if (!a || !b) return;
    try {
      await db.transaction("rw", db.attachments, async () => {
        await db.attachments.update(a.id, { order: b.order });
        await db.attachments.update(b.id, { order: a.order });
      });
    } catch {
      notify("Couldn’t reorder attachments", () => void reorder(index, offset));
    }
  }
  return (
    <section
      className={"page entry-page " + (split ? "split-view" : "")}
      style={
        {
          "--writing-font": settings.font,
          "--writing-size": settings.size + "px",
          "--writing-spacing": settings.spacing,
          "--writing-width": settings.width + "ch",
        } as CSSProperties
      }
    >
      {split && (
        <aside className="card stack">
          <h2>Recent entries</h2>
          {recent.map((value) => (
            <Button
              key={value.id}
              onClick={() => void nav("/entry/" + value.id)}
            >
              {value.title || displayDate(value.date)}
            </Button>
          ))}
        </aside>
      )}
      <article
        className="editor stack"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            add([...e.dataTransfer.files]);
          }
        }}
        onPaste={(e) => {
          if (e.clipboardData.files.length) {
            e.preventDefault();
            add([...e.clipboardData.files]);
          }
        }}
      >
        <header className="entry-header no-print">
          <IconButton icon={ArrowLeft} label="Back to calendar"
            onClick={() => openPage("/calendar?date=" + entry.date)} />
          <time dateTime={entry.date}>{displayDate(entry.date)}</time>
          <div className="row entry-navigation">
            <IconButton icon={ChevronLeft} label="Previous entry" disabled={!neighbors?.[0]}
              onClick={() => neighbors?.[0] && openPage(dayPath(neighbors[0].date))} />
            <IconButton icon={ChevronRight} label="Next entry" disabled={!neighbors?.[1]}
              onClick={() => neighbors?.[1] && openPage(dayPath(neighbors[1].date))} />
          </div>
        </header>
        <div className="entry-tools row spread no-print">
          <div className="row">
            <span className="badge" role="status">
              {saved === "Saved" && <Check size={14} />} {saved}
            </span>
            {saved === "Couldn’t save" && (
              <Button onClick={() => change({})}>Retry save</Button>
            )}
            <span className="muted small">
              {wordCount(entry.plainText)} words
            </span>
          </div>
          <div className="row">
            <IconButton icon={Paperclip} label="Add attachment"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pickFiles(false)} />
            <IconButton
              icon={Star}
              label="Favorite entry"
              aria-pressed={!!entry.favorite}
              onClick={() => change({ favorite: !entry.favorite })}
            />
            <IconButton
              icon={Maximize}
              label="Focus mode"
              aria-pressed={focus}
              onClick={() => setFocus(!focus)}
            />
            <Button
              className="desktop-only"
              variant="ghost"
              aria-pressed={split}
              onClick={() => setSplit(!split)}
            >
              Split view
            </Button>
            <IconButton
              icon={Share2}
              label="Share entry"
              onClick={() => void share()}
            />
          </div>
        </div>
        <textarea
          className="editor-title"
          rows={1}
          aria-label="Entry title"
          placeholder="Untitled entry"
          ref={titleInput}
          defaultValue={initial.title}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editor?.commands.focus();
            }
          }}
          onInput={(e) =>
            change({ title: e.currentTarget.value.replace(/[\r\n]+/g, " ") })
          }
        />
        <div className={"writing" + (writingFocused ? " writing-focused" : "")}>
          {editor && (
            <>
              <EditorContent editor={editor} />
              <BubbleMenu editor={editor}>
                <Tools
                  editor={editor}
                  compact
                  link={() => setOverlay("link")}
                />
              </BubbleMenu>
              <div className="inline-formatting">
                <Tools editor={editor} link={() => setOverlay("link")} />
              </div>
              {writingFocused && <KeyboardFormatting editor={editor} />}
            </>
          )}
        </div>
        <div className="card stack no-print editor-extras">
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onInput={(e) => add(Array.from(e.currentTarget.files ?? []))}
          />
          {recording && <p role="status">Recording audio…</p>}
          <div className="media-grid">
            {attachments.map((file, i) => (
              <div className="card stack media-tile" key={file.id}>
                <Button className="entry-media-preview" onClick={() => setLightbox(file)}>
                  {/^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(file.type) ? (
                    <AttachmentMedia file={file} />
                  ) : (
                    file.name
                  )}
                </Button>
                <div className="row">
                  <IconButton
                    icon={ChevronUp}
                    label="Move attachment earlier"
                    disabled={i === 0}
                    onClick={() => void reorder(i, -1)}
                  />
                  <IconButton
                    icon={ChevronDown}
                    label="Move attachment later"
                    disabled={i === attachments.length - 1}
                    onClick={() => void reorder(i, 1)}
                  />
                  <IconButton
                    icon={Trash2}
                    label="Remove attachment"
                    onClick={() => setOverlay("file:" + file.id)}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="entry-actions no-print" role="group" aria-label="Entry actions">
          <Button variant="ghost" onPointerDown={(event) => event.preventDefault()} onClick={() => pickFiles(true)}><ImagePlus /> Photo</Button>
          <Button variant="ghost" onClick={() => revealDetails("entry-tags")}><TagIcon /> Tags</Button>
          <Button variant="ghost" onClick={() => revealDetails("entry-rating")}><Star /> Rating</Button>
          <Button variant="ghost" aria-pressed={recording} onClick={() => void record()}>
            <Mic /> {recording ? "Stop audio" : "Audio"}
          </Button>
          <Button variant="ghost" onPointerDown={(event) => event.preventDefault()} onClick={() => pickFiles(false)}><Paperclip /> File</Button>
          <Button variant="ghost" onClick={() => revealDetails("entry-place")}><MapPin /> Location</Button>
        </div>
        <details ref={details} className="card editor-extras">
          <summary>Details</summary>
          <div className="stack editor-detail-fields">
            <div className="row mood-row" id="entry-rating">
              <span>Mood</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <IconButton
                  key={n}
                  icon={Star}
                  label={"Rate mood " + n + " of 5"}
                  aria-pressed={n <= (entry.rating ?? 0)}
                  onClick={() =>
                    change({ rating: entry.rating === n ? undefined : n })
                  }
                />
              ))}
            </div>
            <div className="row" id="entry-tags">
              <span>Tags</span>
              {tags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  className="chip"
                  aria-pressed={entry.tagIds.includes(tag.id)}
                  style={{ borderColor: tag.color }}
                  onClick={() =>
                    change({
                      tagIds: entry.tagIds.includes(tag.id)
                        ? entry.tagIds.filter((id) => id !== tag.id)
                        : [...entry.tagIds, tag.id],
                    })
                  }
                >
                  {tag.name}
                </button>
              ))}
              <Button
                variant="ghost"
                onClick={() => {
                  setLabel("");
                  setOverlay("tag");
                }}
              >
                Add tag
              </Button>
            </div>
            {tags
              .filter((t) => t.type !== "tag" && entry.tagIds.includes(t.id))
              .map((t) => (
                <Input
                  key={t.id}
                  label={t.name}
                  type="number"
                  min={t.type === "stars" ? 1 : undefined}
                  max={t.type === "stars" ? 5 : undefined}
                  value={entry.trackerValues[t.id] ?? ""}
                  onChange={(e) => {
                    const values = { ...entry.trackerValues };
                    if (e.target.value === "") delete values[t.id];
                    else values[t.id] = Number(e.target.value);
                    change({ trackerValues: values });
                  }}
                />
              ))}
            <div className="row">
              <span>People</span>
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className="chip"
                  aria-pressed={entry.personIds.includes(person.id)}
                  onClick={() =>
                    change({
                      personIds: entry.personIds.includes(person.id)
                        ? entry.personIds.filter((id) => id !== person.id)
                        : [...entry.personIds, person.id],
                    })
                  }
                >
                  {person.name}
                </button>
              ))}
              <Button
                variant="ghost"
                onClick={() => {
                  setLabel("");
                  setOverlay("person");
                }}
              >
                Add person
              </Button>
            </div>
            <Input
              id="entry-place"
              label="Place"
              value={entry.location?.name ?? ""}
              onChange={(e) =>
                change({
                  location: { ...entry.location, name: e.target.value },
                })
              }
            />
            <Button onClick={locate}>
              <MapPin />
              Use my location
            </Button>
            <Button onClick={() => setOverlay("drawing")}><PenLine /> Draw attachment</Button>
            <EntryContext
              entry={entry}
              settings={settings}
              save={(weather) => change({ weather })}
              add={add}
            />
          </div>
        </details>
      </article>
      {lightbox && (
        <Modal
          title={lightbox.name}
          description="Attachment"
          close={() => setLightbox(undefined)}
        >
          <AttachmentMedia file={lightbox} large />
        </Modal>
      )}
      {overlay === "drawing" && (
        <Drawing close={() => setOverlay("")} add={(file) => add([file])} />
      )}
      {overlay === "link" && (
        <Modal
          title="Insert link"
          description="Link to a website or another entry."
          close={() => setOverlay("")}
        >
          <Input
            label="Website URL"
            type="text"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <Select
            label="Or choose an entry"
            value={link.startsWith("/entry/") ? link : ""}
            onChange={(e) => setLink(e.target.value)}
          >
            <option value="">Select entry</option>
            {recent
              .filter((e) => e.id !== entry.id)
              .map((e) => (
                <option key={e.id} value={"/entry/" + e.id}>
                  {e.title || displayDate(e.date)}
                </option>
              ))}
          </Select>
          <Button
            variant="primary"
            disabled={!/^https?:\/\/|^\/entry\/[\w-]+$/i.test(link)}
            onClick={() => {
              if (editor?.state.selection.empty)
                editor
                  .chain()
                  .focus()
                  .insertContent({
                    type: "text",
                    text: link,
                    marks: [{ type: "link", attrs: { href: link } }],
                  })
                  .run();
              else editor?.chain().focus().setLink({ href: link }).run();
              setOverlay("");
              setLink("");
            }}
          >
            Insert link
          </Button>
        </Modal>
      )}
      {(overlay === "tag" || overlay === "person") && (
        <Modal
          title={overlay === "tag" ? "Add tag" : "Add person"}
          description="Give it a name to use it in this entry."
          close={() => setOverlay("")}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (!label.trim()) return;
              const id = crypto.randomUUID();
              const name = label.trim();
              const isTag = overlay === "tag";
              void (
                isTag
                  ? db.tags.add({ id, name, color: "#648777", type: "tag" })
                  : db.people.add({ id, name })
              )
                .then(() => {
                  change(
                    isTag
                      ? { tagIds: [...current.current.tagIds, id] }
                      : { personIds: [...current.current.personIds, id] },
                  );
                  setOverlay("");
                })
                .catch(() => notify("Couldn’t add the label"));
            }}
          >
            <Input
              label="Name"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
            />
            <Button type="submit" variant="primary">
              Add
            </Button>
          </form>
        </Modal>
      )}
      {overlay.startsWith("file:") && (
        <Modal
          title="Remove attachment?"
          description="This removes the file from this entry."
          close={() => setOverlay("")}
        >
          <Button
            variant="danger"
            onClick={() =>
              void db.attachments
                .delete(overlay.slice(5))
                .then(() => {
                  setOverlay("");
                  notify("Attachment removed");
                })
                .catch(() => notify("Couldn’t remove the attachment"))
            }
          >
            Remove attachment
          </Button>
        </Modal>
      )}
    </section>
  );
}
