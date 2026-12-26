"""RAG-powered assistant: Flask + ChromaDB + Anthropic API."""
import json
import os
import re
from pathlib import Path

import anthropic
import chromadb
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory

load_dotenv()

BASE = Path(__file__).parent
DOCS_DIR = BASE / "docs"
DB_DIR = BASE / "chroma_db"
MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-5-5")
TOP_K = 4

app = Flask(__name__, static_folder="static")

# ---------- Retrieval pipeline: chunk -> embed -> index ----------
chroma = chromadb.PersistentClient(path=str(DB_DIR))
collection = chroma.get_or_create_collection("docs")  # uses Chroma's built-in embedding model


def chunk_markdown(text: str):
    """Split on markdown headings so each chunk is one coherent section."""
    parts = re.split(r"\n(?=## )", text)
    return [p.strip() for p in parts if len(p.strip()) > 40]


def build_index():
    ids, docs, metas = [], [], []
    for path in sorted(DOCS_DIR.glob("*.md")):
        title = path.stem
        for i, chunk in enumerate(chunk_markdown(path.read_text(encoding="utf-8"))):
            ids.append(f"{title}-{i}")
            docs.append(chunk)
            metas.append({"source": path.name})
    if ids:
        collection.upsert(ids=ids, documents=docs, metadatas=metas)
    return len(ids)


if collection.count() == 0:
    build_index()


def retrieve(question: str):
    res = collection.query(query_texts=[question], n_results=TOP_K)
    hits = []
    for doc, meta, dist in zip(res["documents"][0], res["metadatas"][0], res["distances"][0]):
        hits.append({"text": doc, "source": meta["source"], "distance": dist})
    return hits


# ---------- Prompt engineering ----------
SYSTEM_PROMPT = """You are Pip Support, the documentation assistant for Quillfern Robotics.

RULES
1. Answer ONLY using the numbered CONTEXT passages provided. Never use outside knowledge for product facts.
2. If the context does not contain the answer, set "grounded" to false and say you don't have that information in the documentation. Do not guess.
3. Be concise (1-4 sentences) and friendly.
4. Respond with a single JSON object and nothing else, with keys:
   "answer" (string), "grounded" (boolean), "sources" (array of file names you actually used).

EXAMPLES
Question: How long does a full charge take?
{"answer": "A full charge on the magnetic dock takes 95 minutes.", "grounded": true, "sources": ["quillfern_setup.md"]}

Question: What is the price of the Pip-3?
{"answer": "I don't have pricing information in the documentation I can see.", "grounded": false, "sources": []}
"""


def build_user_message(question, hits):
    context = "\n\n".join(f"[{i + 1}] (file: {h['source']})\n{h['text']}" for i, h in enumerate(hits))
    return f"CONTEXT:\n{context}\n\nQuestion: {question}"


def parse_json(text):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.S)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
    return {"answer": text.strip(), "grounded": False, "sources": []}


# ---------- Routes ----------
@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/health")
def health():
    return jsonify(status="ok", chunks=collection.count())


@app.post("/api/chat")
def chat():
    data = request.get_json(silent=True) or {}
    question = (data.get("question") or "").strip()
    if not question:
        return jsonify(error="Please enter a question."), 400
    if len(question) > 500:
        return jsonify(error="Question too long (max 500 characters)."), 400
    if not os.environ.get("ANTHROPIC_API_KEY"):
        return jsonify(error="Server is missing ANTHROPIC_API_KEY."), 500

    hits = retrieve(question)
    try:
        client = anthropic.Anthropic()
        msg = client.messages.create(
            model=MODEL,
            max_tokens=500,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": build_user_message(question, hits)}],
        )
        result = parse_json(msg.content[0].text)
    except anthropic.APIError as e:
        return jsonify(error=f"The AI service failed: {getattr(e, 'message', str(e))}"), 502
    except Exception as e:  # noqa: BLE001
        return jsonify(error=f"Unexpected error: {e}"), 500

    result["retrieved"] = [{"source": h["source"], "text": h["text"]} for h in hits]
    return jsonify(result)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)
