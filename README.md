# GlucoTrace

A static, privacy-first web application for importing **LibreView** glucose CSV exports, logging meals and insulin doses locally, and visualizing post-meal glycemic trends and correlations.

All CSV parsing, Insulin-on-Board (IOB) modeling, and correlation analytics run 100% client-side in your browser and persist to `localStorage`—no backend server or database required.

## Features

- **LibreView CSV Import (`mg/dL` & `mmol/L`):** Automatically detects header rows, date ordering (`MM-DD-YYYY`, `DD-MM-YYYY`, or ISO), glucose units, historic/scan/strip readings, and embedded food or insulin rows. Includes an option to update CGM readings while keeping your manually logged meals and doses.
- **Interactive Glucose & IOB Timeline:** Inspect continuous glucose curves against target ranges (`70–180 mg/dL` / `3.9–10.0 mmol/L`), estimated rapid-acting Insulin-on-Board (4-hour decay curve), meal markers, and insulin doses with crosshair inspection.
- **Meal & Insulin Correlation Analyzer:**
  - **Aligned `T = 0` Post-Meal Overlay:** Compare 4-hour glycemic responses across meals aligned to pre-meal baseline.
  - **Carbs vs. Peak Spike Scatter & Regression:** Visualize correlation (`r`) and slope across carb tiers, colored by pre-bolus timing.
  - **Pre-Bolus Lead Time Analysis:** See how dosing rapid insulin before vs. after eating correlates with peak glucose excursion.
  - **Dish Impact Breakdown:** Sort individual meals or grouped repeated dishes by peak delta, `+2h` delta, and effective insulin-to-carb ratio.
- **Searchable Logbook:** Log, edit, duplicate, and filter meals, rapid/basal insulin doses, and activity notes alongside contextual CGM values.
- **Portable Backups:** Export a full JSON backup or an enriched LibreView-compatible CSV containing both CGM readings and your manual logs.

## Exporting Your Data from LibreView

1. Sign in at [libreview.com](https://www.libreview.com) with the patient or connected account credentials.
2. Open **Glucose History** and select **Download Glucose Data**.
3. Save the `.csv` file and drop it into the **Import CSV** tab in GlucoTrace.

> **Tip:** You can also download a sample 7-day LibreView CSV directly from the **Import CSV** tab to test the import workflow.

## Local Development & Static Deployment

### Prerequisites

- Node.js 20+ and npm

### Run Locally

```bash
npm install
npm run dev
```

The development server runs at `http://localhost:3000`.

### Build Static Site

```bash
npm run build
```

This outputs a static bundle to `dist/` that you can host on GitHub Pages, Cloudflare Pages, Netlify, Vercel, or any static file server.

## Medical Disclaimer

GlucoTrace is intended solely for personal data visualization and informational tracking. It is not a medical device and does not provide medical advice, diagnosis, or dosing recommendations. Always consult a qualified healthcare professional before making changes to insulin dosing or diabetes management.

## License

This project is licensed under the [MIT License](LICENSE).
