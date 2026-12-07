import type { SyncProvider } from "./sync";

export class AtlasSyncError extends Error {}

type Access = { accessToken: string; userId: string };

function baseURL(value: string) {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new AtlasSyncError(
      "Enter the Journal API URL, such as http://localhost:3000.",
    );
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new AtlasSyncError("Use an HTTPS API URL, or an HTTP localhost URL.");
  }
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = path.endsWith("/api/v1") ? path : path + "/api/v1";
  return url.href;
}

async function request(url: string, options: RequestInit) {
  try {
    return await fetch(url, {
      ...options,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AtlasSyncError(
      "Couldn’t reach the Journal API. Check its URL, network, and CORS settings.",
    );
  }
}

export async function connectAtlas(
  url: string,
  email: string,
  password: string,
  mode: "login" | "register" = "login",
): Promise<SyncProvider> {
  const base = baseURL(url);
  const response = await request(base + "/auth/" + mode, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim(), password, accessOnly: true }),
  });
  if (response.status === 401)
    throw new AtlasSyncError("The sync email or password didn’t match.");
  if (response.status === 409)
    throw new AtlasSyncError(
      "This sync account already exists. Use Sync now to sign in.",
    );
  if (response.status === 400)
    throw new AtlasSyncError(
      "Check your email and password. New accounts require at least 10 characters.",
    );
  if (response.status === 429)
    throw new AtlasSyncError(
      "Too many sign-in attempts. Wait a few minutes and try again.",
    );
  if (!response.ok)
    throw new AtlasSyncError(
      "The Journal API couldn’t sign you in. Check that it is running.",
    );
  let access: Partial<Access>;
  try {
    access = (await response.json()) as Partial<Access>;
  } catch {
    throw new AtlasSyncError("This URL did not return a Journal API response.");
  }
  if (
    !access ||
    typeof access.accessToken !== "string" ||
    typeof access.userId !== "string"
  ) {
    throw new AtlasSyncError(
      "Update the Journal API before connecting Atlas sync.",
    );
  }
  const headers = { Authorization: "Bearer " + access.accessToken };
  const endpoint = base + "/sync/archive";
  return {
    id: "atlas:" + base + ":" + access.userId,
    async read() {
      const result = await request(endpoint, { headers });
      if (result.status === 404) {
        // Express's default 404 for old deployments uses HTML.
        if (
          !result.headers.get("content-type")?.startsWith("application/json")
        ) {
          throw new AtlasSyncError(
            "The Journal API doesn’t have the archive sync endpoint yet.",
          );
        }
        return;
      }
      if (!result.ok)
        throw new AtlasSyncError(
          "Couldn’t read the Atlas archive. Check your API connection and try again.",
        );
      const version = result.headers.get("ETag");
      if (
        !version ||
        !result.headers
          .get("content-type")
          ?.startsWith("application/octet-stream")
      ) {
        throw new AtlasSyncError(
          "The API didn’t return an archive revision. Check that CORS exposes ETag.",
        );
      }
      return { blob: await result.blob(), version };
    },
    async write(blob, version) {
      if (blob.size > 12 * 1024 * 1024) {
        throw new AtlasSyncError(
          "The encrypted archive exceeds the 12 MiB limit. Use a different sync provider for a larger journal.",
        );
      }
      const result = await request(endpoint, {
        method: "PUT",
        body: blob,
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          ...(version ? { "If-Match": version } : { "If-None-Match": "*" }),
        },
      });
      if (result.status === 412)
        throw new AtlasSyncError(
          "Another device synced first. Run Sync now again to merge its changes.",
        );
      if (result.status === 413)
        throw new AtlasSyncError(
          "The API rejected the archive size. Check your host’s upload limit.",
        );
      if (!result.ok)
        throw new AtlasSyncError(
          "Couldn’t save the Atlas archive. Check your API connection and try again.",
        );
    },
  };
}
