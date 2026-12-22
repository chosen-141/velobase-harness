import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { zodToJsonSchema } from "./tools";

describe("tool parameter bounds", () => {
  it("advertises the image history page size and task ID constraints", () => {
    const schema = z.object({
      limit: z.number().int().min(1).max(20).default(10),
      taskId: z.string().min(1).max(256).describe("Image job"),
    });
    assert.deepEqual(zodToJsonSchema(schema), {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 20 },
        taskId: {
          type: "string",
          minLength: 1,
          maxLength: 256,
          description: "Image job",
        },
      },
      required: ["taskId"],
      additionalProperties: false,
    });
  });

  it("retains strict, zero and repeated numeric bounds", () => {
    assert.deepEqual(zodToJsonSchema(z.number().gt(0).gt(-1).lt(10).lt(12)), {
      type: "number",
      exclusiveMinimum: 0,
      exclusiveMaximum: 10,
    });
    assert.deepEqual(zodToJsonSchema(z.number().min(-5).max(0)), {
      type: "number",
      minimum: -5,
      maximum: 0,
    });
  });

  it("distinguishes item counts from the lengths of nested strings", () => {
    assert.deepEqual(
      zodToJsonSchema(z.array(z.string().length(2)).min(1).max(8)),
      {
        type: "array",
        minItems: 1,
        maxItems: 8,
        items: { type: "string", minLength: 2, maxLength: 2 },
      },
    );
    assert.deepEqual(zodToJsonSchema(z.array(z.string()).length(0)), {
      type: "array",
      minItems: 0,
      maxItems: 0,
      items: { type: "string" },
    });
  });

  it("keeps the tighter bounds when validators are chained", () => {
    assert.deepEqual(zodToJsonSchema(z.string().min(4).min(1).max(8).max(12)), {
      type: "string",
      minLength: 4,
      maxLength: 8,
    });
    assert.deepEqual(zodToJsonSchema(z.number()), { type: "number" });
  });
});
