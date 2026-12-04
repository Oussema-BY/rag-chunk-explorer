import uuid
from functools import lru_cache
from typing import Any

import numpy as np
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from langchain_text_splitters import (
    MarkdownHeaderTextSplitter,
    RecursiveCharacterTextSplitter,
)
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer

DEFAULT_MARKDOWN = """# Politique de Sécurité Informatique
## 1. Gestion des Mots de Passe
Les mots de passe doivent contenir au minimum 14 caractères, incluant des majuscules, des chiffres et des symboles. Le renouvellement est obligatoire tous les 90 jours pour les comptes administrateurs. En cas de compromission suspectée, la révocation est immédiate.

## 2. Accès Distant (VPN)
Tout accès depuis l'extérieur nécessite l'activation de l'authentification multifacteur (MFA) via une clé matérielle FIDO2. Les connexions depuis des réseaux publics non chiffrés sont bloquées par défaut."""

app = FastAPI(
    title="Small-to-Big RAG API",
    description="Parent-Child Document Chunking and Small-to-Big Retrieval backend",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RetrieveRequest(BaseModel):
    markdown: str = DEFAULT_MARKDOWN
    chunk_size: int = Field(default=120, ge=20, le=2000)
    chunk_overlap: int = Field(default=25, ge=0, le=500)
    query: str = ""
    top_k: int = Field(default=2, ge=1, le=20)


@lru_cache(maxsize=1)
def get_embedding_model() -> SentenceTransformer:
    """Lazy-load the sentence-transformers model once."""
    return SentenceTransformer("all-MiniLM-L6-v2")


def build_parent_child_index(
    markdown: str, chunk_size: int, chunk_overlap: int
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    headers_to_split_on = [("#", "Domaine"), ("##", "Section")]
    parent_splitter = MarkdownHeaderTextSplitter(
        headers_to_split_on=headers_to_split_on,
        strip_headers=False,
    )
    parent_docs = parent_splitter.split_text(markdown)

    safe_overlap = min(chunk_overlap, max(0, chunk_size - 1))
    child_splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=safe_overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )

    parent_store: dict[str, dict[str, Any]] = {}
    parents_list: list[dict[str, Any]] = []
    child_index: list[dict[str, Any]] = []

    for p_doc in parent_docs:
        parent_id = str(uuid.uuid4())
        breadcrumb = " > ".join(p_doc.metadata.values())
        parent_entry = {
            "parent_id": parent_id,
            "content": p_doc.page_content,
            "metadata": p_doc.metadata,
            "breadcrumb": breadcrumb,
        }
        parent_store[parent_id] = parent_entry
        parents_list.append(parent_entry)

        sub_chunks = child_splitter.split_text(p_doc.page_content)
        for sub in sub_chunks:
            enriched_child_text = f"[{breadcrumb}] {sub}" if breadcrumb else sub
            child_index.append(
                {
                    "child_id": str(uuid.uuid4()),
                    "text_for_embedding": enriched_child_text,
                    "raw_chunk": sub,
                    "parent_id": parent_id,
                    "metadata": p_doc.metadata,
                }
            )

    return parent_store, parents_list, child_index


def search_children(
    query: str, child_index: list[dict[str, Any]], top_k: int
) -> list[dict[str, Any]]:
    if not child_index:
        return []

    trimmed = query.strip()
    if not trimmed:
        return [{**child, "score": 1.0} for child in child_index[:top_k]]

    model = get_embedding_model()
    texts = [c["text_for_embedding"] for c in child_index]
    child_embeddings = model.encode(texts, normalize_embeddings=True)
    query_embedding = model.encode([trimmed], normalize_embeddings=True)[0]

    scores = np.dot(child_embeddings, query_embedding)
    top_indices = np.argsort(scores)[::-1][:top_k]

    return [
        {**child_index[int(idx)], "score": round(float(scores[int(idx)]), 4)}
        for idx in top_indices
    ]


def retrieve_parent_contexts(
    matched_children: list[dict[str, Any]],
    parent_store: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Déduplique les parent_id et retourne les sections complètes pour le LLM."""
    seen_parents: set[str] = set()
    final_contexts: list[dict[str, Any]] = []
    for child in matched_children:
        pid = child["parent_id"]
        if pid not in seen_parents and pid in parent_store:
            seen_parents.add(pid)
            final_contexts.append(parent_store[pid])
    return final_contexts


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/default-document")
def default_document() -> dict[str, str]:
    return {"markdown": DEFAULT_MARKDOWN}


@app.post("/retrieve")
def retrieve(req: RetrieveRequest) -> dict[str, Any]:
    markdown = req.markdown.strip() or DEFAULT_MARKDOWN
    parent_store, parents_list, child_index = build_parent_child_index(
        markdown, req.chunk_size, req.chunk_overlap
    )
    matched_children = search_children(req.query, child_index, req.top_k)
    contexts_for_llm = retrieve_parent_contexts(matched_children, parent_store)

    return {
        "parentStore": parent_store,
        "parentsList": parents_list,
        "childIndex": child_index,
        "matchedChildren": matched_children,
        "contextsForLlm": contexts_for_llm,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
