import { isValidDate } from "./_vox.js";
import { fetchScene } from "./_scene.js";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("allow", "GET");
    return response.status(405).send("Method not allowed");
  }

  const queryDate = Array.isArray(request.query?.date)
    ? request.query.date[0]
    : request.query?.date;

  if (!isValidDate(queryDate)) {
    return response.status(400).send("date must use YYYYMMDD");
  }

  try {
    const body = await fetchScene(queryDate);
    response.status(200);
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.setHeader("cache-control", "no-store");
    response.setHeader("x-relay-source", "scene-direct-live");
    return response.send(body);
  } catch (error) {
    console.error("Scene relay fetch failed", error);
    response.setHeader("cache-control", "no-store");
    return response.status(502).send("Upstream request failed");
  }
}
