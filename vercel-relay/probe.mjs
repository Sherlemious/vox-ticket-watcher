const relayBase =
  process.env.RELAY_BASE ?? "https://vercel-relay-mu-sooty.vercel.app";

async function inspect(path) {
  const response = await fetch(`${relayBase}${path}`, {
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.text();
  const bookingLinks = [
    ...body.matchAll(
      /\[([^\]]+)\]\((https:\/\/egy\.voxcinemas\.com\/booking\/[^)\s]+)\)/gi,
    ),
  ].map((match) => ({ time: match[1].trim(), url: match[2] }));
  const sceneLinks = [
    ...body.matchAll(
      /<a\b[^>]*href=["'](https:\/\/district5\.scenecinemas\.com\/showtime-[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ].map((match) => ({
    time: match[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    url: match[1],
  }));
  bookingLinks.push(...sceneLinks);
  return {
    status: response.status,
    length: body.length,
    hasShowtimes: body.includes("showtimes"),
    hasBooking: body.includes("/booking/"),
    bookingLinks: bookingLinks.slice(0, 10),
    preview: body.slice(0, 80).replace(/\s+/g, " "),
  };
}

console.log(
  JSON.stringify(
    {
      health: await inspect("/api/health"),
      targetFriday: await inspect("/api/vox?date=20260814"),
      knownReleasedDate: await inspect("/api/vox?date=20260806"),
      sceneTargetFriday: await inspect("/api/scene?date=20260814"),
      sceneKnownReleasedDate: await inspect("/api/scene?date=20260805"),
    },
    null,
    2,
  ),
);
