import type { SyncProvider } from "./sync";
type Cloud = "dropbox" | "google";
const configs = {
  dropbox: {
    client: import.meta.env.VITE_DROPBOX_CLIENT_ID as string | undefined,
    authorize: "https://www.dropbox.com/oauth2/authorize",
    token: "https://api.dropboxapi.com/oauth2/token",
    scope: "files.content.read files.content.write",
  },
  google: {
    client: import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined,
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/drive.appdata",
  },
};
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const callback = () => location.origin + "/sync";
export const cloudReady = (kind: Cloud) => !!configs[kind].client;
export async function authorize(kind: "dropbox") {
  const c = configs[kind];
  if (!c.client) throw Error("Missing client ID");
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48))),
    state = crypto.randomUUID();
  const challenge = b64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  sessionStorage.setItem(
    "journal-oauth",
    JSON.stringify({ kind, verifier, state }),
  );
  location.assign(
    c.authorize +
      "?" +
      new URLSearchParams({
        client_id: c.client,
        response_type: "code",
        redirect_uri: callback(),
        scope: c.scope,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }),
  );
}
export async function exchange(url: URL) {
  const raw = sessionStorage.getItem("journal-oauth");
  sessionStorage.removeItem("journal-oauth");
  if (!raw) throw Error("No pending authorization");
  const { kind, verifier, state } = JSON.parse(raw) as {
    kind: "dropbox";
    verifier: string;
    state: string;
  };
  if (kind !== "dropbox") throw Error("Invalid provider");
  const code = url.searchParams.get("code");
  const c = configs[kind];
  if (!code || url.searchParams.get("state") !== state || !c.client)
    throw Error("Invalid authorization");
  const response = await fetch(c.token, {
    method: "POST",
    body: new URLSearchParams({
      code,
      grant_type: "authorization_code",
      client_id: c.client,
      redirect_uri: callback(),
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw Error("Token exchange failed");
  const { access_token: token } = (await response.json()) as {
    access_token?: string;
  };
  if (!token) throw Error("Missing access token");
  return cloudProvider(kind, token);
}
export function cloudProvider(kind: Cloud, token: string): SyncProvider {
  const auth = { Authorization: "Bearer " + token };
  const filename = "journal-sync.zip";
  if (kind === "dropbox") {
    const path = "/" + filename;
    return {
      id: kind,
      async read() {
        const r = await fetch(
          "https://content.dropboxapi.com/2/files/download",
          {
            method: "POST",
            headers: { ...auth, "Dropbox-API-Arg": JSON.stringify({ path }) },
          },
        );
        if (r.status === 409) {
          const data = (await r.json()) as {
            error?: { path?: { ".tag"?: string } };
          };
          if (data.error?.path?.[".tag"] === "not_found") return;
          throw Error("Dropbox file unavailable");
        }
        if (!r.ok) throw Error("Dropbox read failed");
        const meta = JSON.parse(
          r.headers.get("Dropbox-API-Result") ?? "{}",
        ) as { rev?: string };
        return { blob: await r.blob(), version: meta.rev };
      },
      async write(blob, version) {
        const r = await fetch("https://content.dropboxapi.com/2/files/upload", {
          method: "POST",
          headers: {
            ...auth,
            "Content-Type": "application/octet-stream",
            "Dropbox-API-Arg": JSON.stringify({
              path,
              mode: version ? { ".tag": "update", update: version } : "add",
              autorename: false,
              strict_conflict: true,
            }),
          },
          body: blob,
        });
        if (!r.ok) throw Error("Dropbox write failed");
      },
    };
  }
  let fileId: string | undefined;
  return {
    id: kind,
    async read() {
      const base = "https://www.googleapis.com/drive/v3/files";
      const list = await fetch(
        base +
          "?" +
          new URLSearchParams({
            spaces: "appDataFolder",
            q: "name = '" + filename + "' and trashed = false",
            fields: "files(id,version)",
            pageSize: "20",
          }),
        { headers: auth },
      );
      if (!list.ok) throw Error("Drive list failed");
      const data = (await list.json()) as {
        files: { id: string; version: string }[];
      };
      fileId = data.files[0]?.id;
      if (!fileId) return;
      const r = await fetch(
        base + "/" + encodeURIComponent(fileId) + "?alt=media",
        { headers: auth },
      );
      if (!r.ok) throw Error("Drive read failed");
      return {
        blob: await r.blob(),
        version: r.headers.get("ETag") ?? undefined,
      };
    },
    async write(blob, version) {
      const base = "https://www.googleapis.com/upload/drive/v3/files";
      const boundary = "journal-" + crypto.randomUUID();
      const body = fileId
        ? blob
        : new Blob([
            "--" +
              boundary +
              "\r\nContent-Type: application/json\r\n\r\n" +
              JSON.stringify({ name: filename, parents: ["appDataFolder"] }) +
              "\r\n--" +
              boundary +
              "\r\nContent-Type: application/octet-stream\r\n\r\n",
            blob,
            "\r\n--" + boundary + "--",
          ]);
      const r = await fetch(
        base +
          (fileId
            ? "/" + encodeURIComponent(fileId) + "?uploadType=media"
            : "?uploadType=multipart"),
        {
          method: fileId ? "PATCH" : "POST",
          headers: {
            ...auth,
            "Content-Type": fileId
              ? "application/octet-stream"
              : "multipart/related; boundary=" + boundary,
            ...(version ? { "If-Match": version } : {}),
          },
          body,
        },
      );
      if (!r.ok) throw Error("Drive write failed");
    },
  };
}

type TokenResponse = { access_token?: string; error?: string };
type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient(options: {
        client_id: string;
        scope: string;
        callback: (result: TokenResponse) => void;
        error_callback: () => void;
      }): { requestAccessToken(options: { prompt: string }): void };
    };
  };
};
const identity = () => (window as Window & { google?: GoogleIdentity }).google;
let loading: Promise<void> | undefined;
export function prepareGoogle() {
  if (identity()) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () =>
      identity()
        ? resolve()
        : reject(Error("Google authorization unavailable"));
    script.onerror = () => {
      script.remove();
      reject(Error("Could not load Google authorization"));
    };
    document.head.append(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
export function connectGoogle() {
  const clientId = configs.google.client,
    google = identity();
  if (!clientId || !google)
    return Promise.reject(Error("Google authorization unavailable"));
  return new Promise<SyncProvider>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: configs.google.scope,
      callback: (result) => {
        if (result.error || !result.access_token)
          reject(Error("Google authorization failed"));
        else resolve(cloudProvider("google", result.access_token));
      },
      error_callback: () => reject(Error("Google authorization popup closed")),
    });
    client.requestAccessToken({ prompt: "" });
  });
}
