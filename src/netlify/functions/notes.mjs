import { getStore } from "@netlify/blobs";

const STORE_NAME = "w2r-shared-notes";
const NOTES_KEY = "notes-list";

const BASE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: BASE_HEADERS
  });
}

function sanitizeText(val, maxLen = 4000) {
  if (typeof val !== "string") return "";
  return val.replace(/\r\n/g, "\n").trim().slice(0, maxLen);
}

async function readNotes(store) {
  try {
    const data = await store.get(NOTES_KEY, { type: "json" });
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: BASE_HEADERS });
  }

  let store;
  try {
    store = getStore({ name: STORE_NAME, consistency: "strong" });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: "Netlify Blobs database is unavailable in this environment.",
        details: err?.message || String(err)
      },
      503
    );
  }

  try {
    // GET: Fetch all shared notes
    if (req.method === "GET") {
      const notes = await readNotes(store);
      return jsonResponse({
        ok: true,
        storage: "netlify-blobs",
        notes
      });
    }

    // POST: Create a new shared note
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const content = sanitizeText(body.content, 8000);
      if (!content) {
        return jsonResponse({ ok: false, error: "Note content cannot be empty." }, 400);
      }

      const title = sanitizeText(body.title, 160);
      const author = sanitizeText(body.author, 60) || "Anonymous";
      const sectionId = sanitizeText(body.sectionId, 120) || "general";
      const sectionTitle = sanitizeText(body.sectionTitle, 180) || "General / Whole Paper";

      const notes = await readNotes(store);
      const now = new Date().toISOString();
      const newNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        title,
        content,
        sectionId,
        sectionTitle,
        author,
        createdAt: now,
        updatedAt: null,
        updatedBy: null
      };

      const updatedNotes = [newNote, ...notes].slice(0, 500);
      await store.setJSON(NOTES_KEY, updatedNotes);

      return jsonResponse(
        {
          ok: true,
          storage: "netlify-blobs",
          note: newNote,
          notes: updatedNotes
        },
        201
      );
    }

    // PUT: Edit an existing shared note (open collaboration: anyone can edit)
    if (req.method === "PUT") {
      const body = await req.json().catch(() => ({}));
      const id = sanitizeText(body.id, 120);
      const content = sanitizeText(body.content, 8000);

      if (!id) {
        return jsonResponse({ ok: false, error: "Missing note id." }, 400);
      }
      if (!content) {
        return jsonResponse({ ok: false, error: "Note content cannot be empty." }, 400);
      }

      const notes = await readNotes(store);
      const idx = notes.findIndex((n) => n && n.id === id);
      if (idx === -1) {
        return jsonResponse({ ok: false, error: "Note not found (it may have been deleted)." }, 404);
      }

      const existing = notes[idx];
      const editor = sanitizeText(body.editor || body.author, 60) || "Anonymous";
      const updatedNote = {
        ...existing,
        title: body.title !== undefined ? sanitizeText(body.title, 160) : existing.title,
        content,
        sectionId: body.sectionId !== undefined ? sanitizeText(body.sectionId, 120) || "general" : existing.sectionId,
        sectionTitle:
          body.sectionTitle !== undefined
            ? sanitizeText(body.sectionTitle, 180) || "General / Whole Paper"
            : existing.sectionTitle,
        updatedAt: new Date().toISOString(),
        updatedBy: editor
      };

      const updatedNotes = [...notes];
      updatedNotes[idx] = updatedNote;
      await store.setJSON(NOTES_KEY, updatedNotes);

      return jsonResponse({
        ok: true,
        storage: "netlify-blobs",
        note: updatedNote,
        notes: updatedNotes
      });
    }

    // DELETE: Remove a shared note
    if (req.method === "DELETE") {
      const url = new URL(req.url);
      let id = sanitizeText(url.searchParams.get("id"), 120);
      if (!id) {
        const body = await req.json().catch(() => ({}));
        id = sanitizeText(body.id, 120);
      }
      if (!id) {
        return jsonResponse({ ok: false, error: "Missing note id." }, 400);
      }

      const notes = await readNotes(store);
      const updatedNotes = notes.filter((n) => n && n.id !== id);
      await store.setJSON(NOTES_KEY, updatedNotes);

      return jsonResponse({
        ok: true,
        storage: "netlify-blobs",
        notes: updatedNotes
      });
    }

    return jsonResponse({ ok: false, error: "Method not allowed." }, 405);
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: "Failed to process note request.",
        details: err?.message || String(err)
      },
      500
    );
  }
};
