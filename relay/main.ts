const VOX_ORIGIN =
  Deno.env.get("VOX_ORIGIN") ?? "https://egy.voxcinemas.com";
const ALLOWED_MOVIE = Deno.env.get("VOX_MOVIE") ?? "the-odyssey";
const ALLOWED_CINEMA = Deno.env.get("VOX_CINEMA") ?? "city-centre-almaza";

export function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{8}$/.test(value)) return false;

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export async function handler(request: Request): Promise<Response> {
  const requestUrl = new URL(request.url);

  if (requestUrl.pathname === "/health") {
    return Response.json({ ok: true, service: "vox-fetch-relay" });
  }

  if (request.method !== "GET" || requestUrl.pathname !== "/vox") {
    return new Response("Not found", { status: 404 });
  }

  const date = requestUrl.searchParams.get("date");
  if (!isValidDate(date)) {
    return new Response("date must use YYYYMMDD", { status: 400 });
  }

  const target = new URL("/showtimes", VOX_ORIGIN);
  target.searchParams.set("c", ALLOWED_CINEMA);
  target.searchParams.set("d", date);
  target.searchParams.set("m", ALLOWED_MOVIE);
  target.searchParams.set("watch", String(Math.floor(Date.now() / 5_000)));

  try {
    const upstream = await fetch(target, {
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
      headers: {
        accept: "text/html,application/xhtml+xml",
        "accept-language": "en-EG,en;q=0.9",
        "cache-control": "no-cache",
        "user-agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/138 Safari/537.36",
      },
    });

    const body = await upstream.arrayBuffer();
    return new Response(body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ??
          "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-upstream-status": String(upstream.status),
      },
    });
  } catch (error) {
    console.error("VOX relay fetch failed", error);
    return new Response("Upstream request failed", {
      status: 502,
      headers: { "cache-control": "no-store" },
    });
  }
}

if (import.meta.main) {
  Deno.serve(handler);
}
