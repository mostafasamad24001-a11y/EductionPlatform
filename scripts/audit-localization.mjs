import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = path.join(root, "apps/web/src");
const requireWeb = createRequire(path.join(root, "apps/web/package.json"));
const ts = requireWeb("typescript");
const uiProps = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "aria-placeholder",
  "aria-valuetext",
  "caption",
  "description",
  "errorMessage",
  "helperText",
  "label",
  "placeholder",
  "title",
  "tooltip",
]);
const displayProps = new Set([
  "actionLabel",
  "caption",
  "description",
  "emptyMessage",
  "errorMessage",
  "heading",
  "helperText",
  "label",
  "message",
  "placeholder",
  "successMessage",
  "title",
  "tooltip",
]);
const uiCallNames = new Set([
  "alert",
  "confirm",
  "error",
  "info",
  "notify",
  "setError",
  "setFormError",
  "setLocalError",
  "setSuccess",
  "showToast",
  "success",
  "toast",
  "warning",
]);
const enumPropertyNames = new Set([
  "availability",
  "eligibility",
  "role",
  "status",
  "state",
]);
const details = process.argv.includes("--details");
const supportedExtensions = new Set([".ts", ".tsx", ".js", ".jsx"]);
const candidates = new Map();

function isCandidateText(value) {
  return typeof value === "string" && /\p{L}/u.test(value.trim());
}

function normalize(value) {
  return value.trim().replace(/\s+/g, " ").replaceAll("|", "\\|");
}

function addCandidate(file, sourceFile, node, category, value) {
  if (!isCandidateText(value)) return;
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const relative = path.relative(root, file).split(path.sep).join("/");
  const text = normalize(value);
  const key = `${relative}:${line}:${category}:${text}`;
  candidates.set(key, { file: relative, line, category, text });
}

function staticText(node) {
  if (ts.isStringLiteralLike(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (
    ts.isJsxExpression(node) &&
    node.expression &&
    (ts.isStringLiteralLike(node.expression) ||
      ts.isNoSubstitutionTemplateLiteral(node.expression))
  ) {
    return node.expression.text;
  }
  return null;
}

function propertyName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isStringLiteralLike(node)) return node.text;
  return null;
}

function callName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return null;
}

function isUiMessageCall(expression) {
  if (uiCallNames.has(callName(expression))) return true;
  return (
    ts.isPropertyAccessExpression(expression) &&
    expression.expression.getText() === "toast"
  );
}

function isTestOrGenerated(relative) {
  return (
    /\.d\.ts$/.test(relative) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(relative) ||
    /(^|\/)(__tests__|tests|test|__mocks__|generated)(\/|$)/.test(relative) ||
    /(^|\/)test-setup\.[cm]?[jt]sx?$/.test(relative)
  );
}

function sourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    const absolute = path.join(directory, entry);
    const stat = statSync(absolute);
    if (stat.isDirectory()) files.push(...sourceFiles(absolute));
    else if (supportedExtensions.has(path.extname(entry))) files.push(absolute);
  }
  return files;
}

function scan(file) {
  const source = readFileSync(file, "utf8");
  const kind = file.endsWith(".tsx") || file.endsWith(".jsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);

  function visit(node) {
    if (ts.isJsxText(node)) {
      addCandidate(file, sourceFile, node, "jsx-text", node.text);
    } else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sourceFile);
      const value = node.initializer && staticText(node.initializer);
      if (uiProps.has(name) && value !== null) {
        addCandidate(file, sourceFile, node, "ui-attribute", value);
      }
    } else if (ts.isPropertyAssignment(node)) {
      const key = propertyName(node.name);
      const value = staticText(node.initializer);
      if (key && displayProps.has(key) && value !== null) {
        addCandidate(file, sourceFile, node, "display-property", value);
      }
    } else if (ts.isCallExpression(node) && isUiMessageCall(node.expression)) {
      for (const arg of node.arguments) {
        const value = staticText(arg);
        if (value !== null) addCandidate(file, sourceFile, arg, "ui-message", value);
      }
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      !/(\bt\s*\(|StatusBadge|AcademicStatusBadge|ParticipationStatusBadge|format[A-Z])/u.test(
        node.expression.getText(sourceFile),
      ) &&
      [...enumPropertyNames].some((name) =>
        new RegExp(`\\.${name}\\b|\\b${name}\\s*\\??:`, "u").test(
          node.expression.getText(sourceFile),
        ),
      )
    ) {
      addCandidate(
        file,
        sourceFile,
        node,
        "dynamic-enum-review",
        `{${node.expression.getText(sourceFile)}}`,
      );
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

for (const file of sourceFiles(webRoot)) {
  const relative = path.relative(webRoot, file).split(path.sep).join("/");
  if (!isTestOrGenerated(relative)) scan(file);
}

const records = [...candidates.values()].sort(
  (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.category.localeCompare(b.category),
);
const byCategory = new Map();
const byFile = new Map();
for (const item of records) {
  byCategory.set(item.category, (byCategory.get(item.category) ?? 0) + 1);
  byFile.set(item.file, (byFile.get(item.file) ?? 0) + 1);
}

console.log(`Localization candidate scan: ${records.length} candidates`);
console.log("Heuristic categories:");
for (const [category, count] of [...byCategory].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  ${category}: ${count}`);
}
console.log("Files with the most candidates:");
for (const [file, count] of [...byFile].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 30)) {
  console.log(`  ${file}: ${count}`);
}
console.log("Run with --details for candidate file:line locations and text.");
if (details) {
  console.log("\nCandidates:");
  for (const item of records) {
    console.log(`${item.file}:${item.line} [${item.category}] ${item.text}`);
  }
}
