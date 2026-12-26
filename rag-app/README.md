# ClubDesk: a RAG-powered AI app

Ask questions about a (fictional) robotics club handbook. Answers come only from the files in `docs/`.

## Deploy
1. Create a free API key at https://aistudio.google.com/apikey
2. Upload these files to a GitHub repository.
3. On https://vercel.com choose Add New > Project and import the repository (Framework Preset: Other).
4. Add the environment variable `GEMINI_API_KEY`, then click Deploy.

Optional variables: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `GEMINI_EMBED_MODEL` (default `gemini-embedding-001`).

## How it works
1. `lib/rag.js` splits each document into one chunk per section (max about 900 characters).
2. Each chunk is embedded with Gemini and kept in an in-memory vector index.
3. The question is embedded and the 4 closest chunks are found by cosine similarity.
4. `lib/prompt.js` sends those chunks with a system prompt, two few-shot examples and a JSON schema.
5. The UI shows the answer, its sources and the retrieved passages.

## Test questions
| Question | Expected |
|---|---|
| How much is the joining fee for first-years? | 400 rupees |
| Where do I put a swollen battery? | Sand bucket beside the door, and report it |
| What is the late fee for borrowed kits? | 20 rupees per kit per day |
| Who is the prime minister of India? | Not found in the handbook |

## Use your own documents
Replace the files in `docs/` with your own `.md` or `.txt` files, then update the club name in `lib/prompt.js` and `public/index.html`.

## Limitations
- The index is rebuilt after a cold start. A large document set would need a hosted vector database.
- Each question is answered on its own; there is no chat memory.
