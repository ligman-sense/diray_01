import SunCalc from "suncalc";
import {
  dateObject,
  localDate,
  type Entry,
  type Settings,
} from "../data/types";
export type ContextItem = { label: string; value: string };
export interface IntegrationProvider {
  id: string;
  label: string;
  load(
    entry: Entry,
    settings: Settings,
    signal: AbortSignal,
  ): Promise<ContextItem[]>;
}
const time = (date: Date) =>
  Number.isNaN(+date)
    ? "Unavailable at this latitude"
    : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const observances: Record<string, string> = {
  "01-01": "New Year’s Day",
  "02-02": "World Wetlands Day",
  "02-21": "International Mother Language Day",
  "03-08": "International Women’s Day",
  "03-20": "International Day of Happiness",
  "03-22": "World Water Day",
  "04-22": "Earth Day",
  "04-23": "World Book Day",
  "05-20": "World Bee Day",
  "06-05": "World Environment Day",
  "06-21": "International Day of Yoga",
  "07-30": "International Day of Friendship",
  "08-12": "International Youth Day",
  "09-08": "International Literacy Day",
  "09-21": "International Day of Peace",
  "10-01": "International Coffee Day",
  "10-10": "World Mental Health Day",
  "11-13": "World Kindness Day",
  "12-10": "Human Rights Day",
};
export function eventsForDay(raw: string, date: string) {
  return raw
    .replace(/\r?\n[ \t]/g, "")
    .split("BEGIN:VEVENT")
    .slice(1)
    .flatMap((block) => {
      const event = block.split("END:VEVENT")[0];
      const start = event.match(/^DTSTART[^:\n]*:([^\r\n]+)/m)?.[1];
      const title = event.match(/^SUMMARY[^:\n]*:([^\r\n]+)/m)?.[1];
      if (!start || !title || start.slice(0, 8) !== date.replaceAll("-", ""))
        return [];
      return [
        {
          label:
            start.length >= 13
              ? start.slice(9, 11) + ":" + start.slice(11, 13)
              : "All day",
          value: title.replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " "),
        },
      ];
    });
}
export async function weather(entry: Entry, signal?: AbortSignal) {
  const { lat, lng } = entry.location ?? {};
  if (lat === undefined || lng === undefined)
    throw Error("Coordinates required");
  if (entry.date > localDate()) throw Error("Date is in the future");
  const host =
    entry.date < localDate(new Date(Date.now() - 5 * 86400000))
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast";
  const url = new URL(host);
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    start_date: entry.date,
    end_date: entry.date,
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    timezone: "auto",
  }).toString();
  const r = await fetch(url, { signal });
  if (!r.ok) throw Error();
  const body = (await r.json()) as {
    daily?: {
      weather_code: (number | null)[];
      temperature_2m_max: (number | null)[];
      temperature_2m_min: (number | null)[];
    };
  };
  const daily = body.daily,
    code = daily?.weather_code[0],
    high = daily?.temperature_2m_max[0],
    low = daily?.temperature_2m_min[0];
  if (code == null || high == null || low == null) throw Error();
  const description =
    code === 0
      ? "Clear"
      : code < 4
        ? "Cloudy"
        : code < 50
          ? "Fog"
          : code < 70
            ? "Rain"
            : code < 80
              ? "Snow"
              : code < 90
                ? "Showers"
                : "Thunderstorms";
  return { description, high, low };
}
export const integrations: IntegrationProvider[] = [
  {
    id: "sun",
    label: "Sun and moon",
    async load(entry) {
      const date = dateObject(entry.date),
        phase = SunCalc.getMoonIllumination(date).phase;
      const names = [
        "New moon",
        "Waxing crescent",
        "First quarter",
        "Waxing gibbous",
        "Full moon",
        "Waning gibbous",
        "Last quarter",
        "Waning crescent",
      ];
      const items = [
        { label: "Moon phase", value: names[Math.round(phase * 8) % 8] },
      ];
      if (
        entry.location?.lat !== undefined &&
        entry.location.lng !== undefined
      ) {
        const { sunrise, sunset } = SunCalc.getTimes(
          date,
          entry.location.lat,
          entry.location.lng,
        );
        items.push(
          { label: "Sunrise", value: time(sunrise) },
          { label: "Sunset", value: time(sunset) },
        );
      }
      return items;
    },
  },
  {
    id: "days",
    label: "Days of the year",
    async load(entry) {
      const value = observances[entry.date.slice(5)];
      return value ? [{ label: "Observance", value }] : [];
    },
  },
  {
    id: "calendar",
    label: "Calendar appointments",
    async load(entry, settings, signal) {
      let text = settings.icsContent;
      if (settings.icsUrl) {
        const url = new URL(settings.icsUrl);
        if (url.protocol !== "https:") throw Error();
        const response = await fetch(url, { signal });
        if (!response.ok) throw Error();
        text += "\n" + (await response.text());
      }
      return eventsForDay(text, entry.date);
    },
  },
  {
    id: "github",
    label: "GitHub commits",
    async load(entry, settings, signal) {
      if (!/^[\w-]+$/.test(settings.github)) return [];
      const query = new URLSearchParams({
        q: "author:" + settings.github + " author-date:" + entry.date,
        per_page: "30",
      });
      const response = await fetch(
        "https://api.github.com/search/commits?" + query,
        { signal, headers: { Accept: "application/vnd.github+json" } },
      );
      if (!response.ok) throw Error();
      const body = (await response.json()) as {
        items: {
          repository: { full_name: string };
          commit: { message: string };
        }[];
      };
      return body.items.map((i) => ({
        label: i.repository.full_name,
        value: i.commit.message.split("\n")[0],
      }));
    },
  },
  {
    id: "lastfm",
    label: "Last.fm scrobbles",
    async load(entry, settings, signal) {
      if (!settings.lastfmKey || !settings.lastfmUser) return [];
      const start = dateObject(entry.date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const query = new URLSearchParams({
        method: "user.getrecenttracks",
        user: settings.lastfmUser,
        api_key: settings.lastfmKey,
        format: "json",
        from: String(+start / 1000),
        to: String(+end / 1000),
        limit: "40",
      });
      const response = await fetch(
        "https://ws.audioscrobbler.com/2.0/?" + query,
        { signal },
      );
      if (!response.ok) throw Error();
      const data = (await response.json()) as {
        recenttracks?: {
          track: {
            name: string;
            artist: { "#text": string };
            date?: unknown;
          }[];
        };
      };
      if (!data.recenttracks) throw Error();
      return data.recenttracks.track
        .filter((t) => t.date)
        .map((t) => ({ label: t.artist["#text"], value: t.name }));
    },
  },
];
export const integrationStubs = [
  "Strava",
  "Apple Health",
  "Health Connect",
  "Facebook",
  "Untappd",
  "Trakt",
  "Microsoft To Do",
  "Google Timeline",
];
