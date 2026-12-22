import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fauxAssistantMessage,
  fauxToolCall,
} from "@earendil-works/pi-ai/providers/faux";
import { MemoryStorage } from "@earendil-works/pi-durable";
import { z } from "zod";
import { defineChatTool, runDurableChat, type ChatTool } from "./index";
import { chatOptions, modelFixture } from "./testing/recovery-fixture";

async function call(tool: ChatTool, input: string) {
  const { model, faux } = modelFixture();
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall("lookup", { input }, { id: "id-1" })], {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage("All done"),
  ]);
  return runDurableChat({
    ...chatOptions(model),
    storage: new MemoryStorage(),
    tools: { lookup: tool },
  });
}

describe("chat tool input validation", () => {
  it("applies transforms once and leaves the transcript in input form", async () => {
    let parses = 0;
    const { message } = await call(
      defineChatTool({
        description: "Lookup",
        inputSchema: z.object({
          input: z.string().transform((value) => {
            parses++;
            return `doc/${value}`;
          }),
          limit: z.number().default(10),
        }),
        execute: (args) => args,
      }),
      "id",
    );
    assert.equal(parses, 1);
    assert.deepEqual(message.parts[0], {
      type: "dynamic-tool",
      toolName: "lookup",
      toolCallId: "id-1",
      state: "output-available",
      input: { input: "id" },
      output: { input: "doc/id", limit: 10 },
    });
  });

  it("passes typed values through to the handler", async () => {
    const { message } = await call(
      defineChatTool({
        description: "Lookup",
        inputSchema: z.object({
          input: z.string().transform((v) => new Date(v)),
        }),
        execute: ({ input }) => input.getUTCFullYear(),
      }),
      "2026-01-01",
    );
    assert.equal(message.parts[0]?.type, "dynamic-tool");
    if (message.parts[0]?.type === "dynamic-tool")
      assert.equal(message.parts[0].output, 2026);
  });

  it("lets the model recover from a failed refinement without running the handler", async () => {
    let executed = false;
    const { message, finishReason } = await call(
      defineChatTool({
        description: "Lookup",
        inputSchema: z.object({
          input: z
            .string()
            .refine((v) => v.startsWith("doc/"), "Document required"),
        }),
        execute: () => {
          executed = true;
        },
      }),
      "bad",
    );
    assert.equal(executed, false);
    assert.equal(finishReason, "stop");
    const first = message.parts[0];
    assert.ok(first?.type === "dynamic-tool" && first.state === "output-error");
    assert.match(first.errorText ?? "", /Document required/);
  });
});
