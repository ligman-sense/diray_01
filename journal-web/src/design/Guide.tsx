import { BookOpen, Plus } from "lucide-react";
import { useState } from "react";
import { Button, Check, Empty, IconButton, Input, Modal, Select } from "./ui";
export default function Guide() {
  const [open, setOpen] = useState(false);
  return (
    <section className="page stack">
      <h1 className="page-title">Design guide</h1>
      {["Light", "Dark"].map((theme) => (
        <section
          className={
            "card stack " + (theme === "Dark" ? "theme-dark" : "theme-light")
          }
          style={{ color: "var(--ink)", background: "var(--paper)" }}
          key={theme}
        >
          <h2>{theme}</h2>
          <div className="row">
            {(["primary", "secondary", "ghost", "danger"] as const).map(
              (variant) => (
                <Button
                  key={variant}
                  variant={variant}
                  onClick={() => setOpen(true)}
                >
                  {variant}
                </Button>
              ),
            )}
            <Button disabled>Disabled</Button>
            <Button loading>Busy</Button>
            <IconButton label="Add" icon={Plus} onClick={() => setOpen(true)} />
          </div>
          <Input label="Input" />
          <label className="field">
            Textarea
            <textarea className="input" />
          </label>
          <Select label="Select">
            <option>Option A</option>
          </Select>
          <Check label="Checkbox" />
          <Check label="Switch" role="switch" />
          <label className="field">
            Slider
            <input type="range" />
          </label>
          <div className="row segmented" role="group" aria-label="Segments">
            <Button aria-pressed>First</Button>
            <Button>Second</Button>
          </div>
          <div className="row">
            <span className="chip">Tag</span>
            <span className="badge">Badge</span>
            <span className="avatar">J</span>
          </div>
          <progress aria-label="Progress" value={65} max={100} />
          <hr className="divider" />
          <div className="skeleton" aria-label="Loading" />
          <Empty
            icon={BookOpen}
            title="Empty state"
            description="A short message and a clear action."
          >
            <Button onClick={() => setOpen(true)}>Open dialog</Button>
          </Empty>
        </section>
      ))}
      {open && (
        <Modal
          title="Dialog"
          description="Focus returns to the control that opened it."
          close={() => setOpen(false)}
        >
          <Button onClick={() => setOpen(false)}>Done</Button>
        </Modal>
      )}
    </section>
  );
}
