import {
  CalendarDays,
  Clock3,
  Images,
  MapPin,
  Search,
  Settings2,
  ChartNoAxesCombined,
  History,
} from "lucide-react";
export const routes = [
  { path: "/", label: "Calendar", icon: CalendarDays },
  { path: "/timeline", label: "Timeline", icon: Clock3 },
  { path: "/map", label: "Map", icon: MapPin },
  { path: "/gallery", label: "Gallery", icon: Images },
  { path: "/memories", label: "On this day", icon: History },
  { path: "/search", label: "Search", icon: Search },
  { path: "/stats", label: "Stats", icon: ChartNoAxesCombined },
  { path: "/settings", label: "Settings", icon: Settings2 },
];
