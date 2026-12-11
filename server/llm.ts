import Anthropic from "@anthropic-ai/sdk";
import type { LlmProvider } from "../src/server/http";
import { INTENTS } from "../src/server/lib/analyst";

const MODEL = "claude-opus-5-5";

// JSON schema the model must follow. The plan is validated again against the
// dataset schema (validatePlan) before execution — the model never runs code.
const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["intent", "metric", "agg", "groupBy", "dateColumn", "dateBucket", "filters", "limit"],
  properties: {
    intent: { type: "string", enum: INTENTS },
    metric: { anyOf: [{ type: "string" }, { type: "null" }], description: "Numeric column to measure" },
    agg: { type: "string", enum: ["sum", "avg", "count", "min", "max", "median"] },
    groupBy: { anyOf: [{ type: "string" }, { type: "null" }], description: "Categorical column to group by" },
    dateColumn: { anyOf: [{ type: "string" }, { type: "null" }] },
    dateBucket: { type: "string", enum: ["month", "year"] },
    filters: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["column", "op", "value"],
        properties: { column: { type: "string" }, op: { type: "string", enum: ["eq", "contains", "gt", "lt"] }, value: { type: "string" } },
      },
    },
    limit: { type: "integer" },
  },
};

function textOf(res: any): string {
  if (res.stop_reason === "refusal") throw new Error("The model declined this request");
  return (res.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("").trim();
}

/** Server-side Claude provider. Returns null when no credentials are configured. */
export function createLlmProvider(): LlmProvider | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the server environment only

  return {
    name: `Claude (${MODEL})`,
    async planQuery(question, schema, sample) {
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: { type: "json_schema", schema: PLAN_SCHEMA } },
        system: "You translate a user's question about a tabular dataset into an analysis plan. Use only column names that exist in the schema, spelled exactly. Intents: aggregate (single total/average), top/bottom (ranking groups), compare (breakdown by a category), trend (over time; needs dateColumn), missing, duplicates, outliers, correlation, count, report (general summary), describe. Use filters for specific values the user names (e.g. a crop or region). If the question cannot be answered from these columns, use intent 'describe'.",
        messages: [{ role: "user", content: `Columns: ${JSON.stringify(schema)}\nSample rows: ${JSON.stringify(sample).slice(0, 3000)}\nQuestion: ${question}` }],
      } as any);
      return JSON.parse(textOf(res));
    },
    async narrate(question, result) {
      const res = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 1200,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        system: "You explain data-analysis results to farmers and factory managers in plain language. Use ONLY the numbers in the provided result — never invent, estimate or round differently. 2–4 short sentences, no headings or markdown. If the result says data is insufficient, say so plainly.",
        messages: [{ role: "user", content: `Question: ${question}\nComputed result: ${JSON.stringify(result).slice(0, 6000)}` }],
      } as any);
      return textOf(res);
    },
  };
}
