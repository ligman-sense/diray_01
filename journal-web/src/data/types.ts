import type { JSONContent } from "@tiptap/react";
export type Location = {
  name: string;
  lat?: number;
  lng?: number;
  country?: string;
};
export type Entry = {
  id: string;
  date: string;
  time: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  contentJSON: JSONContent;
  plainText: string;
  tagIds: string[];
  personIds: string[];
  rating?: number;
  location?: Location;
  weather?: { description: string; high: number; low: number };
  templateId?: string;
  trackerValues: Record<string, number>;
  favorite?: boolean;
  deletedAt?: number;
};
export type Attachment = {
  id: string;
  entryId: string;
  type: string;
  blob: Blob;
  name: string;
  size: number;
  order: number;
  createdAt: number;
};
export type Tag = {
  id: string;
  name: string;
  color: string;
  type: "tag" | "number" | "stars";
};
export type Person = { id: string; name: string };
export type Template = {
  id: string;
  title: string;
  contentJSON: JSONContent;
  tagIds: string[];
};
export type Settings = {
  theme: "light" | "dark" | "system";
  accent: string;
  onboarded: boolean;
  font: string;
  size: number;
  spacing: number;
  width: number;
  goal: number;
  monday: boolean;
  clock24: boolean;
  dateFormat: "long" | "short" | "iso";
  typewriter: boolean;
  templateId: string;
  tagIds: string[];
  privacyBlur: boolean;
  lockDelay: number;
  reminder: string;
  memories: boolean;
  integrations: string[];
  github: string;
  lastfmUser: string;
  lastfmKey: string;
  icsUrl: string;
  icsContent: string;
};
export type SyncState = {
  id: string;
  cursor: number;
  lastSync?: number;
  conflicts: string[];
  deletedIds?: string[];
};
export const defaults: Settings = {
  theme: "system",
  accent: "forest",
  onboarded: false,
  font: "Lora Variable",
  size: 18,
  spacing: 1.8,
  width: 68,
  goal: 250,
  monday: true,
  clock24: false,
  dateFormat: "long",
  typewriter: false,
  templateId: "",
  tagIds: [],
  privacyBlur: true,
  lockDelay: 60000,
  reminder: "",
  memories: false,
  integrations: [],
  github: "",
  lastfmUser: "",
  lastfmKey: "",
  icsUrl: "",
  icsContent: "",
};
export function localDate(value = new Date()) {
  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0"),
  ].join("-");
}
export function localTime(value = new Date()) {
  return (
    String(value.getHours()).padStart(2, "0") +
    ":" +
    String(value.getMinutes()).padStart(2, "0")
  );
}
export const dateObject = (date: string) => new Date(date + "T12:00:00");
export function moveDay(date: string, days: number) {
  const value = dateObject(date);
  value.setDate(value.getDate() + days);
  return localDate(value);
}
export const paragraph = (text: string): JSONContent => ({
  type: "doc",
  content: text
    .split("\n")
    .map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
});
export const wordCount = (text: string) =>
  text.trim().split(/\s+/u).filter(Boolean).length;
export const builtinTemplates: Template[] = [
  [
    "daily",
    "Daily Journal",
    "What happened today?\n\nHow did it make me feel?",
  ],
  ["grateful", "Gratitude", "Three things I’m grateful for\n\n1. \n2. \n3. "],
  ["morning", "Morning Pages", "What’s on my mind this morning?"],
  [
    "travel",
    "Travel Log",
    "Where I went\n\nWhat I noticed\n\nWhat I want to remember",
  ],
  [
    "weekly",
    "Weekly Review",
    "Highlights\n\nWhat I learned\n\nWhat I want to carry forward",
  ],
].map(([id, title, body]) => ({
  id,
  title,
  contentJSON: paragraph(body),
  tagIds: [],
}));
