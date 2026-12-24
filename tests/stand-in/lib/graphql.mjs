// Ein kleiner, allgemeiner Leser für GraphQL: zerlegen, gegen das Schema prüfen, ausführen. Er kennt keine einzelne Abfrage,
// nur die Sprache und das Schema. Die Fehlertexte sind die, die GitHub ausgibt.
import { ApiError } from "./model.mjs";

export class DocumentError extends Error {
  constructor(errors) {
    super(errors[0].message);
    this.errors = errors;
  }
}
const problem = (message, at, extensions, path) => ({
  ...(path ? { path } : {}), ...(extensions ? { extensions } : {}), ...(at ? { locations: [{ line: at.line, column: at.column }] } : {}), message,
});
const stop = (message, at, extensions, path) => { throw new DocumentError([problem(message, at, extensions, path)]); };

// ── zerlegen ────────────────────────────────────────────────────────────────
const TOKEN = /([\s,﻿]+|#[^\n\r]*)|(\.\.\.)|([!$&():=@[\]{|}])|([_A-Za-z][_0-9A-Za-z]*)|(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)|("""(?:\\"""|[\s\S])*?""")|("(?:\\.|[^"\\\n\r])*")/uy;
const PUNCT = { "!": "BANG", "$": "VAR_SIGN", "&": "AMP", "(": "LPAREN", ")": "RPAREN", ":": "COLON", "=": "EQUALS", "@": "DIR_SIGN", "[": "LBRACKET", "]": "RBRACKET", "{": "LCURLY", "|": "PIPE", "}": "RCURLY" };

function tokenize(source) {
  const tokens = [];
  let line = 1;
  let lineStart = 0;
  for (let index = 0; index < source.length; ) {
    TOKEN.lastIndex = index;
    const match = TOKEN.exec(source);
    const at = { line, column: index - lineStart + 1 };
    if (!match) stop(`Parse error on "${source[index]}" (error) at [${at.line}, ${at.column}]`, at);
    const [text, ignored, spread, punct, name, number, block, string] = match;
    if (spread) tokens.push({ kind: "ELLIPSIS", value: text, ...at });
    else if (punct) tokens.push({ kind: PUNCT[text], value: text, ...at });
    else if (name) tokens.push({ kind: "NAME", value: text, ...at });
    else if (number) tokens.push({ kind: /[.eE]/u.test(text) ? "FLOAT" : "INT", value: text, ...at });
    else if (block) tokens.push({ kind: "STRING", value: blockString(text.slice(3, -3)), ...at });
    else if (string) {
      try { tokens.push({ kind: "STRING", value: JSON.parse(text.replace(/\t/gu, "\\t")), ...at }); }
      catch { stop(`Parse error on bad Unicode escape sequence at [${at.line}, ${at.column}]`, at); }
    }
    for (let i = 0; i < text.length; i += 1) if (text[i] === "\n") { line += 1; lineStart = index + i + 1; }
    index += text.length;
    void ignored;
  }
  tokens.end = { line, column: source.length - lineStart + 1 };
  return tokens;
}

function blockString(raw) {
  const lines = raw.replace(/\\"""/gu, '"""').split(/\r\n|\n|\r/u);
  const indents = lines.slice(1).filter((entry) => entry.trim()).map((entry) => /^[ \t]*/u.exec(entry)[0].length);
  const indent = indents.length ? Math.min(...indents) : 0;
  const cut = lines.map((entry, index) => (index ? entry.slice(indent) : entry));
  while (cut.length && !cut[0].trim()) cut.shift();
  while (cut.length && !cut.at(-1).trim()) cut.pop();
  return cut.join("\n");
}

// ── lesen ───────────────────────────────────────────────────────────────────
function reader(source) {
  const tokens = tokenize(source);
  let at = 0;
  const peek = (offset = 0) => tokens[at + offset];
  const fail = (expected) => {
    const token = peek();
    // Am Textende nennt GitHub die Stelle des letzten Zeichens, das noch dazugehört.
    const where = token ?? tokens.at(-1) ?? tokens.end;
    stop(`Expected ${expected}, actual: ${token ? token.kind : "(none)"} (${JSON.stringify(token?.value ?? "")}) at [${where.line}, ${where.column}]`, where);
  };
  const is = (kind) => peek()?.kind === kind;
  const take = (kind) => (is(kind) ? tokens[at++] : fail(kind));
  const skip = (kind) => (is(kind) ? tokens[at++] : null);
  const word = (value) => (peek()?.kind === "NAME" && peek().value === value ? tokens[at++] : null);
  const many = (open, close, item) => {
    take(open);
    const found = [];
    do found.push(item()); while (!skip(close));
    return found;
  };

  const typeRef = () => {
    let type;
    if (skip("LBRACKET")) { type = { list: typeRef() }; take("RBRACKET"); }
    else type = { name: take("NAME").value };
    if (skip("BANG")) type.nonNull = true;
    return type;
  };
  const value = () => {
    const token = peek();
    if (!token) fail("VALUE");
    const where = { line: token.line, column: token.column };
    if (token.kind === "VAR_SIGN") { at += 1; return { kind: "Variable", name: take("NAME").value, ...where }; }
    if (token.kind === "INT" || token.kind === "FLOAT") { at += 1; return { kind: token.kind === "INT" ? "Int" : "Float", value: Number(token.value), ...where }; }
    if (token.kind === "STRING") { at += 1; return { kind: "String", value: token.value, ...where }; }
    if (token.kind === "NAME") {
      at += 1;
      if (token.value === "true" || token.value === "false") return { kind: "Boolean", value: token.value === "true", ...where };
      if (token.value === "null") return { kind: "Null", value: null, ...where };
      return { kind: "Enum", value: token.value, ...where };
    }
    if (token.kind === "LBRACKET") {
      at += 1;
      const items = [];
      while (!skip("RBRACKET")) items.push(value());
      return { kind: "List", items, ...where };
    }
    if (token.kind === "LCURLY") {
      at += 1;
      const fields = [];
      while (!skip("RCURLY")) { const name = take("NAME").value; take("COLON"); fields.push([name, value()]); }
      return { kind: "Object", fields, ...where };
    }
    return fail("VALUE");
  };
  const args = () => (is("LPAREN") ? many("LPAREN", "RPAREN", () => { const token = take("NAME"); take("COLON"); return { name: token.value, value: value(), line: token.line, column: token.column }; }) : []);
  const directives = () => {
    const found = [];
    while (skip("DIR_SIGN")) found.push({ name: take("NAME").value, args: args() });
    return found;
  };
  return { tokens, peek, fail, is, take, skip, word, many, typeRef, value, args, directives };
}

export function parseDocument(source) {
  const r = reader(source);
  const selectionSet = () => r.many("LCURLY", "RCURLY", selection);
  const selection = () => {
    const start = r.peek();
    if (r.skip("ELLIPSIS")) {
      if (r.peek()?.kind === "NAME" && r.peek().value !== "on") return { kind: "Spread", name: r.take("NAME").value, directives: r.directives(), line: start.line, column: start.column };
      const on = r.word("on") ? r.take("NAME").value : null;
      return { kind: "Inline", on, directives: r.directives(), selections: selectionSet(), line: start.line, column: start.column };
    }
    const first = r.take("NAME");
    const name = r.skip("COLON") ? r.take("NAME").value : first.value;
    return { kind: "Field", name, alias: name === first.value ? null : first.value, args: r.args(), directives: r.directives(), selections: r.is("LCURLY") ? selectionSet() : null, line: first.line, column: first.column };
  };
  const operations = [];
  const fragments = new Map();
  if (!r.peek()) r.fail("LCURLY");
  while (r.peek()) {
    const start = r.peek();
    const where = { line: start.line, column: start.column };
    if (r.word("fragment")) {
      const name = r.take("NAME").value;
      if (!r.word("on")) r.fail("on");
      const on = r.take("NAME").value;
      fragments.set(name, { name, on, directives: r.directives(), selections: selectionSet(), ...where });
      continue;
    }
    let kind = "query";
    let name = null;
    let variables = [];
    if (!r.is("LCURLY")) {
      kind = r.take("NAME").value;
      if (!["query", "mutation", "subscription"].includes(kind)) stop(`Parse error on "${kind}" (IDENTIFIER) at [${where.line}, ${where.column}]`, where);
      if (r.is("NAME")) name = r.take("NAME").value;
      if (r.is("LPAREN")) {
        variables = r.many("LPAREN", "RPAREN", () => {
          const sign = r.take("VAR_SIGN");
          const variable = r.take("NAME").value;
          r.take("COLON");
          const type = r.typeRef();
          const fallback = r.skip("EQUALS") ? r.value() : undefined;
          r.directives();
          return { name: variable, type, default: fallback, line: sign.line, column: sign.column };
        });
      }
      r.directives();
    }
    operations.push({ kind, name, variables, selections: selectionSet(), ...where });
  }
  return { operations, fragments };
}

// ── das Schema ──────────────────────────────────────────────────────────────
const SCALARS = ["ID", "String", "Int", "Float", "Boolean", "DateTime", "Date", "URI", "HTML", "GitObjectID", "BigInt", "GitSSHRemote", "GitTimestamp"];

/** Liest die Schema-Beschreibung; `connection X` steht für XConnection und XEdge. */
export function parseSchema(source) {
  const r = reader(source);
  const types = new Map(SCALARS.map((name) => [name, { kind: "SCALAR", name }]));
  const fieldDefs = () => {
    const fields = {};
    for (const [name, field] of r.many("LCURLY", "RCURLY", () => {
      const fieldName = r.take("NAME").value;
      const args = {};
      if (r.is("LPAREN")) for (const [arg, def] of r.many("LPAREN", "RPAREN", inputValue)) args[arg] = def;
      r.take("COLON");
      return [fieldName, { type: r.typeRef(), args }];
    })) fields[name] = field;
    return fields;
  };
  const inputValue = () => {
    const name = r.take("NAME").value;
    r.take("COLON");
    const type = r.typeRef();
    return [name, { type, default: r.skip("EQUALS") ? r.value() : undefined }];
  };
  const add = (name, type) => types.set(name, { ...type, name });
  const names = (separator) => {
    const found = [r.take("NAME").value];
    while (r.skip(separator)) found.push(r.take("NAME").value);
    return found;
  };
  while (r.peek()) {
    const keyword = r.take("NAME").value;
    if (keyword === "connection") {
      const of = r.take("NAME").value;
      add(`${of}Connection`, { kind: "OBJECT", interfaces: [], fields: { nodes: { type: { list: { name: of } }, args: {} }, edges: { type: { list: { name: `${of}Edge` } }, args: {} }, totalCount: { type: { name: "Int", nonNull: true }, args: {} }, pageInfo: { type: { name: "PageInfo", nonNull: true }, args: {} } } });
      add(`${of}Edge`, { kind: "OBJECT", interfaces: [], fields: { node: { type: { name: of }, args: {} }, cursor: { type: { name: "String", nonNull: true }, args: {} } } });
      continue;
    }
    const name = r.take("NAME").value;
    if (keyword === "scalar") add(name, { kind: "SCALAR" });
    else if (keyword === "enum") add(name, { kind: "ENUM", values: r.many("LCURLY", "RCURLY", () => r.take("NAME").value) });
    else if (keyword === "union") { r.take("EQUALS"); add(name, { kind: "UNION", members: names("PIPE") }); }
    else if (keyword === "input") {
      const fields = {};
      for (const [field, def] of r.many("LCURLY", "RCURLY", inputValue)) fields[field] = def;
      add(name, { kind: "INPUT", fields });
    } else {
      const interfaces = r.word("implements") ? names("AMP") : [];
      add(name, { kind: keyword === "interface" ? "INTERFACE" : "OBJECT", interfaces, fields: fieldDefs() });
    }
  }
  // Seiten-Angaben gehören zu jedem Feld, das eine Seitenfolge liefert.
  const page = { first: { type: { name: "Int" } }, after: { type: { name: "String" } }, last: { type: { name: "Int" } }, before: { type: { name: "String" } } };
  for (const type of types.values()) {
    for (const field of Object.values(type.kind === "INPUT" ? {} : type.fields ?? {})) {
      if (field.type.name?.endsWith("Connection")) field.args = { ...page, ...field.args };
    }
  }
  const possible = new Map();
  for (const type of types.values()) {
    if (type.kind === "OBJECT") possible.set(type.name, new Set([type.name]));
    else if (type.kind === "UNION") possible.set(type.name, new Set(type.members));
  }
  for (const type of types.values()) {
    if (type.kind !== "INTERFACE") continue;
    possible.set(type.name, new Set([...types.values()].filter((one) => one.kind === "OBJECT" && one.interfaces.includes(type.name)).map((one) => one.name)));
  }
  return { types, possible };
}

export const typeName = (type) => `${type.list ? `[${typeName(type.list)}]` : type.name}${type.nonNull ? "!" : ""}`;
const namedType = (type) => (type.list ? namedType(type.list) : type.name);
const composite = (type) => ["OBJECT", "INTERFACE", "UNION"].includes(type.kind);

function printed(node) {
  if (node.kind === "Variable") return `$${node.name}`;
  if (node.kind === "String") return JSON.stringify(node.value);
  if (node.kind === "Enum") return node.value;
  if (node.kind === "List") return `[${node.items.map(printed).join(", ")}]`;
  if (node.kind === "Object") return `{${node.fields.map(([name, value]) => `${name}: ${printed(value)}`).join(", ")}}`;
  return String(node.value);
}

// ── prüfen ──────────────────────────────────────────────────────────────────
function validate(document, operation, schema, known) {
  const errors = [];
  const label = operation.name ? `${operation.kind} ${operation.name}` : "query" === operation.kind ? "query" : operation.kind;
  const by = operation.name ?? `anonymous ${operation.kind}`;
  const variables = new Map(operation.variables.map((entry) => [entry.name, entry]));
  const used = new Set();
  const spread = new Set();
  const report = (message, at, extensions, path) => errors.push(problem(message, at, extensions, path));

  for (const variable of operation.variables) {
    const type = schema.types.get(namedType(variable.type));
    if (!type || composite(type)) report(`${namedType(variable.type)} isn't a defined input type (on $${variable.name})`, variable, { code: "variableRequiresValidType", typeName: namedType(variable.type), variableName: variable.name }, [label]);
  }

  const compatible = (have, want) => {
    if (want.nonNull) return Boolean(have.nonNull) && compatible({ ...have, nonNull: false }, { ...want, nonNull: false });
    if (want.list || have.list) return Boolean(want.list && have.list) && compatible(have.list, want.list);
    return want.name === have.name;
  };

  const checkValue = (node, want, argument, owner, path) => {
    const invalid = () => report(`Argument '${argument}' on ${owner} has an invalid value (${printed(node)}). Expected type '${typeName(want)}'.`, node, { code: "argumentLiteralsIncompatible", typeName: "Field", argumentName: argument }, path);
    if (node.kind === "Variable") {
      const variable = variables.get(node.name);
      if (!variable) return report(`Variable $${node.name} is used by ${by} but not declared`, node, { code: "variableNotDefined", variableName: node.name }, path);
      used.add(node.name);
      // Eine Vorgabe ersetzt das fehlende „!“ der Variable.
      const have = variable.default && variable.default.kind !== "Null" ? { ...variable.type, nonNull: true } : variable.type;
      const plain = (type) => ({ ...type, nonNull: false });
      if (compatible(have, want) || compatible(have, plain(want))) return undefined;
      if (want.nonNull && !have.nonNull && compatible(plain(have), plain(want))) return report(`Nullability mismatch on variable $${node.name} and argument ${argument} (${typeName(variable.type)} / ${typeName(want)})`, node, { code: "variableMismatch", variableName: node.name }, path);
      if (want.list && !have.list && compatible(plain(have), plain(want.list))) return undefined;
      return report(`Type mismatch on variable $${node.name} and argument ${argument} (${typeName(variable.type)} / ${typeName(want)})`, node, { code: "variableMismatch", variableName: node.name }, path);
    }
    if (node.kind === "Null") return want.nonNull ? invalid() : undefined;
    if (want.list) return node.kind === "List" ? node.items.forEach((item) => checkValue(item, want.list, argument, owner, path)) : checkValue(node, want.list, argument, owner, path);
    const type = schema.types.get(want.name);
    if (type.kind === "ENUM") return node.kind === "Enum" && type.values.includes(node.value) ? undefined : invalid();
    if (type.kind === "INPUT") {
      if (node.kind !== "Object") return invalid();
      const given = new Set(node.fields.map(([name]) => name));
      for (const [name, value] of node.fields) {
        if (!type.fields[name] && known(type.name, name)) report(`The local stand-in for GitHub does not implement the input field '${type.name}.${name}'.`, value, { code: "standinNotImplemented" }, path);
        else if (!type.fields[name]) report(`InputObject '${type.name}' doesn't accept argument '${name}'`, value, { code: "argumentNotAccepted", name: type.name, typeName: "InputObject", argumentName: name }, path);
        else checkValue(value, type.fields[name].type, name, `InputObject '${type.name}'`, path);
      }
      for (const [name, field] of Object.entries(type.fields)) {
        if (field.type.nonNull && field.default === undefined && !given.has(name)) report(`Argument '${name}' on InputObject '${type.name}' is required. Expected type ${typeName(field.type)}`, node, { code: "missingRequiredInputObjectAttribute", argumentName: name, argumentType: typeName(field.type), inputObjectType: type.name }, path);
      }
      return undefined;
    }
    const kinds = { Int: ["Int"], Float: ["Int", "Float"], Boolean: ["Boolean"], ID: ["String", "Int"] }[type.name] ?? ["String"];
    return kinds.includes(node.kind) ? undefined : invalid();
  };

  const checkDirectives = (directives, path) => {
    for (const directive of directives) {
      if (!["include", "skip"].includes(directive.name)) { report(`Directive @${directive.name} is not defined`, null, { code: "undefinedDirective", directiveName: directive.name }, path); continue; }
      const condition = directive.args.find((arg) => arg.name === "if");
      if (!condition) report(`Directive '${directive.name}' is missing required arguments: if`, null, { code: "missingRequiredArguments" }, path);
      else checkValue(condition.value, { name: "Boolean", nonNull: true }, "if", `Directive '${directive.name}'`, path);
    }
  };

  const overlaps = (a, b) => [...(schema.possible.get(a) ?? [])].some((one) => schema.possible.get(b)?.has(one));

  const checkSelections = (selections, parent, path, open) => {
    const type = schema.types.get(parent);
    for (const node of selections) {
      checkDirectives(node.directives, path);
      if (node.kind === "Field") {
        const here = [...path, node.alias ?? node.name];
        if (node.name === "__typename") continue;
        const field = type.fields?.[node.name];
        if (!field) {
          if (node.name === "__schema" || node.name === "__type") report("The local stand-in for GitHub does not support introspection.", node, { code: "standinNotImplemented" }, here);
          else if (known(parent, node.name)) report(`The local stand-in for GitHub does not implement the field '${parent}.${node.name}'. GitHub has it; this stand-in cannot answer it.`, node, { code: "standinNotImplemented", typeName: parent, fieldName: node.name }, here);
          else report(`Field '${node.name}' doesn't exist on type '${parent}'`, node, { code: "undefinedField", typeName: parent, fieldName: node.name }, here);
          continue;
        }
        const given = new Set();
        for (const arg of node.args) {
          given.add(arg.name);
          if (!field.args[arg.name] && known(`${parent}.${node.name}`, arg.name)) report(`The local stand-in for GitHub does not implement the argument '${arg.name}' of '${parent}.${node.name}'.`, arg, { code: "standinNotImplemented" }, here);
          else if (!field.args[arg.name]) report(`Field '${node.name}' doesn't accept argument '${arg.name}'`, arg, { code: "argumentNotAccepted", name: node.name, typeName: "Field", argumentName: arg.name }, here);
          else checkValue(arg.value, field.args[arg.name].type, arg.name, `Field '${node.name}'`, here);
        }
        const missing = Object.entries(field.args).filter(([name, def]) => def.type.nonNull && def.default === undefined && !given.has(name)).map(([name]) => name);
        if (missing.length) report(`Field '${node.name}' is missing required arguments: ${missing.join(", ")}`, node, { code: "missingRequiredArguments", className: "Field", name: node.name, arguments: missing.join(", ") }, here);
        const result = schema.types.get(namedType(field.type));
        if (composite(result) && !node.selections) report(`Field must have selections (field '${node.name}' returns ${result.name} but has no selections. Did you mean '${node.name} { ... }'?)`, node, { code: "selectionMismatch", nodeName: `field '${node.name}'`, typeName: result.name }, here);
        else if (!composite(result) && node.selections) report(`Selections can't be made on ${result.kind === "ENUM" ? "enums" : "scalars"} (field '${node.name}' returns ${result.name} but has selections [${node.selections.map((one) => JSON.stringify(one.name ?? "...")).join(", ")}])`, node, { code: "selectionMismatch", nodeName: `field '${node.name}'`, typeName: result.name }, here);
        else if (node.selections) checkSelections(node.selections, result.name, here, open);
        continue;
      }
      const fragment = node.kind === "Spread" ? document.fragments.get(node.name) : null;
      if (node.kind === "Spread") {
        if (!fragment) { report(`Fragment ${node.name} was used, but not defined`, node, { code: "useAndDefineFragment", fragmentName: node.name }, path); continue; }
        spread.add(node.name);
        if (open.has(node.name)) { report(`Fragment ${node.name} contains an infinite loop`, node, { code: "infiniteLoop" }, path); continue; }
      }
      const on = fragment ? fragment.on : node.on ?? parent;
      const target = schema.types.get(on);
      if (!target) report(`No such type ${on}, so it can't be a fragment condition`, node, { code: "undefinedType", typeName: on }, path);
      else if (!composite(target) || !overlaps(on, parent)) report(`Fragment on ${on} can't be spread inside ${parent}`, node, { code: "cannotSpreadFragment", typeName: on, fragmentName: fragment?.name ?? "unknown", parentName: parent }, path);
      else checkSelections(fragment ? fragment.selections : node.selections, on, path, fragment ? new Set([...open, node.name]) : open);
    }
  };

  const root = operation.kind === "mutation" ? "Mutation" : "Query";
  if (operation.kind === "subscription") stop("Schema is not configured for subscriptions", operation, { code: "missingSubscriptionConfiguration" });
  checkSelections(operation.selections, root, [label], new Set());
  for (const variable of operation.variables) {
    if (!used.has(variable.name)) report(`Variable $${variable.name} is declared by ${by} but not used`, variable, { code: "variableNotUsed", variableName: variable.name }, [label]);
  }
  if (document.operations.length === 1) {
    for (const fragment of document.fragments.values()) {
      if (!spread.has(fragment.name)) report(`Fragment ${fragment.name} was defined, but not used`, fragment, { code: "useAndDefineFragment", fragmentName: fragment.name }, [`fragment ${fragment.name}`]);
    }
  }
  if (errors.length) throw new DocumentError(errors);
}

// ── Werte ───────────────────────────────────────────────────────────────────
/** Prüft einen übergebenen Wert gegen den Typ. GitHub ist streng: eine Zeichenkette ist keine Zahl. */
function coerce(value, type, schema, path, problems) {
  if (value === null || value === undefined) {
    if (type.nonNull) problems.push({ path, explanation: "Expected value to not be null" });
    return null;
  }
  if (type.list) return (Array.isArray(value) ? value : [value]).map((item, index) => coerce(item, type.list, schema, [...path, index], problems));
  const target = schema.types.get(type.name);
  const shown = JSON.stringify(value);
  if (target.kind === "ENUM") {
    if (!target.values.includes(value)) problems.push({ path, explanation: `Expected ${shown} to be one of: ${target.values.join(", ")}` });
    return value;
  }
  if (target.kind === "INPUT") {
    if (typeof value !== "object" || Array.isArray(value)) { problems.push({ path, explanation: `Expected ${shown} to be a key-value object.` }); return null; }
    const made = {};
    for (const name of Object.keys(value)) if (!target.fields[name]) problems.push({ path: [...path, name], explanation: `Field is not defined on ${target.name}` });
    for (const [name, field] of Object.entries(target.fields)) {
      if (Object.hasOwn(value, name)) made[name] = coerce(value[name], field.type, schema, [...path, name], problems);
      else if (field.type.nonNull && field.default === undefined) problems.push({ path: [...path, name], explanation: "Expected value to not be null" });
    }
    return made;
  }
  const fits = {
    Int: () => Number.isInteger(value) && Math.abs(value) <= 2147483647,
    Float: () => typeof value === "number",
    Boolean: () => typeof value === "boolean",
    ID: () => typeof value === "string" || Number.isInteger(value),
  }[target.name] ?? (() => typeof value === "string");
  if (!fits()) problems.push({ path, explanation: `Could not coerce value ${shown} to ${target.name}` });
  return target.name === "ID" ? String(value) : value;
}

function literal(node, variables) {
  if (node.kind === "Variable") return variables[node.name];
  if (node.kind === "List") return node.items.map((item) => literal(item, variables));
  if (node.kind === "Object") return Object.fromEntries(node.fields.map(([name, value]) => [name, literal(value, variables)]).filter(([, value]) => value !== undefined));
  return node.value;
}

function variableValues(operation, given, schema) {
  const values = {};
  const errors = [];
  for (const variable of operation.variables) {
    let value;
    if (Object.hasOwn(given, variable.name)) value = given[variable.name];
    else if (variable.default) value = literal(variable.default, {});
    else if (!variable.type.nonNull) continue;
    const problems = [];
    values[variable.name] = coerce(value, variable.type, schema, [], problems);
    if (problems.length) {
      const where = problems.filter((one) => one.path.length).map((one) => `${one.path.join(".")} (${one.explanation})`).join(", ");
      errors.push(problem(`Variable $${variable.name} of type ${typeName(variable.type)} was provided invalid value${where ? ` for ${where}` : ""}`, variable, { value: value ?? null, problems }));
    }
  }
  if (errors.length) throw new DocumentError(errors);
  return values;
}

// ── ausführen ───────────────────────────────────────────────────────────────
class NullValue extends Error {}

function run(document, operation, values, env, schema, resolvers) {
  const errors = [];
  const skipped = (directives) => directives.some((directive) => {
    const value = literal(directive.args[0].value, values);
    return directive.name === "skip" ? value === true : value !== true;
  });
  const collect = (selections, concrete, into) => {
    for (const node of selections) {
      if (skipped(node.directives)) continue;
      if (node.kind === "Field") {
        const key = node.alias ?? node.name;
        if (!into.has(key)) into.set(key, []);
        into.get(key).push(node);
        continue;
      }
      const fragment = node.kind === "Spread" ? document.fragments.get(node.name) : node;
      const on = node.kind === "Spread" ? fragment.on : node.on;
      if (!on || schema.possible.get(on)?.has(concrete)) collect(fragment.selections, concrete, into);
    }
    return into;
  };

  const complete = (type, value, nodes, path) => {
    if (type.nonNull) {
      const made = complete({ ...type, nonNull: false }, value, nodes, path);
      if (made === null) throw new NullValue();
      return made;
    }
    if (value === null || value === undefined) return null;
    if (type.list) {
      return value.map((item, index) => {
        try { return complete(type.list, item, nodes, [...path, index]); }
        catch (error) { if (error instanceof NullValue && !type.list.nonNull) return null; throw error; }
      });
    }
    const target = schema.types.get(type.name);
    if (!composite(target)) return value;
    const concrete = target.kind === "OBJECT" ? target.name : value.__t;
    return object(value, concrete, nodes.flatMap((node) => node.selections), path);
  };

  const argumentsOf = (node, field) => {
    const args = {};
    for (const [name, def] of Object.entries(field.args)) if (def.default !== undefined) args[name] = literal(def.default, {});
    for (const arg of node.args) {
      const value = literal(arg.value, values);
      if (value !== undefined) args[arg.name] = value;
    }
    return args;
  };

  const object = (source, concrete, selections, path) => {
    const made = {};
    for (const [key, nodes] of collect(selections, concrete, new Map())) {
      const [node] = nodes;
      if (node.name === "__typename") { made[key] = concrete; continue; }
      const field = schema.types.get(concrete).fields[node.name];
      const here = [...path, key];
      try {
        const resolve = resolvers[concrete]?.[node.name];
        const value = resolve ? resolve(source, argumentsOf(node, field), env, { field: node.name }) : source[node.name];
        made[key] = complete(field.type, value, nodes, here);
      } catch (error) {
        if (error instanceof ApiError) errors.push({ type: error.type, path: here, locations: [{ line: node.line, column: node.column }], message: error.message });
        else if (!(error instanceof NullValue)) throw error;
        if (field.type.nonNull) throw new NullValue();
        made[key] = null;
      }
    }
    return made;
  };

  let data = null;
  try { data = object({ __t: null }, operation.kind === "mutation" ? "Mutation" : "Query", operation.selections, []); }
  catch (error) { if (!(error instanceof NullValue)) throw error; }
  return errors.length ? { data, errors } : { data };
}

export function operationOf(document, operationName) {
  const found = operationName ? document.operations.find((one) => one.name === operationName) : document.operations.length === 1 ? document.operations[0] : null;
  if (!found) stop(operationName ? `No operation named "${operationName}"` : "An operation name is required", null, { code: "missingRequiredOperationName" });
  return found;
}

/** Eine Anfrage wie an GitHub: { query, variables, operationName } → { data?, errors? }. `writes` meldet, ob etwas geändert wird. */
export function graphql(request, env, { schema, resolvers, known = () => false, writes = () => {} }) {
  try {
    if (!String(request.query ?? "").trim()) stop("A query attribute must be specified and must be a string.");
    const document = parseDocument(String(request.query));
    const operation = operationOf(document, request.operationName);
    validate(document, operation, schema, known);
    const values = variableValues(operation, request.variables ?? {}, schema);
    if (operation.kind === "mutation") writes();
    return run(document, operation, values, env, schema, resolvers);
  } catch (error) {
    if (error instanceof DocumentError) return { errors: error.errors };
    throw error;
  }
}

/** Ob eine Anfrage etwas ändert, ohne sie auszuführen: Danach richtet sich die Sperre. */
export function isMutation(request) {
  try { return operationOf(parseDocument(String(request.query ?? "")), request.operationName).kind === "mutation"; }
  catch (error) { if (error instanceof DocumentError) return false; throw error; }
}
