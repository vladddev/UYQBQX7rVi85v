import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ALLOWED_STATES } from "../src/orderService.js";
import { createAppServer } from "../src/server.js";

let server;
let baseUrl;

before(async () => {
  server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test("GET /api/health returns ok", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /application\/json/);
  assert.deepEqual(await res.json(), { status: "ok" });
});

test("GET /api/order returns default in_progress data from order.json", async () => {
  const res = await fetch(`${baseUrl}/api/order`);
  assert.equal(res.status, 200);
  const order = await res.json();

  assert.equal(order.state, "in_progress");
  assert.equal(order.number, "853933");
  assert.equal(order.processedCount, 9);
  assert.equal(order.totalCount, 10);
  assert.equal(order.totalKopecks, 13178600);
  assert.equal(order.payment.status, "unpaid");
  assert.equal(order.items.length, 10);

  const matched = order.items.filter((item) => item.status === "matched");
  const pending = order.items.filter((item) => item.status === "pending");
  assert.equal(matched.length, 9);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, 10);
  assert.equal(pending[0].unitPriceKopecks, null);
  assert.equal(pending[0].lineTotalKopecks, null);
});

test("GET /api/order preserves sum invariants across all demo states", async () => {
  for (const state of ALLOWED_STATES) {
    const res = await fetch(`${baseUrl}/api/order?state=${encodeURIComponent(state)}`);
    assert.equal(res.status, 200, `unexpected status for ${state}`);
    const order = await res.json();

    assert.equal(order.state, state);
    assert.equal(order.items.length, order.totalCount);

    const matched = order.items.filter((item) => item.status === "matched");
    const expectedSum = matched.reduce((acc, item) => acc + item.lineTotalKopecks, 0);

    assert.equal(order.processedCount, matched.length, `processedCount mismatch for ${state}`);
    assert.equal(order.totalKopecks, expectedSum, `totalKopecks mismatch for ${state}`);
  }
});

test("GET /api/order rejects unknown state with 400", async () => {
  const res = await fetch(`${baseUrl}/api/order?state=unknown_stage`);
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(body.error);
});

test("GET /api/order/invoice returns PDF as attachment", async () => {
  const res = await fetch(`${baseUrl}/api/order/invoice`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.match(res.headers.get("content-disposition") || "", /attachment/);

  const buf = Buffer.from(await res.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString("ascii"), "%PDF");
});

test("GET /materials/invoice-demo.pdf returns PDF inline", async () => {
  const res = await fetch(`${baseUrl}/materials/invoice-demo.pdf`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.match(res.headers.get("content-disposition") || "", /inline/);
});

test("Static assets are served and path traversal is blocked", async () => {
  for (const path of ["/", "/styles.css", "/app.js"]) {
    const res = await fetch(`${baseUrl}${path}`);
    assert.equal(res.status, 200, `expected 200 for ${path}`);
  }

  const traversalRes = await fetch(`${baseUrl}/%2e%2e/package.json`);
  assert.equal(traversalRes.status, 404);
});
