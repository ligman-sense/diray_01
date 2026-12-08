import { displayDate } from "../data/days";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin } from "lucide-react";
import { Button, Empty } from "../design/ui";
import { Heading, useEntries } from "./Views";
export default function MapView() {
  const entries = useEntries();
  const located = entries.filter((e) => e.location?.name);
  const [tiles, setTiles] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const coords = located.filter(
    (e) => Number.isFinite(e.location?.lat) && Number.isFinite(e.location?.lng),
  );
  const key = JSON.stringify(
    coords.map((e) => [
      e.id,
      e.location?.lat,
      e.location?.lng,
      e.title,
      e.location?.name,
    ]),
  );
  useEffect(() => {
    if (!surface.current) return;
    const points = JSON.parse(key) as [
      string,
      number,
      number,
      string,
      string,
    ][];
    if (!points.length) return;
    const map = L.map(surface.current, { scrollWheelZoom: false }).setView(
      [points[0][1], points[0][2]],
      7,
    );
    if (tiles)
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);
    for (const [id, lat, lng, title, name] of points) {
      const link = document.createElement("a");
      link.href = "/entry/" + encodeURIComponent(id);
      link.textContent = title || name;
      L.circleMarker([lat, lng], {
        radius: 8,
        color: "#24483f",
        fillColor: "#6aa389",
        fillOpacity: 0.85,
      })
        .bindPopup(link)
        .addTo(map);
    }
    if (points.length > 1)
      map.fitBounds(
        points.map((p) => [p[1], p[2]]),
        { padding: [25, 25], maxZoom: 12 },
      );
    return () => {
      map.remove();
    };
  }, [key, tiles]);
  return (
    <section className="page stack">
      <Heading title="Map" description="See where your entries took place." />
      {located.length ? (
        <>
          {coords.length > 0 && (
            <>
              <div className="row">
                <Button aria-pressed={tiles} onClick={() => setTiles(!tiles)}>
                  {tiles ? "Hide map tiles" : "Load OpenStreetMap tiles"}
                </Button>
                <span className="muted small">
                  Tiles use a network connection and reveal the viewed area.
                </span>
              </div>
              <div
                ref={surface}
                className="map-surface"
                aria-label="Journal map"
              />
            </>
          )}
          <section className="card stack">
            <h2>Places</h2>
            {[
              ...new Set(
                located.flatMap((e) =>
                  e.location?.country ? [e.location.country] : [],
                ),
              ),
            ].map((name) => (
              <span className="chip" key={name}>
                {name}
              </span>
            ))}
            {located.slice(0, 100).map((e) => (
              <div className="row spread" key={e.id}>
                <span>{e.location?.name}</span>
                <Link to={"/entry/" + e.id}>
                  {e.title || displayDate(e.date)}
                </Link>
              </div>
            ))}
          </section>
        </>
      ) : (
        <Empty
          icon={MapPin}
          title="No places yet"
          description="Add a place to a journal entry to start your map."
        />
      )}
    </section>
  );
}
