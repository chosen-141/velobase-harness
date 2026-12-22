import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { Hono } from "hono";
import { createExampleWebhookRoutes } from "../../../src/api/routes/webhooks/example";

const secret = "local-test-key";
const body = '{ "event_id": "evt-1", "type": "café" }\n';

function sign(content: string) {
  return createHmac("sha256", secret).update(content).digest("hex");
}

function webhook(key: string | undefined) {
  const app = new Hono().route("/webhooks", createExampleWebhookRoutes(key));
  return (content: string, signature?: string) =>
    app.request("/webhooks/example", {
      method: "POST",
      body: content,
      headers:
        signature === undefined ? {} : { "x-webhook-signature": signature },
    });
}

void test("the example route is absent without a signing key", async () => {
  for (const key of [undefined, "", "   "]) {
    assert.equal((await webhook(key)(body, sign(body))).status, 404);
  }
});

void test("only authenticated bytes can claim an event ID", async () => {
  const post = webhook(secret);
  for (const invalid of [
    undefined,
    "abc",
    "x".repeat(64),
    sign(body) + "00",
    sign(body.trim()),
  ]) {
    assert.equal((await post(body, invalid)).status, 401);
  }
  const first = await post(body, sign(body));
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { received: true });
  const retry = await post(body, sign(body).toUpperCase());
  assert.deepEqual(await retry.json(), { received: true, duplicate: true });
});

void test("signature checks precede JSON and event validation", async () => {
  const post = webhook(secret);
  for (const invalid of ["{", "null", "[]", '{"event_id":42}']) {
    assert.equal((await post(invalid, sign(body))).status, 401);
    assert.equal((await post(invalid, sign(invalid))).status, 400);
  }
});
