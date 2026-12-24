import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function resolveBackendBaseUrl(): string {
  return (process.env.API_INTERNAL_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    "",
  );
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const normalizedPath = path.join("/");
  if (!normalizedPath.startsWith("v1/")) {
    return Response.json(
      { detail: "Đường dẫn API không hợp lệ." },
      { status: 404 },
    );
  }

  const search = request.nextUrl.search;
  const targetUrl = `${resolveBackendBaseUrl()}/api/${normalizedPath}${search}`;

  const headers = new Headers();
  const accept = request.headers.get("accept");
  const contentType = request.headers.get("content-type");
  if (accept) headers.set("accept", accept);
  if (contentType) headers.set("content-type", contentType);

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: bodyBuffer,
      cache: "no-store",
      signal: request.signal,
    });

    const responseHeaders = new Headers();
    for (const key of [
      "content-type",
      "content-disposition",
      "cache-control",
      "x-accel-buffering",
    ]) {
      const value = upstream.headers.get(key);
      if (value) responseHeaders.set(key, value);
    }
    const upstreamContentType = upstream.headers.get("content-type") || "";
    if (upstreamContentType.includes("text/event-stream")) {
      responseHeaders.set("cache-control", "no-cache, no-transform");
      responseHeaders.set("x-accel-buffering", "no");
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error("[api-proxy] Upstream request failed:", err);
    return Response.json(
      {
        detail:
          "Hệ thống API suy luận tạm thời không phản hồi. Hãy kiểm tra Backend FastAPI đang chạy.",
      },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return proxyRequest(request, context);
}
