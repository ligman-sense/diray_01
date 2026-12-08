type AndroidBridge = {
  postMessage: (message: string) => void;
  addEventListener: (type: "message", handler: (event: MessageEvent<string>) => void) => void;
  removeEventListener: (type: "message", handler: (event: MessageEvent<string>) => void) => void;
};

function dataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function download(blob: Blob, name: string): Promise<boolean> {
  if (import.meta.env.MODE === "android") {
    const bridge = (window as Window & { JournalAndroid?: AndroidBridge }).JournalAndroid;
    if (!bridge) throw new Error("Update Android System WebView to save files.");
    if (blob.size > 16 * 1024 * 1024) throw new Error("Android exports are limited to 16 MiB.");
    const id = crypto.randomUUID();
    const data = (await dataURL(blob)).split(",", 2)[1];
    return new Promise((resolve, reject) => {
      function detach() {
        window.clearTimeout(timer);
        bridge?.removeEventListener("message", listener);
      }
      function listener(event: MessageEvent<string>) {
        let reply: { id?: string; status?: string };
        try { reply = JSON.parse(event.data); } catch { return; }
        if (reply.id !== id) return;
        detach();
        if (reply.status === "saved") resolve(true);
        else if (reply.status === "cancelled") resolve(false);
        else reject(new Error("Android could not save this file."));
      }
      const timer = window.setTimeout(() => {
        detach();
        reject(new Error("The file picker did not finish."));
      }, 300_000);
      bridge.addEventListener("message", listener);
      try {
        bridge.postMessage(JSON.stringify({ action: "save", id, name, mime: blob.type.split(";")[0], data }));
      } catch (error) {
        detach();
        reject(error);
      }
    });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
