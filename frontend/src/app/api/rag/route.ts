import { NextResponse } from "next/server";

interface RagRequestBody {
  markdown?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  query?: string;
  topK?: number;
  backendUrl?: string;
}

const DEFAULT_BACKEND_URL =
  process.env.BACKEND_API_URL?.trim() || "http://127.0.0.1:8000";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const targetBackend =
    searchParams.get("backendUrl")?.trim() || DEFAULT_BACKEND_URL;

  try {
    const res = await fetch(
      `${targetBackend.replace(/\/$/, "")}/default-document`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: `Backend returned ${res.status} ${res.statusText}` },
        { status: res.status }
      );
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Cannot reach FastAPI backend at ${targetBackend}: ${error.message}`
            : `Cannot reach FastAPI backend at ${targetBackend}`,
      },
      { status: 502 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RagRequestBody;
    const targetBackend = body.backendUrl?.trim() || DEFAULT_BACKEND_URL;

    const upstream = await fetch(
      `${targetBackend.replace(/\/$/, "")}/retrieve`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markdown: body.markdown ?? "",
          chunk_size: Number.isFinite(body.chunkSize)
            ? Number(body.chunkSize)
            : 120,
          chunk_overlap: Number.isFinite(body.chunkOverlap)
            ? Number(body.chunkOverlap)
            : 25,
          query: body.query ?? "",
          top_k: Number.isFinite(body.topK) ? Number(body.topK) : 2,
        }),
        signal: AbortSignal.timeout(180000),
      }
    );

    if (!upstream.ok) {
      const text = await upstream.text();
      return NextResponse.json(
        {
          error: `Backend returned ${upstream.status} ${upstream.statusText}${
            text ? `: ${text}` : ""
          }`,
        },
        { status: upstream.status }
      );
    }

    const data = await upstream.json();
    return NextResponse.json({
      backendUrl: targetBackend,
      ...data,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Cannot reach FastAPI backend: ${error.message}`
            : "Cannot reach FastAPI backend",
      },
      { status: 502 }
    );
  }
}
