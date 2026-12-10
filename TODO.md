# VB Diary TODO

## VB Diary v2

- [x] Keep Calendar, Today, and New Entry as the entry points for writing. Verify autosave and empty drafts.
- [x] Retain search, filters, favorites, tags, timeline, calendar markers, On This Day, and statistics.
- [x] Remove the app’s cloud sync providers and keep local file import and export.
- [x] Add portable JSON import and export with date validation, merge preview, and duplicate detection.
- [x] Add the four-digit keypad and verified credential change.
- [ ] Verify offline writing and file backup and restore on a physical Android device.

## Portable JSON import and export

Use **VB Diary JSON** to exchange plain text entries and metadata with other apps. The web guide documents the supported fields.

### Required behavior

- Read each entry's own `date` and import it to that calendar date. Never assign every imported entry to the date currently open in the app or to today's date.
- Require dates in ISO `YYYY-MM-DD` form so dates such as `03/04/2024` cannot be interpreted ambiguously. Continue displaying dates in the app as `DD/MM/YYYY`.
- Preserve one-entry-per-date. If the import contains multiple entries for a date, combine their text in source order. If the app already has an entry for that date, append imported text and retain existing content and attachments.
- Skip exact duplicates on repeated imports and show a preview with entry count, invalid dates, duplicate count, and dates that will be combined.
- Keep this as a preview-and-confirm import. Do not replace the journal or silently discard existing text.

### JSON format

```json
{
  "format": "vb-diary-migration",
  "version": 1,
  "entries": [
    {
      "date": "2024-03-16",
      "title": "A day worth remembering",
      "text": "We took the train to the coast.\nThe evening was quiet and beautiful.",
      "tags": ["travel", "family"],
      "rating": 4,
      "location": "Brighton, UK",
      "createdAt": "2024-03-16T18:30:00Z"
    },
    {
      "date": "2024-03-17",
      "title": "Sunday notes",
      "text": "A separate entry for the following date."
    }
  ]
}
```

`date` and `text` are required. `title`, `tags`, `rating`, `location`, and `createdAt` are optional. `rating` is an integer from 1 to 5. `createdAt` is optional metadata in ISO 8601 form and is not shown as an entry time. Attachments can be added in a later format revision or imported alongside a ZIP package.

The importer must map the first entry to 16/03/2024 and the second entry to 17/03/2024. The import's date mapping comes from each object's `date` field.
