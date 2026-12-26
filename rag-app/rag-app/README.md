# Pip Support: RAG-Powered AI App

A chat assistant grounded in a document set (the fictional "Quillfern Pip-3 robot" product docs in `docs/`).

## How it works
1. **Chunk**: each markdown file is split by `##` heading into small sections.
2. **Embed + index**: chunks are embedded (Chroma's built-in MiniLM model) and stored in a Chroma vector store.
3. **Retrieve**: the user's question is embedded and the top 4 chunks are fetched.
4. **Generate**: a system prompt (rules + few-shot examples + JSON output) tells Claude to answer ONLY from the retrieved context, and to say "I don't know" otherwise.
5. **UI**: Flask serves a chat page with a loading state, error handling, sources and a "Retrieved passages" panel.

## Run locally
```
pip install -r requirements.txt
cp .env.example .env   # then put your real ANTHROPIC_API_KEY in .env
python app.py
```

## Deploy on Render
1. Push this folder to a GitHub repo (`.env` is git-ignored).
2. Render > New > Web Service > connect the repo (it picks up `render.yaml`).
3. Add the env var `ANTHROPIC_API_KEY` in the Render dashboard.
4. Deploy, then open the URL. First load is slow (the embedding model downloads once).

## Questions to prove retrieval works
Only the docs can answer these:
- What does error E-42 mean? (microphone array failure)
- What colour is the ring light when Pip-3 is fully charged? (solid green)
- What is the restocking fee on opened units? (15%)
- How much can the Pip Cargo Tray carry? (250 grams)
- Where is the support team based? (Gdansk, Poland)
- What is the price of the Pip-3? (not in docs, so it should say it doesn't know)

To use your own documents, replace the files in `docs/` with your own `.md` files and delete the `chroma_db/` folder.
