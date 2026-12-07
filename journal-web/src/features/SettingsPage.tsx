import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Link, useNavigate } from "react-router-dom";
import { db, updateSettings } from "../data/db";
import {
  builtinTemplates,
  paragraph,
  type Settings,
  type Tag,
  type Template,
} from "../data/types";
import { notify } from "../data/ui";
import { Button, Check, Input, Modal, Select } from "../design/ui";
import { integrations } from "../integrations/providers";
import { accents } from "./Onboarding";
import { LockSettings, VaultSettings } from "./Privacy";
import { Heading } from "./Views";
const fonts = [
  "Lora Variable",
  "Inter Variable",
  "Georgia",
  "Times New Roman",
  "Palatino Linotype",
  "Book Antiqua",
  "Garamond",
  "Baskerville",
  "Cambria",
  "Constantia",
  "Century Schoolbook",
  "Arial",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Segoe UI",
  "Calibri",
  "Gill Sans",
  "Helvetica",
  "Courier New",
  "Consolas",
  "Menlo",
  "Monaco",
  "system-ui",
  "monospace",
];
export default function SettingsPage({ settings }: { settings: Settings }) {
  const [panel, setPanel] = useState("Appearance");
  const [shortcuts, setShortcuts] = useState(false);
  const tags = useLiveQuery(() => db.tags.toArray(), [], []);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const nav = useNavigate();
  const patch = (changes: Partial<Settings>) =>
    void updateSettings(changes).catch(() =>
      notify("Couldn’t save settings", () => patch(changes)),
    );
  async function request() {
    if (!("Notification" in window)) {
      notify("This browser does not support reminders");
      return;
    }
    try {
      if ((await Notification.requestPermission()) !== "granted")
        notify("Notifications are disabled in browser settings");
    } catch {
      notify("Notification permissions are unavailable");
    }
  }
  return (
    <section className="page settings-panel stack">
      <Heading
        title="Settings"
        description="Make the journal fit your routine."
      />
      <div
        className="row segmented"
        role="group"
        aria-label="Settings sections"
      >
        {["Appearance", "Writing", "Privacy", "Integrations", "Data"].map(
          (key) => (
            <Button
              key={key}
              variant="ghost"
              aria-pressed={panel === key}
              onClick={() => setPanel(key)}
            >
              {key}
            </Button>
          ),
        )}
      </div>
      {panel === "Appearance" && (
        <section className="card stack">
          <h2>Appearance</h2>
          <Select
            label="Theme"
            value={settings.theme}
            onChange={(e) =>
              patch({ theme: e.target.value as Settings["theme"] })
            }
          >
            <option value="system">Follow system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </Select>
          <Select
            label="Accent color"
            value={settings.accent}
            onChange={(e) => patch({ accent: e.target.value })}
          >
            {accents.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            label="Writing font"
            value={settings.font}
            onChange={(e) => patch({ font: e.target.value })}
          >
            {fonts.map((font) => (
              <option key={font}>{font}</option>
            ))}
          </Select>
          {(["size", "spacing", "width"] as const).map((key) => (
            <label className="field" key={key}>
              {key === "size"
                ? "Font size"
                : key === "spacing"
                  ? "Line spacing"
                  : "Editor width"}{" "}
              · {settings[key]}
              <input
                type="range"
                min={{ size: 14, spacing: 1.3, width: 45 }[key]}
                max={{ size: 32, spacing: 2.5, width: 85 }[key]}
                step={key === "spacing" ? 0.1 : 1}
                value={settings[key]}
                onChange={(e) => patch({ [key]: +e.target.value })}
              />
            </label>
          ))}
          <p
            className="input"
            style={{
              fontFamily: settings.font,
              fontSize: settings.size,
              lineHeight: settings.spacing,
            }}
          >
            The day was quiet enough to notice.
          </p>
        </section>
      )}
      {panel === "Writing" && (
        <>
          <section className="card stack">
            <h2>Writing preferences</h2>
            <Input
              label="Daily word goal"
              type="number"
              min={1}
              max={100000}
              value={settings.goal}
              onChange={(e) => {
                if (+e.target.value >= 1)
                  patch({ goal: Math.min(100000, +e.target.value) });
              }}
            />
            <Select
              label="Default template"
              value={settings.templateId}
              onChange={(e) => patch({ templateId: e.target.value })}
            >
              <option value="">Blank entry</option>
              {[...builtinTemplates, ...templates].map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
            <div className="row">
              <span>Default tags</span>
              {tags.map((tag) => (
                <Check
                  key={tag.id}
                  label={tag.name}
                  checked={settings.tagIds.includes(tag.id)}
                  onChange={(e) =>
                    patch({
                      tagIds: e.target.checked
                        ? [...settings.tagIds, tag.id]
                        : settings.tagIds.filter((id) => id !== tag.id),
                    })
                  }
                />
              ))}
            </div>
            <Check
              label="Start week on Monday"
              checked={settings.monday}
              onChange={(e) => patch({ monday: e.target.checked })}
            />
            <Select
              label="Date format"
              value={settings.dateFormat}
              onChange={(e) =>
                patch({ dateFormat: e.target.value as Settings["dateFormat"] })
              }
            >
              <option value="long">Long date</option>
              <option value="short">Short date</option>
              <option value="iso">ISO date</option>
            </Select>
            <Check
              label="Use 24-hour time"
              checked={settings.clock24}
              onChange={(e) => patch({ clock24: e.target.checked })}
            />
            <Check
              label="Keep the caret centered while writing"
              checked={settings.typewriter}
              onChange={(e) => patch({ typewriter: e.target.checked })}
            />
            <Button onClick={() => setShortcuts(true)}>
              Keyboard shortcuts
            </Button>
          </section>
          <Templates templates={templates} tags={tags} />
          <TagManager tags={tags} />
        </>
      )}
      {panel === "Privacy" && (
        <section className="card stack">
          <h2>Privacy</h2>
          <LockSettings
            delay={settings.lockDelay}
            onDelay={(lockDelay) => patch({ lockDelay })}
          />
          <Check
            label="Hide content when Journal goes into the background"
            checked={settings.privacyBlur}
            onChange={(e) => patch({ privacyBlur: e.target.checked })}
          />
          <VaultSettings />
          <p className="muted small">
            Browser and operating system previews can vary. Export supports
            password protected archives.
          </p>
        </section>
      )}
      {panel === "Integrations" && (
        <>
          <section className="card stack">
            <h2>Day context</h2>
            {[
              ...integrations,
              { id: "weather", label: "Open-Meteo weather" },
              { id: "places", label: "Look up place names" },
              { id: "photos", label: "Photos from a folder" },
            ].map((i) => (
              <Check
                key={i.id}
                label={i.label}
                checked={settings.integrations.includes(i.id)}
                onChange={(e) =>
                  patch({
                    integrations: e.target.checked
                      ? [...settings.integrations, i.id]
                      : settings.integrations.filter((id) => id !== i.id),
                  })
                }
              />
            ))}
            {settings.integrations.includes("calendar") && (
              <>
                <Input
                  label="Calendar subscription HTTPS URL"
                  type="url"
                  value={settings.icsUrl}
                  onChange={(e) => patch({ icsUrl: e.target.value })}
                />
                <Input
                  label="Import calendar file"
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      void file
                        .text()
                        .then((icsContent) => {
                          patch({ icsContent });
                          notify("Calendar imported");
                        })
                        .catch(() => notify("Couldn’t read calendar file"));
                  }}
                />
              </>
            )}
            {settings.integrations.includes("github") && (
              <Input
                label="GitHub username"
                value={settings.github}
                onChange={(e) => patch({ github: e.target.value })}
              />
            )}
            {settings.integrations.includes("lastfm") && (
              <>
                <Input
                  label="Last.fm username"
                  value={settings.lastfmUser}
                  onChange={(e) => patch({ lastfmUser: e.target.value })}
                />
                <Input
                  label="Last.fm API key"
                  type="password"
                  value={settings.lastfmKey}
                  onChange={(e) => patch({ lastfmKey: e.target.value })}
                />
              </>
            )}
          </section>
          <section className="card stack">
            <h2>Reminders</h2>
            <Input
              label="Daily reminder time"
              type="time"
              value={settings.reminder}
              onChange={(e) => patch({ reminder: e.target.value })}
            />
            <Check
              label="On this day notifications"
              checked={settings.memories}
              onChange={(e) => patch({ memories: e.target.checked })}
            />
            <Button onClick={() => void request()}>Enable notifications</Button>
            <p className="muted small">
              Journal checks for reminders while it is open. Browser
              notifications require permission.
            </p>
          </section>
        </>
      )}
      {panel === "Data" && (
        <section className="card stack">
          <h2>Journal data</h2>
          <div className="row">
            {[
              ["export", "Export and backup"],
              ["import", "Import and restore"],
              ["sync", "Sync"],
              ["trash", "Recently deleted"],
            ].map(([path, label]) => (
              <Link className="button secondary" key={path} to={"/" + path}>
                {label}
              </Link>
            ))}
          </div>
          <Button onClick={() => void nav("/demo")}>Add demo entries</Button>
        </section>
      )}
      {shortcuts && (
        <Modal
          title="Keyboard shortcuts"
          description="Use Control on Windows or Command on macOS."
          close={() => setShortcuts(false)}
        >
          <ul className="stack">
            <li>Ctrl/Cmd + K · Command palette</li>
            <li>Ctrl/Cmd + Shift + Enter · New entry</li>
            <li>Ctrl/Cmd + Shift + F · Search</li>
            <li>Ctrl/Cmd + S · Retry saving the entry</li>
            <li>
              Ctrl/Cmd + Alt + Left or Right · Write on the previous or next day
            </li>
          </ul>
        </Modal>
      )}
    </section>
  );
}
function Templates({
  templates,
  tags,
}: {
  templates: Template[];
  tags: Tag[];
}) {
  const [draft, setDraft] = useState<{
    id: string;
    title: string;
    body: string;
    tagIds: string[];
  }>();
  const [deleteId, setDeleteId] = useState("");
  return (
    <section className="card stack">
      <div className="row spread">
        <h2>Templates</h2>
        <Button
          onClick={() =>
            setDraft({
              id: crypto.randomUUID(),
              title: "",
              body: "",
              tagIds: [],
            })
          }
        >
          New template
        </Button>
      </div>
      {[...builtinTemplates, ...templates].map((t) => (
        <div className="row spread" key={t.id}>
          <span>{t.title}</span>
          <div className="row">
            <Link className="button secondary" to={"/new?template=" + t.id}>
              Use
            </Link>
            {templates.some((x) => x.id === t.id) && (
              <>
                <Button
                  onClick={() =>
                    setDraft({
                      id: t.id,
                      title: t.title,
                      body:
                        t.contentJSON.content
                          ?.map(
                            (n) =>
                              n.content?.map((x) => x.text ?? "").join("") ??
                              "",
                          )
                          .join("\n") ?? "",
                      tagIds: t.tagIds,
                    })
                  }
                >
                  Edit
                </Button>
                <Button variant="ghost" onClick={() => setDeleteId(t.id)}>
                  Delete
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
      {draft && (
        <Modal
          title="Journal template"
          description="Set a template title, starting text, and optional tags."
          close={() => setDraft(undefined)}
        >
          <Input
            label="Template name"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <label className="field">
            Starting text
            <textarea
              className="input"
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
          </label>
          <div className="row">
            {tags.map((t) => (
              <Check
                key={t.id}
                label={t.name}
                checked={draft.tagIds.includes(t.id)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    tagIds: e.target.checked
                      ? [...draft.tagIds, t.id]
                      : draft.tagIds.filter((id) => id !== t.id),
                  })
                }
              />
            ))}
          </div>
          <Button
            variant="primary"
            disabled={!draft.title.trim()}
            onClick={() =>
              void db.templates
                .put({
                  id: draft.id,
                  title: draft.title.trim(),
                  contentJSON: paragraph(draft.body),
                  tagIds: draft.tagIds,
                })
                .then(() => {
                  setDraft(undefined);
                  notify("Template saved");
                })
                .catch(() => notify("Couldn’t save template"))
            }
          >
            Save template
          </Button>
        </Modal>
      )}
      {deleteId && (
        <Modal
          title="Delete template?"
          description="Existing entries keep their text."
          close={() => setDeleteId("")}
        >
          <Button
            variant="danger"
            onClick={() =>
              void db.templates
                .delete(deleteId)
                .then(() => setDeleteId(""))
                .catch(() => notify("Couldn’t delete template"))
            }
          >
            Delete template
          </Button>
        </Modal>
      )}
    </section>
  );
}
function TagManager({ tags }: { tags: Tag[] }) {
  const [draft, setDraft] = useState<Tag>();
  const [remove, setRemove] = useState<Tag>();
  return (
    <section className="card stack">
      <div className="row spread">
        <h2>Tags and trackers</h2>
        <Button
          onClick={() =>
            setDraft({
              id: crypto.randomUUID(),
              name: "",
              color: "#648777",
              type: "number",
            })
          }
        >
          New tag
        </Button>
      </div>
      {tags.map((t) => (
        <div className="row spread" key={t.id}>
          <span className="chip" style={{ borderLeft: "3px solid " + t.color }}>
            {t.name}
          </span>
          <div className="row">
            <Button onClick={() => setDraft(t)}>Edit</Button>
            <Button variant="ghost" onClick={() => setRemove(t)}>
              Delete
            </Button>
          </div>
        </div>
      ))}
      {draft && (
        <Modal
          title="Tag settings"
          description="Track a number or star rating, or keep a simple label."
          close={() => setDraft(undefined)}
        >
          <Input
            label="Tag name"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <Input
            label="Tag color"
            type="color"
            value={draft.color}
            onChange={(e) => setDraft({ ...draft, color: e.target.value })}
          />
          <Select
            label="Tag type"
            value={draft.type}
            onChange={(e) =>
              setDraft({ ...draft, type: e.target.value as Tag["type"] })
            }
          >
            <option value="tag">Label</option>
            <option value="number">Numeric tracker</option>
            <option value="stars">Star tracker</option>
          </Select>
          <Button
            variant="primary"
            disabled={!draft.name.trim()}
            onClick={() =>
              void db.tags
                .put({ ...draft, name: draft.name.trim() })
                .then(() => setDraft(undefined))
                .catch(() => notify("Couldn’t save tag"))
            }
          >
            Save tag
          </Button>
        </Modal>
      )}
      {remove && (
        <Modal
          title="Delete tag?"
          description="The tag and its tracker values will be removed from entries."
          close={() => setRemove(undefined)}
        >
          <Button
            variant="danger"
            onClick={() =>
              void db
                .transaction("rw", db.entries, db.tags, async () => {
                  await db.entries
                    .where("tagIds")
                    .equals(remove.id)
                    .modify((e) => {
                      e.tagIds = e.tagIds.filter((id) => id !== remove.id);
                      delete e.trackerValues[remove.id];
                      e.updatedAt = Date.now();
                    });
                  await db.tags.delete(remove.id);
                })
                .then(() => setRemove(undefined))
                .catch(() => notify("Couldn’t remove tag"))
            }
          >
            Delete tag
          </Button>
        </Modal>
      )}
    </section>
  );
}
