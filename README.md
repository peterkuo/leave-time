# Leave Time (Backward Departure Planner)

A calm, offline-first static web app that calculates backward from your target arrival time to show your exact wake-up and leave-by schedule.

- **Status:** `v001 · Beta` (local build & verification completed; awaiting GitHub publishing queue)
- **Planned Pages URL:** `https://peterkuo.github.io/leave-time/`
- **Public App Directory:** `https://peterkuo.github.io/webApps/`

## Features

- **Backward Schedule Calculator:** Set a 24-hour target arrival time (auto/today/tomorrow) and immediately see your **Leave home by** and **Wake up by** times with tabular numbers and automatic previous-day wrap-around detection.
- **Editable & Reorderable Timeline:** Add, remove (with undo toast), rename, switch phase type (`Home`, `Transit`, `Buffer`), tune minutes via `−5`/`+5`, numeric input, or slider, and reorder stages via drag handles or arrow buttons.
- **Quick Templates:** One-tap presets for Workday, High-speed rail, International flight, and Date night.
- **Offline `.ics` Calendar Export:** Generates RFC 5545 calendar events with wake-up, leave-by (`-10m` and `0m` alarms), arrival, and stage blocks completely in the browser.
- **Live Countdown Mode:** Real-clock or step-1 simulation countdown with progress bar, next-stage preview, pause/skip, and optional gentle chime.
- **Shareable Plan Links (R053 / R102):** Shares a readable summary plus `#` fragment link without silently overwriting the recipient's saved schedule.
- **Languages:** Complete `en` and `zh-TW` interface in Beta v001 with safe English fallback across the 18 standard locale codes; localized app names included for all 18 locales in `tools/directory-names.json`.

## Platforms & Offline Use

- Works on phones, tablets, and desktops (responsive layout, ≥ 44px touch targets).
- **Add to Home Screen:** Safari Share → Add to Home Screen (iPhone/iPad) or Chrome ⋮ → Install / Add to Home screen (Android).
- **Offline HTML:** Open Help (`?`) → Download offline HTML (or press `Ctrl+S` / `⌘S`) to save a fixed single-file copy (`offline.html`).

## Privacy & Analytics

- All schedules and preferences stay in your browser `localStorage` with zero accounts and zero uploads.
- On the official GitHub Pages URL only, page views use GoatCounter (`https://taione.goatcounter.com/count`) with fixed path `/leave-time/` and no URL parameters, inputs, or offline tracking.
- Feedback link in Help (`?`) points to `https://peterkuo.github.io/webApps/feedback/` and opens only when clicked.

## Development & Verification

```bash
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
```

## Author & License

I write under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

Licensed under the [MIT License](./LICENSE).
