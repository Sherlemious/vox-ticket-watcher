import { handler } from "./main.ts";

const response = await handler(
  new Request("https://relay.test/vox?date=20260806"),
);
const body = await response.text();

console.log(
  JSON.stringify({
    status: response.status,
    length: body.length,
    hasShowtimes: body.includes("showtimes"),
    hasBooking: body.includes("/booking/"),
  }),
);
