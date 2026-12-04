# RAG Chunk Explorer — Small-to-Big Retrieval Studio

An interactive **Parent-Child Document Chunking & Small-to-Big Retrieval** application built with **FastAPI** (`backend/`) and **Next.js** (`frontend/`).

Instead of sending tiny, fragmented text chunks to an LLM, Small-to-Big retrieval indexes small, breadcrumb-enriched child snippets for high-precision semantic search and expands matched hits back into their full, deduplicated parent Markdown sections.

---

## Architecture

- **`backend/`** — FastAPI server (`http://127.0.0.1:8000`)
  - Splits Markdown documents into logical **Parent** sections using `MarkdownHeaderTextSplitter` (`#` → `Domaine`, `##` → `Section`).
  - Splits each parent into overlapping **Child** snippets using `RecursiveCharacterTextSplitter` and prepends a `[Domaine > Section]` breadcrumb.
  - Embeds and ranks child snippets with `SentenceTransformer("all-MiniLM-L6-v2")` and NumPy cosine similarity.
  - Deduplicates `parent_id`s via `retrieve_parent_contexts()` to return complete parent sections for the LLM.
- **`frontend/`** — Next.js 16 (App Router, TypeScript, Tailwind CSS v4) client (`http://localhost:3000`)
  - Search-first UI with live backend connection status, tuning sliders (`chunk_size`, `chunk_overlap`, `top_k`), source Markdown editor, LLM context spotlight with copy button, and synchronized parent-child hover highlighting.
  - Proxies requests via `src/app/api/rag/route.ts` to the FastAPI backend.

---

## Project Structure

```text
rag-chunk-explorer/
├── backend/
│   ├── main.py              # FastAPI app, chunking, embedding search & parent retrieval
│   ├── requirements.txt     # fastapi, uvicorn, langchain-text-splitters, sentence-transformers, numpy
│   └── .gitignore
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── api/rag/route.ts   # Next.js API proxy to FastAPI (:8000)
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── components/
│   │   │   └── RagExplorer.tsx    # Small-to-Big RAG Studio UI
│   │   └── lib/
│   │       └── types.ts           # Shared TypeScript types
│   └── package.json
└── README.md
```

---

## Getting Started

### Prerequisites

- **Python 3.10+**
- **Node.js 20+** and **npm**

### 1. Start the Backend (`backend/`)

**Windows (CMD):**
```cmd
cd backend
python -m venv venv
venv\Scripts\activate.bat
python -m pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

> **Note:** On the first semantic search query, `sentence-transformers` downloads `all-MiniLM-L6-v2` (~90 MB) and caches it locally. Subsequent queries run in milliseconds.

### 2. Start the Frontend (`frontend/`)

In a separate terminal:
```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000`** in your browser.

---

## Backend API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check (`{"status": "ok"}`) |
| `GET` | `/default-document` | Returns the default sample Markdown document |
| `POST` | `/retrieve` | Runs parent-child splitting, semantic search, and parent deduplication |

### Example `POST /retrieve` Payload

```json
{
  "markdown": "# Policy\n## 1. Passwords\nPasswords must be at least 14 characters...",
  "chunk_size": 120,
  "chunk_overlap": 25,
  "query": "password length requirement",
  "top_k": 2
}
```
