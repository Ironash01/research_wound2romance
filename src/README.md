# Wound2Romance — Live Research Reader

A responsive web reader that fetches `docs/main.docx` directly from [`Ironash01/research_wound2romance`](https://github.com/Ironash01/research_wound2romance), adapts cleanly to mobile and tablet/desktop viewports, and includes a shared collaborative note system backed by **Netlify Blobs** (Netlify's built-in persistent storage).

## Features
- **Collaborative Shared Notes (`Netlify Blobs` + `netlify/functions/notes.mjs`):** Click the **Notes** icon in the top-right header bar to open the Shared Notes drawer. Everyone viewing the site can post new notes, tag specific paper sections (clicking a tag jumps straight to that section), and edit or delete existing notes stored in Netlify's strongly-consistent database.
- **Strict Word Heading Sectioning (`Mammoth.js`):** Splits the document into navigable sections **strictly** on Microsoft Word `Heading 1` and `Heading 2` styles.
- **Automatic & Manual Word Formatting Retention (`docx-preview`):** On tablet and desktop viewports (`>=768px`), **Auto** mode renders the original Microsoft Word page layout, margins, fonts, spacing, headers/footers, and tables.

## Deploy to Netlify
Because the shared note system uses a serverless Netlify Function (`netlify/functions/notes.mjs`) and `@netlify/blobs`, deploy using **either**:
1. **Git-Connected Deploy (Recommended):** Push this folder to your GitHub repository connected to Netlify. Netlify will automatically run `npm install`, build the function, and provision the Netlify Blobs database with zero extra configuration.
2. **Netlify CLI Deploy:** Run `npm install` and `netlify deploy --prod` inside this folder.
