/**
 * Example webhook for the optional standalone API. Use your provider's
 * signing protocol and durable event storage when adapting this route.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { createLogger } from "@/lib/logger";

const log = createLogger("webhook:example");
const eventSchema = z.object({
  event_id: z.string().min(1).optional(),
  type: z.string().optional(),
});

export function createExampleWebhookRoutes(secret: string | undefined) {
  const routes = new Hono();
  if (!secret?.trim()) return routes;

  const processedEvents = new Set<string>();
  routes.post("/example", async (c) => {
    const signature = c.req.header("x-webhook-signature") ?? "";
    if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
      return c.json({ received: false, error: "invalid signature" }, 401);
    }

    const rawBody = Buffer.from(await c.req.arrayBuffer());
    const expected = createHmac("sha256", secret).update(rawBody).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
      return c.json({ received: false, error: "invalid signature" }, 401);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      return c.json({ received: false, error: "invalid json" }, 400);
    }
    const event = eventSchema.safeParse(payload);
    if (!event.success) {
      return c.json({ received: false, error: "invalid event" }, 400);
    }

    const { event_id: eventId, type } = event.data;
    if (eventId && processedEvents.has(eventId)) {
      return c.json({ received: true, duplicate: true });
    }

    log.info({ eventId, type }, "Processing webhook event");
    // Record the ID only after processing succeeds. Bound this demo cache.
    if (eventId) {
      processedEvents.add(eventId);
      if (processedEvents.size > 10000) {
        const oldest = processedEvents.values().next().value;
        if (oldest !== undefined) processedEvents.delete(oldest);
      }
    }
    return c.json({ received: true });
  });

  return routes;
}
