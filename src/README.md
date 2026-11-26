# Wound2Romance — Live Research Reader

A zero-backend, responsive web reader that fetches `docs/main.docx` directly from [`Ironash01/research_wound2romance`](https://github.com/Ironash01/research_wound2romance) and adapts to both mobile and tablet/desktop screens.

## Features
- **Automatic & Manual Word Formatting Retention (`docx-preview`):** On tablet and desktop viewports (`>=768px`), **Auto** mode automatically renders the original Microsoft Word page layout, margins, fonts, spacing, headers/footers, and tables. Users can also manually toggle between **Auto**, **Mobile View**, and **Word Format** anytime, plus adjust page zoom (`Fit`, `100%`, `115%`).
- **Mobile-Friendly Sectioning (`Mammoth.js`):** On mobile phones (`<768px`) or when **Mobile View** is chosen, the manuscript is parsed into clean, reflowable cards with APA 7th hanging indents, horizontal-scroll tables, and **All** vs. **Focus** reading modes.
- **Live GitHub Sync & Section Navigation:** Section pills, Table of Contents drawer, and live keyword search work across both **Mobile View** and **Word Format** modes.

## Deploy to Netlify
1. **Drag-and-Drop (Fastest):** Go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag this extracted folder onto the page.
2. **Git-Connected Deploy:** Push these files to a repository (or subfolder) and set the Netlify **Publish directory** to `.` (or your subfolder).
