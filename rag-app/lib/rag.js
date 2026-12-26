// Retrieval pipeline: load -> chunk -> embed -> in-memory vector index -> cosine search.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { embed, generate } from './gemini.js';
import { SYSTEM_PROMPT, RESPONSE_SCHEMA, buildUserPrompt } from './prompt.js';

const DOCS_DIR = path.join(process.cwd(), 'docs');
const MAX_CHARS = 900;
const TOP_K = 4;

// One chunk per "##" section; long sections are split by paragraph.
export function chunkMarkdown(file, markdown) {
  const title = markdown.match(/^# (.+)$/m)?.[1] ?? file;
  const chunks = [];
  for (const section of markdown.split(/^(?=## )/m)) {
    const heading = section.match(/^## (.+)$/m)?.[1];
    const body = section.replace(/^#{1,2} .+$/gm, '').trim();
    if (!body) continue;
    const label = heading ? `${title} > ${heading}` : title;

    let buffer = '';
    const push = () => {
      if (buffer) chunks.push({ file, label, text: `${label}\n${buffer}` });
      buffer = '';
    };
    for (const paragraph of body.split(/\n\s*\n/)) {
      for (let i = 0; i < paragraph.length; i += MAX_CHARS) {
        const piece = paragraph.slice(i, i + MAX_CHARS);
        if (buffer.length + piece.length > MAX_CHARS) push();
        buffer += (buffer ? '\n\n' : '') + piece;
      }
    }
    push();
  }
  return chunks;
}

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

async function buildIndex() {
  const files = (await readdir(DOCS_DIR)).filter((f) => /\.(md|txt)$/.test(f)).sort();
  const chunks = [];
  for (const file of files) {
    chunks.push(...chunkMarkdown(file, await readFile(path.join(DOCS_DIR, file), 'utf8')));
  }
  if (!chunks.length) throw new Error('No documents found in docs/.');
  const vectors = await embed(chunks.map((c) => c.text), 'RETRIEVAL_DOCUMENT');
  return chunks.map((c, i) => ({ ...c, id: i + 1, vector: vectors[i] }));
}

// Built on the first request, then reused while the server instance stays warm.
let indexPromise;
function getIndex() {
  indexPromise ??= buildIndex().catch((error) => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

export async function ask(question) {
  const index = await getIndex();
  const [queryVector] = await embed([question], 'RETRIEVAL_QUERY');
  const top = index
    .map((c) => ({ ...c, score: cosine(queryVector, c.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K);

  const result = await generate(SYSTEM_PROMPT, buildUserPrompt(question, top), RESPONSE_SCHEMA);
  const used = new Set(result.found ? result.sources : []);
  return {
    answer: String(result.answer),
    found: Boolean(result.found),
    retrieved: top.map((c) => ({
      id: c.id,
      file: c.file,
      label: c.label,
      text: c.text,
      score: Number(c.score.toFixed(3)),
      cited: used.has(c.id),
    })),
  };
}
