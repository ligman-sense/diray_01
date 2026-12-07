export type Cipher = {
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
};
export async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(
  data: ArrayBuffer,
  password: string,
): Promise<Cipher> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return {
    salt,
    iv,
    data: await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await deriveKey(password, salt),
      data,
    ),
  };
}
export async function open(cipher: Cipher, password: string) {
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv: cipher.iv },
    await deriveKey(password, cipher.salt),
    cipher.data,
  );
}
export async function sealFile(file: Blob, password: string) {
  const value = await seal(await file.arrayBuffer(), password);
  return new Blob(["JOURNAL1", value.salt, value.iv, value.data], {
    type: "application/octet-stream",
  });
}
export async function openFile(file: Blob, password: string) {
  const binary = await file.arrayBuffer();
  if (
    new TextDecoder().decode(binary.slice(0, 8)) !== "JOURNAL1" ||
    binary.byteLength < 52
  )
    throw Error("Invalid sealed archive");
  return new Blob([
    await open(
      {
        salt: new Uint8Array(binary.slice(8, 24)),
        iv: new Uint8Array(binary.slice(24, 36)),
        data: binary.slice(36),
      },
      password,
    ),
  ]);
}
