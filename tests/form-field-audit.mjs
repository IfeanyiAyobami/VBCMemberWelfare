// Browser compatibility sweep for native field definitions, including inactive
// screens. This does not run React event handlers. The app browser suites cover
// changes, dependencies between fields, permissions and actual form submission.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import ts from "typescript";
import { chromium } from "playwright";

const fields = [];
const forms = [];
const source = (path) => readFileSync(path, "utf8");
const attributes = [
  "name",
  "id",
  "pattern",
  "inputmode",
  "maxlength",
  "minlength",
  "step",
  "min",
  "max",
  "readonly",
  "required",
  "multiple",
  "accept",
  "placeholder",
];
function literal(value) {
  if (value == null) return;
  if (ts.isJsxExpression(value)) value = value.expression;
  if (value && (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)))
    return value.text;
  if (value?.kind === ts.SyntaxKind.TrueKeyword) return true;
}
for (const file of readdirSync("src", { recursive: true }).filter((f) =>
  /\.tsx$|care-runtime\.js$/.test(f),
)) {
  const content = source("src/" + file);
  const sf = ts.createSourceFile(file, content, ts.ScriptTarget.ESNext, true);
  const component = basename(file).split(".")[0];
  function visit(node) {
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const add = (type, attrs = {}) => fields.push({ file, line, type, attrs });
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      if (tag === "form") forms.push({ file, line });
      if (["select", "input", "textarea"].includes(tag)) {
        const a = {};
        for (const p of node.attributes.properties)
          if (ts.isJsxAttribute(p)) {
            const key = p.name.getText().toLowerCase();
            if (key === "type" || attributes.includes(key)) {
              const value = p.initializer ? literal(p.initializer) : true;
              if (value !== undefined) a[key] = value;
            }
          }
        const type = tag === "input" ? a.type || "text" : tag;
        delete a.type;
        const attr = (name) =>
          node.attributes.properties.find((p) => p.name?.text === name);
        const expression = attr("type")?.initializer?.getText() || "";
        // Specialise repeated inputs and conditional controls.
        if (
          component === "GuestDesk" &&
          node.attributes.properties.some(ts.isJsxSpreadAttribute)
        ) {
          const names = {
            select: [
              "gender",
              "age_range",
              "marital_status",
              "born_again",
              "home_visit",
              "discovery_source",
            ],
            textarea: [
              "residential_address",
              "discovery_details",
              "invited_by",
            ],
            input: [
              "surname",
              "other_names",
              "visit_date",
              "occupation",
              "phone",
              "whatsapp",
              "email",
            ],
          };
          for (const name of names[tag])
            add(
              tag !== "input"
                ? tag
                : {
                    visit_date: "date",
                    phone: "tel",
                    whatsapp: "tel",
                    email: "email",
                  }[name] || "text",
              { name },
            );
        } else if (
          component === "MemberOnboarding" &&
          expression.includes("joined")
        ) {
          for (const name of [
            "first",
            "last",
            "phone",
            "email",
            "occupation",
            "address",
            "joined",
          ])
            add(
              { phone: "tel", email: "email", joined: "date" }[name] || "text",
              { name },
            );
        } else if (expression.includes("password")) {
          add("password", a);
          add("text", a);
        } else if (expression.includes("recover")) {
          add("text", a);
          add("email", a);
        } else if (expression !== "{type}") {
          add(type, a);
        }
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const f = node.expression.text,
        args = node.arguments.map(literal);
      const runtime = component === "care-runtime";
      if (
        (component === "JourneyDesk" && f === "field") ||
        (component === "MemberDesk" && f === "input") ||
        (runtime && f === "field")
      ) {
        const a = { name: args[0] || "dynamic" };
        if (runtime && args[4])
          for (const m of args[4].matchAll(
            /(min|max|step|maxlength|pattern)="([^"]+)"/g,
          ))
            a[m[1]] = m[2];
        add(args[runtime ? 3 : 2] || "text", a);
      } else if ((runtime || component === "JourneyDesk") && f === "select")
        add("select", { name: args[0] || "dynamic" });
      else if (runtime && f === "check")
        add("checkbox", { name: args[0] || "dynamic" });
      else if (
        (component === "JourneyDesk" && f === "notes") ||
        (component === "LeaderApp" && f === "field")
      )
        add("textarea", {
          name: args[0] === true ? "note" : args[0] || "note",
        });
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
}

// Literal legacy HTML and the guest widget. Avoid injecting or running either script.
for (const file of [
  "src/lib/care-runtime.js",
  "wordpress/vbc-care-bridge/elementor-guest-form.html",
]) {
  const html = source(file);
  for (const m of html.matchAll(/<(input|select|textarea|form)\b([^>]*?)>/gi)) {
    const line = html.slice(0, m.index).split("\n").length;
    if (m[1] === "form") {
      forms.push({ file, line });
      continue;
    }
    const attrs = {};
    for (const [, k, v] of m[2].matchAll(/([\w-]+)="([^"]*)"/g)) {
      if (attributes.includes(k) || k === "type") attrs[k] = v;
    }
    if (attrs.id === "${id}") continue;
    const type = m[1] === "input" ? attrs.type || "text" : m[1];
    delete attrs.type;
    fields.push({ file, line, type, attrs });
  }
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.HCO_CHROMIUM_PATH || undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 369, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  await page.setContent(
    '<meta name="viewport" content="width=device-width, initial-scale=1"><main></main>',
  );
  const problems = [];
  const totals = {};
  const excluded = { hidden: 0, readonly: 0 };

  for (const { file, line, type, attrs: a } of fields) {
    if (type === "hidden") {
      excluded.hidden++;
      continue;
    }
    const at = file + ":" + line + " " + type + " " + (a.name || a.id || "");
    try {
      await page.evaluate(
        ({ type, a }) => {
          const el = document.createElement(
            ["textarea", "select"].includes(type) ? type : "input",
          );
          if (el.tagName === "INPUT") el.type = type;
          for (const [k, v] of Object.entries(a))
            el.setAttribute(k, v === true ? "" : v);
          if (type === "select")
            el.append(new Option("Choose", ""), new Option("Fixture", "test"));
          document.querySelector("main").replaceChildren(el);
        },
        { type, a },
      );
      const field = page.locator("main > *");
      if (a.readonly) {
        assert(!(await field.isEditable()));
        excluded.readonly++;
        continue;
      }
      if (type === "file") {
        const csv = /csv/.test(a.accept);
        await field.setInputFiles({
          name: csv ? "test.csv" : "test.png",
          mimeType: csv ? "text/csv" : "image/png",
          buffer: Buffer.from("test"),
        });
        assert.equal(await field.evaluate((e) => e.files.length), 1);
        await field.setInputFiles([]);
      } else if (type === "checkbox" || type === "radio") {
        await field.check();
        assert(await field.isChecked());
        if (type === "checkbox") await field.uncheck();
      } else if (type === "select") {
        await field.selectOption("test");
        assert.equal(await field.inputValue(), "test");
        await field.selectOption("");
      } else {
        let value =
          {
            date: "2025-06-30",
            month: "2025-06",
            time: "17:00",
            "datetime-local": "2025-06-30T17:00",
            password: "Test_235!Alpha",
            email: "test@example.test",
            url: "https://example.test",
            tel: "08015550123",
          }[type] || "Ọlá Test 23B";
        if (["date", "datetime-local", "time", "month"].includes(type)) {
          if (a.min && value < a.min) value = a.min;
          if (a.max && value > a.max) value = a.max;
        }
        if (type === "number") value = String(a.min ?? "1");
        else if (a.inputmode === "decimal") value = "12.50";
        else if (a.inputmode === "numeric")
          value = a.placeholder === "DD/MM/YYYY" ? "30062025" : "0481";
        else if (a.inputmode === "tel") value = "08015550123";
        else if (a.inputmode === "email") value = "user@example.test";
        else if (a.inputmode === "url") value = "https://example.test";
        if (a.pattern === "[0-9]{6}") value = "048123";
        if (a.pattern === "[a-z0-9_]+") value = "fixture_1";
        if (a.pattern === "[a-zA-Z_]{2,10}") value = "en_GB";
        if (a.maxlength) value = value.slice(0, Number(a.maxlength));
        await field.fill(value, { timeout: 1800 });
        assert.equal(await field.inputValue(), value);
        assert.equal(await field.evaluate((el) => el.validationMessage), "");
        await field.clear();
        assert.equal(await field.inputValue(), "");
      }
      totals[type] = (totals[type] || 0) + 1;
    } catch (error) {
      problems.push(at + " " + String(error).slice(0, 160));
    }
  }
  console.log({
    formDeclarations: forms.length,
    fieldCases: fields.length,
    excluded,
    totals,
  });
  assert.deepEqual(problems, []);
  console.log(
    "PASS isolated native fields. Conditional state and saves require the workflow suites.",
  );
} finally {
  await browser.close();
}
