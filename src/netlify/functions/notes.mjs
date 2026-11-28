import { getStore } from "@netlify/blobs";

const STORE_NAME = "research-notes";
const NOTES_KEY = "all-notes";

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

export default async (req) => {
  if (req.method === "OPTIONS") {
    return jsonResponse({ ok: true }, 204);
  }

  const store = getStore({ name: STORE_NAME, consistency: "strong" });
  const existing = (await store.get(NOTES_KEY, { type: "json" })) || [];
  const notes = Array.isArray(existing) ? existing : [];

  if (req.method === "GET") {
    return jsonResponse(notes, 200);
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const url = new URL(req.url);
  const queryId = url.searchParams.get("id");

  if (req.method === "POST") {
    const text = (body.text ?? body.content ?? "").trim();
    if (!text) {
      return jsonResponse({ error: "Note text is required." }, 400);
    }

    const now = new Date().toISOString();
    const newNote = {
      id: crypto.randomUUID(),
      author: (body.author || "Anonymous").trim().slice(0, 60),
      section: (body.section || "Whole Paper").trim(),
      text,
      content: text,
      createdAt: now,
      updatedAt: now
    };

    notes.unshift(newNote);
    await store.setJSON(NOTES_KEY, notes);
    return jsonResponse(newNote, 201);
  }

  if (req.method === "PUT") {
    const id = queryId || body.id;
    if (!id) {
      return jsonResponse({ error: "Note id is required." }, 400);
    }

    const idx = notes.findIndex((n) => n.id === id);
    if (idx === -1) {
      return jsonResponse({ error: "Note not found." }, 404);
    }

    const updatedText = (body.text ?? body.content ?? notes[idx].text ?? "").trim();
    if (!updatedText) {
      return jsonResponse({ error: "Note text cannot be empty." }, 400);
    }

    notes[idx] = {
      ...notes[idx],
      author: body.author ? body.author.trim().slice(0, 60) : notes[idx].author,
      section: body.section ? body.section.trim() : notes[idx].section,
      text: updatedText,
      content: updatedText,
      updatedAt: new Date().toISOString()
    };

    await store.setJSON(NOTES_KEY, notes);
    return jsonResponse(notes[idx], 200);
  }

  if (req.method === "DELETE") {
    const id = queryId || body.id;
    if (!id) {
      return jsonResponse({ error: "Note id is required." }, 400);
    }

    const filtered = notes.filter((n) => n.id !== id);
    await store.setJSON(NOTES_KEY, filtered);
    return jsonResponse({ deleted: id }, 200);
  }

  return jsonResponse({ error: "Method not allowed." }, 405);
};
