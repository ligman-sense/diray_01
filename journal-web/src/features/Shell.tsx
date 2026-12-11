import { motion, useReducedMotion } from "framer-motion";
import {
  BookOpen,
  Command,
  PanelLeft,
  Plus,
  WifiOff,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useUI } from "../data/ui";
import { Button, IconButton, Input, Modal } from "../design/ui";
import { routes } from "./registry";
const utilityTitles: Record<string, string> = {
  "/import": "Import",
  "/export": "Export",
  "/demo": "Demo journal",
  "/design": "Design guide",
};

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { collapsed, palette, focus, toast, toggleSidebar, setPalette, clear } =
    useUI();
  const reduced = useReducedMotion();
  const [online, setOnline] = useState(navigator.onLine);
  const [query, setQuery] = useState("");
  const editing =
    pathname.startsWith("/entry/") || pathname.startsWith("/day/");
  const active = routes.find(
    (r) => r.path === (pathname === "/calendar" ? "/" : pathname),
  );
  const sectionTitle = active?.label ?? utilityTitles[pathname];
  const onCalendar = active?.path === "/";
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setPalette(true);
      }
      if (event.key === "Enter" && event.shiftKey) {
        event.preventDefault();
        void nav("/calendar?choose=1");
      }
      if (event.key.toLowerCase() === "f" && event.shiftKey) {
        event.preventDefault();
        void nav("/search");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [nav, setPalette]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => clear(toast.id), 6500);
      return () => clearTimeout(timer);
    }
  }, [toast, clear]);
  const open = (path: string) => {
    setPalette(false);
    void nav(path);
  };
  return (
    <div
      className={
        "shell " +
        (collapsed ? "collapsed " : "") +
        (sectionTitle ? "has-section-title " : "") +
        (onCalendar ? "calendar-shell " : "") +
        (editing ? "editing " : "") +
        (editing && focus ? "focused" : "")
      }
    >
      <a className="skip button primary" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="brand">
          <img
            className="app-icon"
            src="/icon-192.png"
            alt=""
            width="36"
            height="36"
          />
          <span>VB Diary</span>
        </div>
        <Button
          variant="primary"
          className="side-new"
          onClick={() => void nav("/calendar?choose=1")}
        >
          <Plus />
          <span>{t("New entry")}</span>
        </Button>
        <nav className="side-links" aria-label="Journal sections">
          {routes.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              end
              to={path}
              aria-label={t(label)}
              title={collapsed ? t(label) : undefined}
            >
              <Icon size={20} />
              <span>{t(label)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="private-label">
          <BookOpen size={16} />
          <span>Stored on this device</span>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar row spread">
          <div className="row">
            <span className="desktop-only">
              <IconButton
                label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                icon={PanelLeft}
                onClick={toggleSidebar}
              />
            </span>
            {sectionTitle ? (
              <h1 className="top-title">{t(sectionTitle)}</h1>
            ) : (
              <span className="top-title">{editing ? "Entry" : "VB Diary"}</span>
            )}
          </div>
          <div className="row">
            {!online && (
              <span className="badge">
                <WifiOff size={14} /> Offline
              </span>
            )}
            {onCalendar && (
              <span className="calendar-new">
                <IconButton icon={Plus} label="New entry"
                  onClick={() => void nav("/calendar?choose=1")} />
              </span>
            )}
            <IconButton
              label="Command palette"
              icon={Command}
              onClick={() => {
                setQuery("");
                setPalette(true);
              }}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1}>
            <motion.div
              key={
                pathname.startsWith("/entry/") || pathname.startsWith("/day/")
                  ? "entry"
                  : pathname
              }
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.16 }}
            >
              {children}
            </motion.div>
        </main>
      </div>
      {!editing && (
        <>
          <nav className="mobile-nav" aria-label="Main sections">
            {[0, 1, 2, 5, 7].map((i) => {
              const { path, label, icon: Icon } = routes[i];
              return (
                <NavLink end key={path} to={path}>
                  <Icon size={20} />
                  <span>{t(label)}</span>
                </NavLink>
              );
            })}
          </nav>
          {!onCalendar && (
            <Button
              variant="primary"
              className="mobile-new"
              aria-label="New entry"
              onClick={() => void nav("/calendar?choose=1")}
            >
              <Plus />
            </Button>
          )}
        </>
      )}
      {palette && (
        <Modal
          title="Command palette"
          description="Go to a section or start writing."
          close={() => setPalette(false)}
        >
          <Input
            label="Find an action"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <div className="command-list stack">
            {[
              { path: "/calendar?choose=1", label: "New entry", icon: Plus },
              ...routes,
              ...["Export", "Import", "Sync"].map((label) => ({
                path: "/" + label.toLowerCase(),
                label,
                icon: BookOpen,
              })),
            ]
              .filter((r) =>
                r.label.toLowerCase().includes(query.toLowerCase()),
              )
              .map(({ path, label, icon: Icon }) => (
                <Button key={path} variant="ghost" onClick={() => open(path)}>
                  <Icon />
                  {t(label)}
                </Button>
              ))}
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast card row" role="status">
          {toast.message}
          {toast.action && (
            <Button
              variant="ghost"
              onClick={() => {
                toast.action?.();
                clear(toast.id);
              }}
            >
              {toast.label ?? "Retry"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
