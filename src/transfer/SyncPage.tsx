import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../data/db";
import { Button, Input, Select } from "../design/ui";
import { Heading } from "../features/Views";
import { localProvider, sync, webdavProvider, type SyncProvider } from "./sync";
import { AtlasSyncError, connectAtlas } from "./atlas";
import {
  authorize,
  cloudReady,
  connectGoogle,
  exchange,
  prepareGoogle,
} from "./oauth";
export default function SyncPage() {
  const [kind, setKind] = useState("folder");
  const [provider, setProvider] = useState<SyncProvider>();
  const [url, setUrl] = useState("");
  const [user, setUser] = useState("");
  const [atlasUrl, setAtlasUrl] = useState(
    import.meta.env.VITE_JOURNAL_API_URL ?? "http://localhost:3000",
  );
  const [atlasEmail, setAtlasEmail] = useState("");
  const [atlasPassword, setAtlasPassword] = useState("");
  const atlasReady = Boolean(
    atlasUrl.trim() && atlasEmail.trim() && atlasPassword,
  );
  const [remotePassword, setRemotePassword] = useState("");
  const [password, setPassword] = useState("");
  const [googleReady, setGoogleReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const states = useLiveQuery(() => db.sync.toArray(), [], []);
  useEffect(() => {
    const url = new URL(location.href);
    if (!url.searchParams.has("code") && !url.searchParams.has("error")) return;
    history.replaceState(null, "", "/sync");
    void exchange(url)
      .then((value) => {
        setProvider(value);
        setKind(value.id);
        setMessage("Storage connected");
      })
      .catch(() =>
        setMessage("Couldn’t connect. Check OAuth configuration and retry."),
      );
  }, []);
  useEffect(() => {
    if (kind !== "google" || !cloudReady("google")) return;
    void prepareGoogle()
      .then(() => setGoogleReady(true))
      .catch(() =>
        setMessage(
          "Couldn’t load Google authorization. Check your connection.",
        ),
      );
  }, [kind]);
  async function connectFolder() {
    const picker = (
      window as Window & {
        showDirectoryPicker?: (options: {
          mode: "readwrite";
        }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setMessage(
        "This browser does not support local folder access. Try a supported Chromium browser or WebDAV.",
      );
      return;
    }
    try {
      setProvider(
        localProvider(await picker.call(window, { mode: "readwrite" })),
      );
      setMessage("Folder connected");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage("Couldn’t open that folder. Try again.");
    }
  }
  async function run(mode: "login" | "register" = "login") {
    setBusy(true);
    setMessage(mode === "register" ? "Creating sync account…" : "Syncing…");
    try {
      const active =
        kind === "atlas"
          ? await connectAtlas(atlasUrl, atlasEmail, atlasPassword, mode)
          : kind === "webdav"
            ? webdavProvider(url, user, remotePassword)
            : provider;
      if (!active) throw Error();
      const conflicts = await sync(active, password);
      setMessage(
        conflicts
          ? "Synced. Conflicting changes were logged."
          : "Sync complete.",
      );
    } catch (error) {
      setMessage(
        error instanceof AtlasSyncError
          ? error.message
          : "Sync failed. Check storage permissions, connection, and the archive password, then retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page stack">
      <Heading
        title="Sync"
        description="Keep an encrypted copy in storage you control."
      />
      <div className="card stack">
        <Select
          label="Storage provider"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setProvider(undefined);
            setAtlasPassword("");
            setMessage("");
          }}
        >
          <option value="folder">Local folder</option>
          <option value="webdav">WebDAV</option>
          <option value="dropbox">Dropbox</option>
          <option value="google">Google Drive</option>
          <option value="atlas">MongoDB Atlas</option>
        </Select>
        {kind === "folder" && (
          <Button onClick={() => void connectFolder()}>
            {provider ? "Change folder" : "Choose folder"}
          </Button>
        )}
        {kind === "webdav" && (
          <>
            <Input
              label="WebDAV directory URL"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <Input
              label="WebDAV username"
              value={user}
              onChange={(e) => setUser(e.target.value)}
            />
            <Input
              label="WebDAV password"
              type="password"
              value={remotePassword}
              onChange={(e) => setRemotePassword(e.target.value)}
            />
          </>
        )}
        {kind === "atlas" && (
          <>
            <Input
              label="Journal API URL"
              type="url"
              value={atlasUrl}
              onChange={(e) => setAtlasUrl(e.target.value)}
              disabled={busy}
            />
            <Input
              label="Sync account email"
              type="email"
              autoComplete="username"
              value={atlasEmail}
              onChange={(e) => setAtlasEmail(e.target.value)}
              disabled={busy}
            />
            <Input
              label="Sync account password"
              type="password"
              autoComplete="current-password"
              value={atlasPassword}
              onChange={(e) => setAtlasPassword(e.target.value)}
              disabled={busy}
            />
            <p className="muted small">
              Use your Journal API account. The archive password below encrypts
              your journal on this device.
            </p>
          </>
        )}
        {(kind === "dropbox" || kind === "google") && (
          <>
            {cloudReady(kind) ? (
              <Button
                disabled={kind === "google" && !googleReady}
                onClick={() => {
                  if (kind === "dropbox")
                    void authorize(kind).catch(() =>
                      setMessage("Couldn’t start authorization"),
                    );
                  else
                    void connectGoogle()
                      .then((value) => {
                        setProvider(value);
                        setMessage("Google Drive connected");
                      })
                      .catch(() =>
                        setMessage(
                          "Couldn’t authorize Google Drive. Try again.",
                        ),
                      );
                }}
              >
                {provider ? "Reconnect" : "Connect storage"}
              </Button>
            ) : (
              <p className="muted">
                Set the OAuth client ID in the deployment environment to connect
                this provider.
              </p>
            )}
          </>
        )}
        <Input
          label="Sync archive password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="muted small">
          Use the same password on every device. Journal cannot recover this
          password.
        </p>
        <Button
          variant="primary"
          loading={busy}
          disabled={
            password.length < 8 ||
            (kind === "atlas"
              ? !atlasReady
              : kind === "webdav"
                ? !url
                : !provider)
          }
          onClick={() => void run()}
        >
          Sync now
        </Button>
        {kind === "atlas" && (
          <Button
            disabled={
              busy ||
              !atlasReady ||
              atlasPassword.length < 10 ||
              password.length < 8
            }
            onClick={() => void run("register")}
          >
            Create sync account and sync
          </Button>
        )}
        <p role="status">{message}</p>
      </div>
      {states
        .filter((s) => s.lastSync)
        .map((state) => (
          <div className="card stack" key={state.id}>
            <h2>
              {state.id.startsWith("atlas:")
                ? "MongoDB Atlas"
                : state.id.startsWith("webdav:")
                  ? "WebDAV"
                  : state.id}
            </h2>
            <p>Last synced {new Date(state.lastSync!).toLocaleString()}</p>
            {state.conflicts.length > 0 && (
              <details>
                <summary>Conflict log ({state.conflicts.length})</summary>
                <ul>
                  {state.conflicts.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        ))}
    </section>
  );
}
