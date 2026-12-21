import { z } from "zod";
import type { PostmanEvent } from "../types/collection.types.js";
import { assertionRule, type AssertionRule, type ScenarioResponse } from "../isolation/scenario-wire.js";
import { requireScenario, variableName } from "./scenario-variables.js";

type Assignment = { name: string; value?: string; field?: keyof ScenarioResponse };
export type Rules = { before: Assignment[]; after: Assignment[]; assertions: AssertionRule[] };
const eventSchema = z.strictObject({
  listen: z.enum(["prerequest", "test"]), disabled: z.boolean().optional(),
  script: z.strictObject({
    type: z.literal("text/javascript").optional(),
    exec: z.union([z.string(), z.array(z.string())]),
  }),
});

// Parse a closed grammar, never evaluate uploaded text. One statement per
// line, or one multiline pm.test per event. All labels remain on the host.
export function compileRules(events: PostmanEvent[]): Rules {
  const rules: Rules = { before: [], after: [], assertions: [] };
  requireScenario(events.length <= 32, "RULE_LIMIT");
  for (const raw of events) {
    const event = eventSchema.parse(raw);
    if (event.disabled) continue;
    const exec = event.script.exec;
    const code = (typeof exec === "string" ? exec : exec.join("\n")).trim();
    requireScenario(code.length > 0 && code.length <= 4096, "RULE_LIMIT");
    const lines = code.replace(/\{[ \t]*\r?\n/g, "{ ").replace(/\r?\n[ \t]*\}\)/g, " })").split(/\r?\n/);
    for (const text of lines) {
      const line = text.trim();
      if (!line) continue;
      const set = /^pm\.variables\.set\("([\w.-]+)",\s*"([^"\\\r\n]{0,512})"\);?$/.exec(line);
      const unset = /^pm\.variables\.unset\("([\w.-]+)"\);?$/.exec(line);
      const capture = /^pm\.variables\.set\("([\w.-]+)",\s*pm\.response\.json\(\)\.(id|ok|method)\);?$/.exec(line);
      const name = (set ?? unset ?? capture)?.[1];
      if (name) {
        requireScenario(variableName(name), "INVALID_VARIABLE");
        if (event.listen === "prerequest" && !capture) {
          rules.before.push({ name, value: set?.[2] });
        } else {
          requireScenario(event.listen === "test" && capture, "UNSUPPORTED_SCRIPT");
          rules.after.push({ name, field: capture[2] as keyof ScenarioResponse });
        }
        continue;
      }
      const test = /^pm\.test\("[^"\\\r\n]{1,96}",\s*function\s*\(\)\s*\{\s*(.+?)\s*\}\s*\);?$/.exec(line);
      requireScenario(event.listen === "test" && test, "UNSUPPORTED_SCRIPT");
      const status = /^pm\.response\.to\.have\.status\(([2-5]\d\d)\);?$/.exec(test[1]);
      const field = /^pm\.expect\(pm\.response\.json\(\)\.(id|ok|method)\)\.to\.eql\((\d{1,6}|true|false|"[A-Z]{3,6}")\);?$/.exec(test[1]);
      requireScenario(status || field, "UNSUPPORTED_SCRIPT");
      rules.assertions.push(assertionRule.parse(status ? { field: "status", expected: Number(status[1]) }
        : { field: field![1], expected: JSON.parse(field![2]) }));
    }
  }
  requireScenario(rules.before.length + rules.after.length <= 32 && rules.assertions.length <= 16, "RULE_LIMIT");
  return rules;
}
