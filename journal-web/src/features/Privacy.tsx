import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, flushEntries, type VaultRecord } from "../data/db";
import { open, seal } from "../data/crypto";
import {
  clearVault,
  setVaultRequired,
  unlockVault,
  vaultOpen,
} from "../data/vault";
import type { Settings } from "../data/types";
import { Button, Input, Modal, Select } from "../design/ui";
import { notify } from "../data/ui";
const authId = "app-lock";
let unlocked = false;
const vaultId = "vault";
const vaultCheck = new TextEncoder().encode("Journal encrypted vault v1");
const checkValue = new TextEncoder().encode("Journal app lock v1");
const from64 = (value: string) =>
  Uint8Array.from(atob(value), (x) => x.charCodeAt(0));
const to64 = (value: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(value)));
function PinPad({
  label,
  busy,
  complete,
}: {
  label: string;
  busy: boolean;
  complete: (pin: string) => void;
}) {
  const [pin, setPin] = useState("");
  const digits = useRef("");
  function submit(value: string) {
    digits.current = "";
    setPin("");
    complete(value);
  }
  function press(digit: string) {
    if (busy) return;
    const next = digit === "back"
      ? digits.current.slice(0, -1)
      : (digits.current + digit).slice(0, 4);
    if (next.length === 4) submit(next);
    else {
      digits.current = next;
      setPin(next);
    }
  }
  return (
    <div className="pin-entry stack" role="group" aria-label={label}>
      <strong>{label}</strong>
      <div className="pin-indicators" role="status" aria-label={pin.length + " of 4 digits entered"}>
        {Array.from({ length: 4 }, (_, index) => (
          <span key={index} data-filled={index < pin.length} aria-hidden="true" />
        ))}
      </div>
      <div className="pin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "back"].map((digit) => (
          <Button key={digit} type="button" disabled={busy}
            aria-label={digit === "back" ? "Backspace" : digit}
            onClick={() => press(digit)}
          >
            {digit === "back" ? "⌫" : digit}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function PrivacyGate({
  settings,
  children,
}: {
  settings: Settings;
  children: ReactNode;
}) {
  const credential = useLiveQuery(
    () => db.credentials.get(authId).then((value) => value ?? null),
    [],
  );
  const vault = useLiveQuery(
    () => db.vault.get(vaultId).then((value) => value ?? null),
    [],
  );
  const [, refresh] = useState(0);
  const [obscure, setObscure] = useState(document.hidden);
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lock = () => {
      void flushEntries()
        .then(() => {
          unlocked = false;
          clearVault();
          refresh((value) => value + 1);
        })
        .catch(() => notify("Save your changes before locking"));
    };
    const visibility = () => {
      setObscure(document.hidden);
      if (timer) clearTimeout(timer);
      if (document.hidden && (credential || vault)) {
        if (!settings.lockDelay) lock();
        else timer = setTimeout(lock, settings.lockDelay);
      }
    };
    window.addEventListener("journal-lock", lock);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("journal-lock", lock);
    };
  }, [credential, vault, settings.lockDelay]);
  useEffect(() => {
    setVaultRequired(!!vault?.encrypted);
  }, [vault]);
  if (credential === undefined || vault === undefined)
    return (
      <section className="welcome">
        <div className="skeleton" aria-label="Opening journal" />
      </section>
    );
  if (vault && !vaultOpen())
    return (
      <VaultUnlock
        vault={vault}
        unlock={() => {
          unlocked = true;
          refresh((value) => value + 1);
        }}
      />
    );
  if (credential && !unlocked) {
    const unlock = () => {
      unlocked = true;
      refresh((value) => value + 1);
      setPassword("");
      setUsePassword(false);
      setError("");
    };
    const legacy = !("pinLength" in credential);
    function verify(value: string) {
      if (busy) return;
      setError("");
      setBusy(true);
      void open(credential!, value).then(unlock)
        .catch(() => {
          setPassword("");
          setError("That password or PIN didn’t match.");
        }).finally(() => setBusy(false));
    }
    return (
      <section className="pin-unlock">
        <form
          className="pin-unlock-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (legacy && usePassword) verify(password);
          }}
        >
          <div className="stack pin-unlock-heading">
            <LockKeyhole aria-hidden="true" />
            <h1>VB Diary is locked</h1>
          </div>
          {legacy && usePassword && (
            <>
              <Input label="Password or longer PIN" type="password" autoComplete="current-password"
                required value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button variant="primary" type="submit" loading={busy}>Unlock</Button>
            </>
          )}
          {error && <p className="pin-error" role="alert">{error}</p>}
          {legacy && (
            <Button type="button" variant="ghost" disabled={busy}
              onClick={() => {
                setUsePassword(!usePassword);
                setPassword("");
                setError("");
              }}>
              {usePassword ? "Use PIN keypad" : "Use a password or longer PIN"}
            </Button>
          )}
          {credential.passkey && (
            <Button
              onClick={() => {
                setBusy(true);
                void navigator.credentials
                  .get({
                    publicKey: {
                      challenge: crypto.getRandomValues(new Uint8Array(32)),
                      allowCredentials: [
                        { type: "public-key", id: from64(credential.passkey!) },
                      ],
                      userVerification: "required",
                    },
                  })
                  .then((result) => {
                    if (!result) throw Error();
                    unlock();
                  })
                  .catch(() =>
                    setError("The device could not verify your passkey."),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Unlock with passkey
            </Button>
          )}
          {!(legacy && usePassword) && (
            <PinPad label="Enter PIN" busy={busy} complete={verify} />
          )}
        </form>
      </section>
    );
  }
  return (
    <>
      <div
        className={
          obscure && settings.privacyBlur ? "privacy-hidden" : undefined
        }
        inert={obscure && settings.privacyBlur}
      >
        {children}
      </div>
      {obscure && settings.privacyBlur && (
        <section className="privacy-cover" aria-label="Journal content hidden">
          <img
            className="app-icon"
            src="/icon-192.png"
            width={64}
            height={64}
            alt="VB Diary"
          />
        </section>
      )}
    </>
  );
}
export function LockSettings({
  delay,
  onDelay,
}: {
  delay: number;
  onDelay: (delay: number) => void;
}) {
  const credential = useLiveQuery(() => db.credentials.get(authId), []);
  const [mode, setMode] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [firstPin, setFirstPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function close() {
    setMode("");
    setUsePassword(false);
    setPassword("");
    setFirstPin("");
    setError("");
  }
  async function submit(value: string) {
    setBusy(true);
    setError("");
    try {
      if (mode === "remove" && credential) {
        await open(credential, value);
        await db.credentials.delete(authId);
        notify("App lock removed");
      } else if (mode === "verify" && credential) {
        await open(credential, value);
        setPassword("");
        setUsePassword(false);
        setMode("enable");
        return;
      } else {
        if (!firstPin) {
          setFirstPin(value);
          return;
        }
        if (value !== firstPin) {
          setFirstPin("");
          setError("PINs didn’t match. Enter a new PIN to try again.");
          return;
        }
        const cipher = await seal(checkValue.buffer, value);
        const record = { id: authId, ...cipher, pinLength: 4 as const, passkey: credential?.passkey };
        await db.credentials.put(record);
        unlocked = true;
        notify("App lock enabled");
      }
      close();
    } catch {
      setError("Could not finish. Check your password or PIN and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function passkey() {
    if (!credential) return;
    try {
      const result = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "VB Diary" },
          user: {
            id: crypto.getRandomValues(new Uint8Array(32)),
            name: "journal-device",
            displayName: "VB Diary on this device",
          },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required",
          },
          attestation: "none",
        },
      });
      if (!(result instanceof PublicKeyCredential)) throw Error();
      await db.credentials.update(authId, { passkey: to64(result.rawId) });
      notify("Passkey enabled");
    } catch {
      notify(
        "Couldn’t register a passkey. Check your device settings.",
        () => void passkey(),
      );
    }
  }
  return (
    <div className="stack">
      <div className="row">
        <Button onClick={() => setMode(credential ? "remove" : "enable")}>
          {credential ? "Remove app lock" : "Set PIN"}
        </Button>
        {credential && (
          <>
            <Button onClick={() => setMode("verify")}>Change PIN</Button>
            <Button
              onClick={() => window.dispatchEvent(new Event("journal-lock"))}
            >
              Lock now
            </Button>
            {"PublicKeyCredential" in window && (
              <Button onClick={() => void passkey()}>
                {credential.passkey ? "Replace passkey" : "Set up passkey"}
              </Button>
            )}
          </>
        )}
      </div>
      <Select
        label="Lock after leaving"
        value={delay}
        onChange={(e) => onDelay(+e.target.value)}
      >
        <option value="0">Immediately</option>
        <option value="60000">1 minute</option>
        <option value="300000">5 minutes</option>
        <option value="900000">15 minutes</option>
      </Select>
      {mode && (
        <Modal
          title={mode === "remove" ? "Remove app lock" : "Set app lock"}
          description="The app lock controls access through the Journal interface."
          close={close}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (mode !== "enable" && usePassword) void submit(password);
            }}
          >
            {mode === "enable" || !usePassword ? (
              <PinPad
                label={mode === "enable" ? firstPin ? "Confirm PIN" : "Set four-digit PIN" : "Enter current PIN"}
                busy={busy}
                complete={(pin) => void submit(pin)}
              />
            ) : (
              <>
                <Input label="Current password or longer PIN" type="password" value={password}
                  onChange={(event) => setPassword(event.target.value)} required />
                <Button type="submit" variant="primary" loading={busy}>
                  {mode === "remove" ? "Remove lock" : "Verify current lock"}
                </Button>
              </>
            )}
            {mode !== "enable" && credential && !("pinLength" in credential) && (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => {
                setUsePassword(!usePassword);
                setPassword("");
                setError("");
              }}>
                {usePassword ? "Use PIN keypad" : "Use a password or longer PIN"}
              </Button>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}

function VaultUnlock({
  vault,
  unlock,
}: {
  vault: VaultRecord;
  unlock: () => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const plain = await open(vault, password);
      if (
        new TextDecoder().decode(plain) !== new TextDecoder().decode(vaultCheck)
      )
        throw Error();
      await unlockVault(password, vault.salt);
      unlock();
    } catch {
      setError("That vault password didn’t match.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="welcome">
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <LockKeyhole />
        <h1>Unlock encrypted journal</h1>
        <Input
          label="Vault password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {error && <p role="alert">{error}</p>}
        <Button variant="primary" type="submit" loading={busy}>
          Unlock vault
        </Button>
      </form>
    </section>
  );
}
export function VaultSettings() {
  const vault = useLiveQuery(() => db.vault.get(vaultId), []);
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState("");
  const close = () => {
    if (!busy) {
      setShow(false);
      setPassword("");
      setConfirm("");
      setError("");
    }
  };
  async function enable() {
    if (password.length < 12 || password !== confirm) {
      setError("Use at least 12 characters and enter the same password twice.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await flushEntries();
      const cipher = await seal(vaultCheck.buffer, password);
      await unlockVault(password, cipher.salt);
      setVaultRequired(true);
      await db.transaction(
        "rw",
        [
          db.entries,
          db.attachments,
          db.tags,
          db.people,
          db.templates,
          db.sync,
          db.vault,
        ],
        async () => {
          if (await db.vault.get(vaultId)) throw Error("Vault already enabled");
          await db.entries.bulkPut(await db.entries.toArray());
          await db.attachments.bulkPut(await db.attachments.toArray());
          await db.tags.bulkPut(await db.tags.toArray());
          await db.people.bulkPut(await db.people.toArray());
          await db.templates.bulkPut(await db.templates.toArray());
          await db.sync.bulkPut(await db.sync.toArray());
          await db.vault.add({ id: vaultId, encrypted: true, ...cipher });
        },
      );
      setPassword("");
      setConfirm("");
      setShow(false);
      notify("Journal vault encrypted");
    } catch {
      clearVault();
      setVaultRequired(false);
      setError(
        "Encryption could not be enabled. Existing data was left in place.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <h3>Local encryption</h3>
      {vault ? (
        <>
          <span className="badge">Vault encrypted</span>
          <Button
            onClick={() => window.dispatchEvent(new Event("journal-lock"))}
          >
            Lock vault
          </Button>
        </>
      ) : (
        <Button onClick={() => setShow(true)}>Enable encrypted vault</Button>
      )}
      <p className="muted small">
        The vault encrypts journal text, private entry fields, and attachment
        bytes. You will need the vault password to reopen Journal.
      </p>
      {show && (
        <Modal
          title="Encrypt this journal?"
          description="Close any other Journal tabs first. Keep a copy of your password. Journal cannot recover it."
          close={close}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void enable();
            }}
          >
            <Input
              label="Vault password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Input
              label="Confirm vault password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
            />
            {error && <p role="alert">{error}</p>}
            <Button variant="primary" loading={busy} type="submit">
              Encrypt journal
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
