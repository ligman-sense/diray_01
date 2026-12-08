import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { updateSettings } from "../data/db";
import type { Settings } from "../data/types";
import { Button, Input, Select } from "../design/ui";
import { LockSettings } from "./Privacy";
export const accents = [
  ["forest", "Forest"],
  ["plum", "Plum"],
  ["ocean", "Ocean"],
  ["clay", "Clay"],
];
export default function Onboarding({ settings }: { settings: Settings }) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState(false);
  const nav = useNavigate();
  const patch = (values: Partial<Settings>) =>
    void updateSettings(values).catch(() => setError(true));
  async function finish(write: boolean) {
    try {
      await updateSettings({ onboarded: true });
      if (write) void nav("/calendar?choose=1");
      void navigator.storage?.persist?.().catch(() => {});
    } catch {
      setError(true);
    }
  }
  return (
    <section className="welcome">
      <div className="card stack">
        <img
          className="app-icon"
          src="/icon-192.png"
          width={58}
          height={58}
          alt=""
        />
        <p className="eyebrow">VB Diary · {step + 1} of 3</p>
        <h1>
          {
            ["A place for your days.", "Make it yours.", "A private space."][
              step
            ]
          }
        </h1>
        {step === 0 && (
          <p className="muted">
            Write about what happened, how it felt, and what you want to
            remember. Your journal starts on this device.
          </p>
        )}
        {step === 1 && (
          <>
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
              label="Accent"
              value={settings.accent}
              onChange={(e) => patch({ accent: e.target.value })}
            >
              {accents.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </>
        )}
        {step === 2 && (
          <>
            <LockSettings
              delay={settings.lockDelay}
              onDelay={(lockDelay) => patch({ lockDelay })}
            />
            <Input
              label="Daily reminder (optional)"
              type="time"
              value={settings.reminder}
              onChange={(e) => {
                patch({ reminder: e.target.value });
                if (e.target.value && "Notification" in window)
                  void Notification.requestPermission();
              }}
            />
          </>
        )}
        {error && (
          <p role="alert">Couldn’t store that preference. Try again.</p>
        )}
        <div className="row">
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Back</Button>}
          {step < 2 ? (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          ) : (
            <>
              <Button variant="primary" onClick={() => void finish(true)}>
                Start writing
              </Button>
              <Button variant="ghost" onClick={() => void finish(false)}>
                Open journal
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
