import { parse, type Expression, type SpreadElement, type Super, type CallExpression } from "acorn";
import { z } from "zod";
import type { PostmanEvent } from "../types/collection.types.js";
import { assertionRule, type AssertionRule, type ScenarioResponse } from "../isolation/scenario-wire.js";
import { requireScenario as check, variableName, type VariableScope } from "./scenario-variables.js";

type Node = Expression | SpreadElement | Super;
type Reference = { scope: VariableScope; name: string };
type Assignment = Reference & { value?: string; field?: keyof ScenarioResponse; from?: Reference };
export type Rules = { before: Assignment[]; after: Assignment[]; assertions: AssertionRule[] };
export const metadataId = z.string().min(1).max(128).regex(/^[A-Za-z0-9._:-]+$/);
const eventSchema = z.strictObject({
  id: metadataId.optional(), listen: z.enum(["prerequest", "test"]), disabled: z.boolean().optional(),
  script: z.strictObject({
    id: metadataId.optional(), packages: z.union([z.tuple([]), z.strictObject({})]).optional(),
    type: z.literal("text/javascript").optional(),
    exec: z.union([z.string(), z.array(z.string())]),
  }),
});

// Only static, non-computed member names. AST nodes are never evaluated or
// sent to Newman. No interpreter, module loading or callback execution.
function path(node: Node, depth = 0): string {
  check(depth < 8, "RULE_LIMIT");
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed && !node.optional &&
      node.property.type === "Identifier") return path(node.object, depth + 1) + "." + node.property.name;
  return "";
}

function literal(node: Node) {
  check(node.type === "Literal" && typeof node.value === "string", "UNSUPPORTED_SCRIPT");
  return node.value;
}

function responseField(node: Node): keyof ScenarioResponse | undefined {
  if (node.type === "MemberExpression" && !node.optional && !node.computed && node.property.type === "Identifier" &&
      node.object.type === "CallExpression" && !node.object.optional && node.object.arguments.length === 0 &&
      path(node.object.callee) === "pm.response.json") {
    const key = node.property.name;
    if (key === "id" || key === "ok" || key === "method") return key;
  }
}

function assertion(call: CallExpression): AssertionRule {
  const [label, fn] = call.arguments;
  check(call.arguments.length === 2 && /^[^\\\r\n\x00-\x1f]{1,96}$/.test(literal(label)) &&
    (fn.type === "FunctionExpression" || fn.type === "ArrowFunctionExpression") &&
    !fn.async && !fn.generator && !fn.params.length && fn.body.type === "BlockStatement" &&
    fn.body.body.length === 1, "UNSUPPORTED_SCRIPT");
  const stmt = fn.body.body[0];
  check(stmt.type === "ExpressionStatement" && stmt.expression.type === "CallExpression" &&
    !stmt.expression.optional && stmt.expression.arguments.length === 1, "UNSUPPORTED_SCRIPT");
  const { callee, arguments: [expected] } = stmt.expression;
  check(expected.type === "Literal", "UNSUPPORTED_SCRIPT");
  if (path(callee) === "pm.response.to.have.status") {
    return assertionRule.parse({ field: "status", expected: expected.value });
  }
  check(callee.type === "MemberExpression" && !callee.computed && !callee.optional &&
    callee.property.type === "Identifier" && ["eql", "equal"].includes(callee.property.name) &&
    callee.object.type === "MemberExpression" && !callee.object.computed && !callee.object.optional &&
    callee.object.property.type === "Identifier" && callee.object.property.name === "to", "UNSUPPORTED_SCRIPT");
  const expect = callee.object.object;
  check(expect.type === "CallExpression" && !expect.optional && path(expect.callee) === "pm.expect" &&
    expect.arguments.length === 1, "UNSUPPORTED_SCRIPT");
  const actual = expect.arguments[0];
  const field = path(actual) === "pm.response.code" ? "status" : responseField(actual);
  check(field, "UNSUPPORTED_SCRIPT");
  return assertionRule.parse({ field, expected: expected.value });
}

function reference(call: CallExpression, secret: string) {
  const match = /^pm\.(variables|collectionVariables|environment)\.(set|unset|get)$/.exec(path(call.callee));
  check(match && !call.optional && call.arguments.length === (match[2] === "set" ? 2 : 1), "UNSUPPORTED_SCRIPT");
  const name = literal(call.arguments[0]);
  check(variableName(name) && name.toLowerCase() !== secret.toLowerCase(), "INVALID_VARIABLE");
  return { scope: match[1] as VariableScope, name, operation: match[2] };
}

export function compileRules(events: PostmanEvent[], secret = "labBearer"): Rules {
  const rules: Rules = { before: [], after: [], assertions: [] };
  check(events.length <= 32, "RULE_LIMIT");
  for (const raw of events) {
    const event = eventSchema.parse(raw);
    if (event.disabled) continue;
    const exec = event.script.exec;
    const code = typeof exec === "string" ? exec : exec.join("\n");
    check(code.length <= 4096, "RULE_LIMIT");
    let program;
    try { program = parse(code, { ecmaVersion: 2022, sourceType: "script" }); }
    catch { throw new Error("UNSUPPORTED_SCRIPT"); }
    for (const stmt of program.body) {
      check(stmt.type === "ExpressionStatement" && stmt.expression.type === "CallExpression" &&
        !stmt.expression.optional, "UNSUPPORTED_SCRIPT");
      const call = stmt.expression;
      if (path(call.callee) === "pm.test") {
        check(event.listen === "test", "UNSUPPORTED_SCRIPT");
        rules.assertions.push(assertion(call));
        continue;
      }
      const { scope, name, operation } = reference(call, secret);
      check(operation !== "get", "UNSUPPORTED_SCRIPT");
      const op: Assignment = { scope, name };
      if (operation === "set") {
        const value = call.arguments[1];
        if (value.type === "CallExpression") {
          const from = reference(value, secret);
          check(from.operation === "get", "UNSUPPORTED_SCRIPT");
          op.from = { scope: from.scope, name: from.name };
        } else if (value.type === "Literal") {
          op.value = literal(value);
          check(op.value.length <= 512, "RULE_LIMIT");
          // Only the existing local pre-request template supports interpolation.
          check((scope === "variables" && event.listen === "prerequest") ||
            !/[{}]/.test(op.value), "UNSUPPORTED_SCRIPT");
        } else {
          op.field = responseField(value);
          check(op.field && event.listen === "test", "UNSUPPORTED_SCRIPT");
        }
      }
      (event.listen === "test" ? rules.after : rules.before).push(op);
    }
  }
  check(rules.before.length + rules.after.length <= 32 && rules.assertions.length <= 16, "RULE_LIMIT");
  return rules;
}
