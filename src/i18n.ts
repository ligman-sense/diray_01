import i18next from "i18next";
import { initReactI18next } from "react-i18next";
void i18next
  .use(initReactI18next)
  .init({
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    resources: {
      en: {
        translation: {
          Today: "Today",
          Calendar: "Calendar",
          Timeline: "Timeline",
          Map: "Map",
          Gallery: "Gallery",
          "On this day": "On this day",
          Search: "Search",
          Stats: "Stats",
          Settings: "Settings",
          "New entry": "New entry",
        },
      },
    },
  });
