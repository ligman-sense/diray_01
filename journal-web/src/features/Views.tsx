import { useLiveQuery } from "dexie-react-hooks";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  History,
  Images,
  Plus,
  Search as SearchIcon,
  Star,
  Trash2,
} from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { db, purge, saveEntry } from "../data/db";
import {
  dateObject,
  localDate,
  moveDay,
  wordCount,
  type Attachment,
  type Entry,
  type Settings,
  type Tag,
} from "../data/types";
import { notify } from "../data/ui";
import {
  Button,
  Check,
  Empty,
  IconButton,
  Input,
  Modal,
  Select,
} from "../design/ui";
import { AttachmentMedia } from "./Editor";
import { createIndex, searchEntries, statistics } from "./queries";
export function useEntries() {
  return useLiveQuery(
    () =>
      db.entries
        .orderBy("[date+time]")
        .reverse()
        .filter((entry) => !entry.deletedAt)
        .toArray(),
    [],
    [],
  );
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="row spread">
      <div className="stack">
        <h1 className="page-title">{title}</h1>
        {description && <p className="muted page-lead">{description}</p>}
      </div>
      {action}
    </header>
  );
}
export function EntryCard({
  entry,
  tags = [],
  settings,
}: {
  entry: Entry;
  tags?: Tag[];
  settings?: Settings;
}) {
  const [start, setStart] = useState<number>();
  const image = useLiveQuery(
    () =>
      db.attachments
        .where("entryId")
        .equals(entry.id)
        .filter((file) => /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))
        .first(),
    [entry.id],
  );
  const favorite = () =>
    void saveEntry(entry, { favorite: !entry.favorite }).catch(() =>
      notify("Couldn’t update favorite", favorite),
    );
  const remove = () =>
    void saveEntry(entry, { deletedAt: Date.now() })
      .then(() =>
        notify(
          "Entry moved to trash",
          () =>
            void saveEntry(entry, { deletedAt: undefined }).catch(() =>
              notify("Couldn’t restore entry"),
            ),
          "Undo",
        ),
      )
      .catch(() => notify("Couldn’t move entry to trash", remove));
  return (
    <article
      className="card entry-card"
      onTouchStart={(e) => setStart(e.touches[0]?.clientX)}
      onTouchEnd={(e) => {
        const end = e.changedTouches[0]?.clientX;
        if (start === undefined || end === undefined) return;
        if (end - start > 90) favorite();
        if (end - start < -90) remove();
        setStart(undefined);
      }}
    >
      <Link to={"/entry/" + entry.id} className="stack">
        <span className="eyebrow">
          {settings?.dateFormat && settings.dateFormat !== "iso"
            ? dateObject(entry.date).toLocaleDateString(undefined, {
                dateStyle: settings.dateFormat === "long" ? "medium" : "short",
              })
            : entry.date}{" "}
          ·{" "}
          {settings?.clock24 === false
            ? new Date(entry.date + "T" + entry.time).toLocaleTimeString(
                undefined,
                { hour: "numeric", minute: "2-digit", hour12: true },
              )
            : entry.time}
        </span>
        <h3 className="entry-title">{entry.title || "Untitled entry"}</h3>
        {entry.plainText && (
          <p className="entry-preview muted small">{entry.plainText}</p>
        )}
        {tags.some((tag) => entry.tagIds.includes(tag.id)) && (
          <div className="row">
            {tags
              .filter((tag) => entry.tagIds.includes(tag.id))
              .map((tag) => (
                <span
                  className="chip"
                  style={{ borderLeft: "3px solid " + tag.color }}
                  key={tag.id}
                >
                  {tag.name}
                </span>
              ))}
          </div>
        )}
      </Link>
      <div className="entry-actions stack">
        {image && (
          <Link to={"/entry/" + entry.id} aria-label="Open entry photo">
            <AttachmentMedia file={image} />
          </Link>
        )}
        <div className="row">
          <IconButton
            label="Favorite entry"
            icon={Star}
            aria-pressed={!!entry.favorite}
            onClick={favorite}
          />
          <IconButton
            label="Move entry to trash"
            icon={Trash2}
            onClick={remove}
          />
        </div>
      </div>
    </article>
  );
}
function EntryList({
  entries,
  tags,
  settings,
}: {
  entries: Entry[];
  tags?: Tag[];
  settings?: Settings;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: entries.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 175,
    overscan: 4,
    getItemKey: (i) => entries[i].id,
  });
  return (
    <div className="scroll-list" ref={scroll} aria-label="Entries" tabIndex={0}>
      <div className="virtual-space" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtual.measureElement}
            className="virtual-row"
            style={{ transform: "translateY(" + item.start + "px)" }}
          >
            {(item.index === 0 ||
              entries[item.index - 1].date.slice(0, 7) !==
                entries[item.index].date.slice(0, 7)) && (
              <h2 className="month-divider">
                {dateObject(entries[item.index].date).toLocaleDateString(
                  undefined,
                  { month: "long", year: "numeric" },
                )}
              </h2>
            )}
            <EntryCard
              entry={entries[item.index]}
              tags={tags}
              settings={settings}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
export function Today({ settings }: { settings: Settings }) {
  const entries = useEntries();
  const today = localDate();
  const day = entries.filter((entry) => entry.date === today);
  const count = day.reduce((sum, entry) => sum + wordCount(entry.plainText), 0);
  const nav = useNavigate();
  return (
    <section className="page stack">
      <div className="hero">
        <div className="stack">
          <p className="eyebrow">
            {new Intl.DateTimeFormat("en", {
              weekday: "long",
              month: "long",
              day: "numeric",
            }).format(new Date())}
          </p>
          <h1 className="page-title">A moment for yourself.</h1>
          <p className="muted">
            Make a little space for whatever is on your mind today.
          </p>
          <Button variant="primary" onClick={() => void nav("/new")}>
            <Plus />
            Write an entry
          </Button>
        </div>
        <svg
          className="hero-art"
          viewBox="0 0 220 170"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="122" cy="82" r="59" stroke="currentColor" opacity=".25" />
          <circle cx="122" cy="82" r="72" stroke="currentColor" opacity=".13" />
          <path
            d="M37 53c27-10 53-7 74 9 21-16 47-19 74-9v75c-27-10-53-7-74 9-21-16-47-19-74-9zM111 62v75M53 73c14-3 29 0 41 7m-41 11c14-3 29 0 41 7m36-18c12-7 27-10 41-7m-41 25c12-7 27-10 41-7"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="grid-cards">
        <section className="card stack">
          <div className="row spread">
            <h2>Writing goal</h2>
            <span className="badge">
              {count} / {settings.goal} words
            </span>
          </div>
          <progress
            aria-label="Daily word goal"
            max={settings.goal}
            value={Math.min(settings.goal, count)}
            style={{ width: "100%" }}
          />
        </section>
        <section className="card stack">
          <h2>Writing streak</h2>
          <span className="metric">{statistics(entries).current} days</span>
        </section>
      </div>
      <div className="row spread">
        <h2>Today’s entries</h2>
        <Link to="/timeline">View timeline</Link>
      </div>
      {day.length ? (
        day.map((entry) => (
          <EntryCard key={entry.id} entry={entry} settings={settings} />
        ))
      ) : (
        <Empty
          icon={BookOpen}
          title="A fresh page"
          description="Give the day a few words, a photo, or a thought you want to keep."
        />
      )}
      <div className="row">
        <Link className="button secondary" to="/map">
          Map
        </Link>
        <Link className="button secondary" to="/gallery">
          Gallery
        </Link>
        <Link className="button secondary" to="/memories">
          On this day
        </Link>
        <Link className="button secondary" to="/stats">
          Stats
        </Link>
      </div>
    </section>
  );
}
export function Calendar({ settings }: { settings: Settings }) {
  const entries = useEntries();
  const [selected, setSelected] = useState(localDate);
  const [start, setStart] = useState<number>();
  const nav = useNavigate();
  const month = dateObject(selected.slice(0, 7) + "-01");
  const offset = (month.getDay() + (settings.monday ? 6 : 0)) % 7;
  const count = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const indexed = useMemo(
    () => new Set(entries.map((entry) => entry.date)),
    [entries],
  );
  const day = entries.filter((entry) => entry.date === selected);
  const adjust = (delta: number) =>
    setSelected(
      localDate(new Date(month.getFullYear(), month.getMonth() + delta, 1)),
    );
  const weekdays = settings.monday
    ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <section className="page stack">
      <Heading
        title="Calendar"
        description="Return to a day, or write something new."
        action={<Button onClick={() => setSelected(localDate())}>Today</Button>}
      />
      <div className="calendar-split">
        <div
          className="card stack"
          onTouchStart={(e) => setStart(e.touches[0]?.clientX)}
          onTouchEnd={(e) => {
            const end = e.changedTouches[0]?.clientX;
            if (
              start !== undefined &&
              end !== undefined &&
              Math.abs(end - start) > 65
            )
              adjust(end < start ? 1 : -1);
            setStart(undefined);
          }}
        >
          <div className="row spread">
            <IconButton
              icon={ChevronLeft}
              label="Previous month"
              onClick={() => adjust(-1)}
            />
            <h2>
              {month.toLocaleDateString("en", {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <IconButton
              icon={ChevronRight}
              label="Next month"
              onClick={() => adjust(1)}
            />
          </div>
          <Input
            type="month"
            label="Jump to month"
            value={selected.slice(0, 7)}
            onChange={(e) => {
              if (/^\d{4}-\d\d$/.test(e.target.value))
                setSelected(e.target.value + "-01");
            }}
          />
          <div className="cal-grid">
            {weekdays.map((d) => (
              <span className="muted small" key={d}>
                {d}
              </span>
            ))}
            {Array.from({ length: offset + count }, (_, i) =>
              i < offset ? null : moveDay(localDate(month), i - offset),
            ).map((v, i) =>
              typeof v === "string" ? (
                <Button
                  key={v}
                  variant="ghost"
                  className={
                    (indexed.has(v) ? "has-entries " : "") +
                    (v === localDate() ? "today-cell" : "")
                  }
                  aria-label={v + (indexed.has(v) ? ", has entries" : "")}
                  aria-pressed={v === selected}
                  onClick={() => {
                    setSelected(v);
                    if (!indexed.has(v)) void nav("/new?date=" + v);
                  }}
                >
                  {Number(v.slice(-2))}
                  {indexed.has(v) && <span className="date-dot" />}
                </Button>
              ) : (
                <span key={i} />
              ),
            )}
          </div>
        </div>
        <div className="stack">
          <div className="row spread">
            <h2>
              {dateObject(selected).toLocaleDateString("en", {
                month: "short",
                day: "numeric",
              })}
            </h2>
            <Link className="button secondary" to={"/new?date=" + selected}>
              <Plus />
              New entry
            </Link>
          </div>
          {day.length ? (
            day.map((entry) => (
              <EntryCard entry={entry} settings={settings} key={entry.id} />
            ))
          ) : (
            <Empty
              icon={CalendarDays}
              title="No entries"
              description="There’s room for whatever you want to remember."
            />
          )}
        </div>
      </div>
    </section>
  );
}
export function Timeline({
  search = false,
  settings,
}: {
  search?: boolean;
  settings?: Settings;
}) {
  const entries = useEntries();
  const tags = useLiveQuery(() => db.tags.toArray(), [], []);
  const people = useLiveQuery(() => db.people.toArray(), [], []);
  const attachmentIds = useLiveQuery(
    () => db.attachments.orderBy("entryId").uniqueKeys(),
    [],
    [],
  );
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    tag: "",
    person: "",
    rating: 0,
    media: false,
    onlyFavorites: false,
  });
  const [expand, setExpand] = useState(false);
  const index = useMemo(
    () => createIndex(entries, tags, people),
    [entries, tags, people],
  );
  const result = useMemo(
    () => searchEntries(index, entries, query, filters, new Set(attachmentIds)),
    [index, entries, query, filters, attachmentIds],
  );
  return (
    <section className="page stack">
      <Heading
        title={search ? "Search" : "Timeline"}
        description={
          search
            ? "Find words, people, and moments."
            : "Your entries, most recent first."
        }
        action={
          <Button onClick={() => setExpand(!expand)} aria-expanded={expand}>
            Filters
          </Button>
        }
      />
      {search && (
        <Input
          type="search"
          label="Search journal"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {expand && (
        <div className="card stack">
          <div className="grid-cards">
            <Input
              label="From"
              type="date"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
            <Input
              label="To"
              type="date"
              value={filters.to}
              onChange={(e) => setFilters({ ...filters, to: e.target.value })}
            />
            <Select
              label="Tag"
              value={filters.tag}
              onChange={(e) => setFilters({ ...filters, tag: e.target.value })}
            >
              <option value="">All tags</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select
              label="Person"
              value={filters.person}
              onChange={(e) =>
                setFilters({ ...filters, person: e.target.value })
              }
            >
              <option value="">All people</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              label="Mood"
              value={filters.rating}
              onChange={(e) =>
                setFilters({ ...filters, rating: +e.target.value })
              }
            >
              <option value="0">Any rating</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </div>
          <div className="row">
            <Check
              label="Has attachment"
              checked={filters.media}
              onChange={(e) =>
                setFilters({ ...filters, media: e.target.checked })
              }
            />
            <Check
              label="Favorites only"
              checked={filters.onlyFavorites}
              onChange={(e) =>
                setFilters({ ...filters, onlyFavorites: e.target.checked })
              }
            />
          </div>
        </div>
      )}
      <p className="muted small" role="status">
        {result.length} {result.length === 1 ? "entry" : "entries"}
      </p>
      {result.length ? (
        <EntryList entries={result} tags={tags} settings={settings} />
      ) : (
        <Empty
          icon={search ? SearchIcon : BookOpen}
          title={search ? "No matching entries" : "No entries to show"}
          description={
            search
              ? "Try a different word or clear a filter."
              : "Entries you write will appear here."
          }
        >
          <Link className="button primary" to="/new">
            Write an entry
          </Link>
        </Empty>
      )}
    </section>
  );
}
export function Memories() {
  const today = localDate();
  const entries = useEntries().filter(
    (e) =>
      e.date < today &&
      e.date.slice(5) === today.slice(5) &&
      e.date.slice(0, 4) !== today.slice(0, 4),
  );
  return (
    <section className="page stack">
      <Heading
        title="On this day"
        description="A small window into the same date in years past."
      />
      {entries.length ? (
        <EntryList entries={entries} />
      ) : (
        <Empty
          icon={History}
          title="No memories for this date"
          description="As your journal grows, earlier entries from this date will appear here."
        />
      )}
    </section>
  );
}
export function Gallery() {
  const [filter, setFilter] = useState("");
  const [item, setItem] = useState<Attachment>();
  const [limit, setLimit] = useState(60);
  const files = useLiveQuery(
    () =>
      db.transaction("r", db.entries, db.attachments, async () => {
        const entries = new Set(
          await db.entries.filter((e) => !e.deletedAt).primaryKeys(),
        );
        return db.attachments
          .filter(
            (f) =>
              entries.has(f.entryId) && (!filter || f.type.startsWith(filter)),
          )
          .limit(limit + 1)
          .toArray();
      }),
    [filter, limit],
    [],
  );
  return (
    <section className="page stack">
      <Heading
        title="Gallery"
        description="Photos, recordings, drawings, and files from your entries."
      />
      <Select
        label="Attachment type"
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value);
          setLimit(60);
        }}
      >
        <option value="">All attachments</option>
        <option value="image/">Images</option>
        <option value="video/">Video</option>
        <option value="audio/">Audio</option>
        <option value="application/">Documents and files</option>
      </Select>
      {files.length ? (
        <>
          <div className="media-grid">
            {files.slice(0, limit).map((file) => (
              <div className="card stack media-tile" key={file.id}>
                <Button onClick={() => setItem(file)}>
                  {/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) ? (
                    <AttachmentMedia file={file} large />
                  ) : (
                    file.name
                  )}
                </Button>
              </div>
            ))}
          </div>
          {files.length > limit && (
            <Button onClick={() => setLimit(limit + 60)}>
              Show more attachments
            </Button>
          )}
        </>
      ) : (
        <Empty
          icon={Images}
          title="No attachments to show"
          description="Add a photo or recording to an entry to see it here."
        />
      )}
      {item && (
        <Modal
          title={item.name}
          description="Journal attachment"
          close={() => setItem(undefined)}
        >
          <AttachmentMedia file={item} large />
          <Link className="button secondary" to={"/entry/" + item.entryId}>
            Open entry
          </Link>
        </Modal>
      )}
    </section>
  );
}
export function Stats() {
  const entries = useEntries();
  const tags = useLiveQuery(() => db.tags.toArray(), [], []);
  const stat = useMemo(() => statistics(entries), [entries]);
  const today = localDate();
  const days = Array.from({ length: 365 }, (_, i) => moveDay(today, i - 364));
  const months = Array.from({ length: 12 }, (_, i) => {
    const now = new Date();
    return localDate(
      new Date(now.getFullYear(), now.getMonth() + i - 11, 1),
    ).slice(0, 7);
  });
  return (
    <section className="page stack">
      <Heading
        title="Stats"
        description="A view of how your writing has grown."
      />
      {!entries.length ? (
        <Empty
          icon={ChartNoAxesCombined}
          title="Your story is just starting"
          description="Write an entry to start seeing patterns."
        >
          <Link className="button primary" to="/new">
            Write an entry
          </Link>
        </Empty>
      ) : (
        <>
          <div className="grid-cards">
            {[
              ["Entries", entries.length],
              ["Words", stat.words],
              ["Current streak", stat.current + " days"],
              ["Longest streak", stat.longest + " days"],
              [
                "Average mood",
                stat.mood ? stat.mood.toFixed(1) + " / 5" : "Unrated",
              ],
            ].map(([label, value]) => (
              <div className="card stack" key={label}>
                <h2 className="small">{label}</h2>
                <span className="metric">{value}</span>
              </div>
            ))}
          </div>
          <div className="card stack">
            <h2>Entries per month</h2>
            <div className="chart">
              {months.map((m) => (
                <div
                  key={m}
                  title={m + ": " + (stat.months.get(m) ?? 0) + " entries"}
                >
                  <span className="small">{stat.months.get(m) ?? 0}</span>
                  <span
                    className="chart-bar"
                    style={{
                      height: Math.max(
                        3,
                        ((stat.months.get(m) ?? 0) * 90) /
                          Math.max(1, ...stat.months.values()),
                      ),
                    }}
                  />
                  <span className="small">{m.slice(5)}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card stack">
            <h2>Last 365 days</h2>
            <div className="heatmap" aria-label="Writing activity by day">
              {days.map((date) => (
                <span
                  key={date}
                  title={
                    date + ": " + (stat.dates.has(date) ? "written" : "empty")
                  }
                  className={stat.dates.has(date) ? "filled" : ""}
                />
              ))}
            </div>
          </div>
          <div className="card stack">
            <h2>Most used tags</h2>
            {tags
              .map((tag) => ({
                tag,
                count: entries.filter((e) => e.tagIds.includes(tag.id)).length,
              }))
              .filter((o) => o.count)
              .sort((a, b) => b.count - a.count)
              .slice(0, 12)
              .map(({ tag, count }) => (
                <div className="row spread" key={tag.id}>
                  <span
                    className="chip"
                    style={{ borderLeft: "3px solid " + tag.color }}
                  >
                    {tag.name}
                  </span>
                  <span>{count}</span>
                </div>
              ))}
            {tags
              .filter((t) => t.type !== "tag")
              .map((tag) => {
                const points = entries
                  .filter((e) => e.trackerValues[tag.id] !== undefined)
                  .slice(0, 30)
                  .reverse();
                return (
                  points.length > 0 && (
                    <section className="stack" key={tag.id}>
                      <h3>{tag.name}</h3>
                      <div className="chart">
                        {points.map((e) => (
                          <div key={e.id} title={e.date}>
                            <span className="small">
                              {e.trackerValues[tag.id]}
                            </span>
                            <span
                              className="chart-bar"
                              style={{
                                height: Math.max(
                                  3,
                                  (Math.abs(e.trackerValues[tag.id]) * 80) /
                                    Math.max(
                                      1,
                                      ...points.map((p) =>
                                        Math.abs(p.trackerValues[tag.id]),
                                      ),
                                    ),
                                ),
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )
                );
              })}
          </div>
        </>
      )}
    </section>
  );
}
export function Trash() {
  const entries = useLiveQuery(
    () => db.entries.orderBy("deletedAt").reverse().toArray(),
    [],
    [],
  );
  const [target, setTarget] = useState<Entry>();
  return (
    <section className="page stack">
      <Heading
        title="Recently deleted"
        description="Deleted entries can be restored for 30 days."
      />
      {entries.length ? (
        entries.map((entry) => (
          <div className="card row spread" key={entry.id}>
            <span>{entry.title || entry.date}</span>
            <div className="row">
              <Button
                onClick={() =>
                  void saveEntry(entry, { deletedAt: undefined })
                    .then(() => notify("Entry restored"))
                    .catch(() => notify("Couldn’t restore entry"))
                }
              >
                Restore
              </Button>
              <Button variant="danger" onClick={() => setTarget(entry)}>
                Delete permanently
              </Button>
            </div>
          </div>
        ))
      ) : (
        <Empty
          icon={Trash2}
          title="Trash is empty"
          description="Entries you remove will appear here."
        />
      )}
      {target && (
        <Modal
          title="Delete permanently?"
          description="This removes the entry and its attachments from this device."
          close={() => setTarget(undefined)}
        >
          <Button
            variant="danger"
            onClick={() =>
              void purge([target.id])
                .then(() => {
                  setTarget(undefined);
                  notify("Entry deleted");
                })
                .catch(() => notify("Couldn’t delete entry"))
            }
          >
            Delete permanently
          </Button>
        </Modal>
      )}
    </section>
  );
}
