import { create } from "zustand";
type Notice = {
  message: string;
  action?: () => void;
  label?: string;
  id: number;
};
export const useUI = create<{
  collapsed: boolean;
  palette: boolean;
  focus: boolean;
  toast?: Notice;
  toggleSidebar: () => void;
  setPalette: (open: boolean) => void;
  setFocus: (focus: boolean) => void;
  notify: (message: string, action?: () => void, label?: string) => void;
  clear: (id: number) => void;
}>((set) => ({
  collapsed: localStorage.getItem("journal-sidebar") === "closed",
  palette: false,
  focus: false,
  toggleSidebar: () =>
    set((state) => {
      localStorage.setItem(
        "journal-sidebar",
        state.collapsed ? "open" : "closed",
      );
      return { collapsed: !state.collapsed };
    }),
  setPalette: (palette) => set({ palette }),
  setFocus: (focus) => set({ focus }),
  notify: (message, action, label) =>
    set({ toast: { message, action, label, id: Date.now() } }),
  clear: (id) =>
    set((state) => (state.toast?.id === id ? { toast: undefined } : state)),
}));
export const notify = (message: string, action?: () => void, label?: string) =>
  useUI.getState().notify(message, action, label);
