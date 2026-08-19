import { assertEquals } from "@std/assert";
import { handler, isValidDate } from "./main.ts";

Deno.test("validates real YYYYMMDD dates", () => {
  assertEquals(isValidDate("20260806"), true);
  assertEquals(isValidDate("20260230"), false);
  assertEquals(isValidDate("2026-08-06"), false);
});

Deno.test("health endpoint responds without fetching VOX", async () => {
  const response = await handler(new Request("https://relay.test/health"));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    ok: true,
    service: "vox-fetch-relay",
  });
});

Deno.test("rejects malformed dates", async () => {
  const response = await handler(
    new Request("https://relay.test/vox?date=20260230"),
  );
  assertEquals(response.status, 400);
});
