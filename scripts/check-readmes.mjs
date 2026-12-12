#!/usr/bin/env node
// Verifies the 9-locale README & localized docs system.
import { existsSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const base = "https://github.com/zealakit/media/blob/main";
const locales = [
  "en-US",
  "vi-VN",
  "zh-CN",
  "ru-RU",
  "es-ES",
  "ja-JP",
  "lo-LA",
  "fr-FR",
  "de-DE",
];
const packages = [
  { dir: "image", name: "@zealakit/media-image" },
  { dir: "video", name: "@zealakit/media-video" },
  { dir: "audio", name: "@zealakit/media-audio" },
];
const rootOverviewFiles = locales.map(
  (locale) => `docs/overview/overview.${locale}.md`,
);

const errors = [];
const fail = (message) => errors.push(message);

const strip = (text) =>
  text.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, ""));

const headings = (text) =>
  [...text.matchAll(/^(#{1,6}) (.+)$/gm)].map(
    (match) => `${match[1]} ${match[2]}`,
  );

const codeBlocks = (text) =>
  [...text.matchAll(/```(\w*)\n([\s\S]*?)```/g)].map((m) => m[0]);

const tableShapes = (text) =>
  strip(text)
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => (line.match(/(?<!\\)\|/g) ?? []).length);

const STATUS_LINE =
  /^(Status:|Trạng thái:|状态：|Статус:|Estado:|ステータス:|ສະຖານະ:|Statut\s*:)/;
const FIXED_CELL = /^[\s\p{N}\p{P}]*$/u;
const codeSpans = (text) =>
  [...text.matchAll(/`([^`]*)`/g)].map((match) => match[1]);

const tableCells = (text) =>
  strip(text)
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) => {
      const cells = line
        .split(/(?<!\\)\|/)
        .slice(1, -1)
        .map((cell) => cell.trim());
      return cells.map((cell) => {
        const spans = codeSpans(cell);
        const rest = cell.replace(/`[^`]*`/g, "");
        return FIXED_CELL.test(rest) ? { fixed: cell } : { spans };
      });
    });

const statusCodeSpans = (text) => {
  const lines = strip(text).split("\n");
  const start = lines.findIndex((line) => STATUS_LINE.test(line));
  if (start === -1) return null;
  const paragraph = [];
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined || (index > start && line.trim() === "")) break;
    paragraph.push(line);
  }
  return codeSpans(paragraph.join("\n"));
};

function hasWrappedParagraphs(file, text) {
  const lines = text.split("\n");
  let inFence = false;
  let prevProse = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      inFence = !inFence;
      prevProse = false;
      continue;
    }
    if (inFence) continue;
    const trimmed = line.trim();
    if (
      trimmed === "" ||
      /^(#{1,6}\s|>|\||[-*+]\s|\d+\.\s|---|===|!\[)/.test(trimmed)
    ) {
      prevProse = false;
      continue;
    }
    if (prevProse) {
      fail(`${file}:${i + 1}: hard-wrapped paragraph line`);
      return;
    }
    prevProse = true;
  }
}

function checkCommon(file, text, expectedH1, { requireNote = false } = {}) {
  const prose = strip(text);
  if (!text.startsWith(`# ${expectedH1}`)) {
    fail(`${file}: H1 must start with "# ${expectedH1}"`);
  }
  if (/\]\((?!https?:\/\/|#|mailto:)/.test(prose)) {
    fail(`${file}: relative link found`);
  }
  if (/!\[[^\]]*\]\((?!https?:\/\/)/.test(prose)) {
    fail(`${file}: image must use an absolute URL`);
  }
  if (
    /\]\(https:\/\/github\.com\/zealakit\/media\/blob\/main[^)]*\.(png|jpe?g|gif|svg)(?!\?raw=true)/.test(
      prose,
    )
  ) {
    fail(`${file}: image URL must end with ?raw=true`);
  }
  if (requireNote && !prose.includes("> **Note**")) {
    fail(`${file}: missing > **Note**`);
  }
  if (prose.includes(".agents/skills")) {
    fail(`${file}: forbidden .agents/skills link`);
  }
  if (/\bTODO\b/.test(prose)) {
    fail(`${file}: contains TODO`);
  }
  hasWrappedParagraphs(file, text);
}

function checkTranslatedGroup(
  files,
  sourceFile,
  expectedH1,
  { checkStatus = false } = {},
) {
  const texts = {};
  for (const file of files) {
    const abs = path.join(root, file);
    if (!existsSync(abs)) {
      fail(`${file} is missing`);
      continue;
    }
    texts[file] = readFileSync(abs, "utf8");
  }

  const source = texts[sourceFile];
  if (!source) return;

  for (const file of files) {
    const text = texts[file];
    if (!text) continue;
    const prose = strip(text);
    checkCommon(file, text, expectedH1, { requireNote: checkStatus });

    for (const target of files) {
      if (!text.includes(`](${base}/${target})`)) {
        fail(`${file}: language switcher misses ${target}`);
      }
    }

    if (file === sourceFile) continue;

    const same = (label, left, right) => {
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        fail(`${file}: ${label} differ from ${sourceFile}`);
      }
    };
    same("headings", headings(strip(source)), headings(prose));
    same("code blocks", codeBlocks(source), codeBlocks(text));
    same("table shapes", tableShapes(source), tableShapes(prose));

    const sourceRows = tableCells(source);
    const rows = tableCells(text);
    for (const [index, sourceRow] of sourceRows.entries()) {
      const row = rows[index];
      if (!row) continue;
      for (const [cellIndex, sourceCell] of sourceRow.entries()) {
        const cell = row[cellIndex];
        if (!cell) continue;
        if (JSON.stringify(sourceCell) !== JSON.stringify(cell)) {
          fail(
            `${file}: table row ${index + 1} cell ${cellIndex + 1} differs from ${sourceFile}`,
          );
        }
      }
    }

    if (checkStatus) {
      const sourceStatus = statusCodeSpans(source);
      const status = statusCodeSpans(text);
      if (JSON.stringify(sourceStatus) !== JSON.stringify(status)) {
        fail(`${file}: status line inline code differs from ${sourceFile}`);
      }
    }
  }
}

function checkSingleLineSwitcher(file, text, targets) {
  const line = text
    .split("\n")
    .find((candidate) =>
      targets.every((target) => candidate.includes(`](${base}/${target})`)),
    );
  if (!line) {
    fail(`${file}: language links must be on a single line`);
    return;
  }
  const expectedSeparatorCount = targets.length - 1;
  const actualSeparatorCount = (line.match(/ · /g) ?? []).length;
  if (actualSeparatorCount < expectedSeparatorCount) {
    fail(`${file}: language links on switcher line must be separated by " · "`);
  }
}

// 1. Legacy README_VI.md / README_CN.md must not exist
for (const legacy of [
  "README_VI.md",
  "README_CN.md",
  ...packages.flatMap((p) => [
    `packages/${p.dir}/README_VI.md`,
    `packages/${p.dir}/README_CN.md`,
  ]),
]) {
  if (existsSync(path.join(root, legacy))) {
    fail(`Legacy file must be removed: ${legacy}`);
  }
}

// 2. Root README.md regular file (no docs/README.md)
const rootReadme = path.join(root, "README.md");
if (!existsSync(rootReadme)) {
  fail("README.md is missing");
} else {
  const stat = lstatSync(rootReadme);
  if (existsSync(path.join(root, "docs/README.md"))) {
    fail("docs/README.md must not exist (keep README.md at root only)");
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    fail("README.md must be a regular file at root (not a symlink)");
  }
  const readmeText = readFileSync(rootReadme, "utf8");
  checkCommon("README.md", readmeText, "@zealakit/media", {
    requireNote: true,
  });
  for (const file of rootOverviewFiles) {
    if (!readmeText.includes(`](${base}/${file})`)) {
      fail(`README.md: missing link to ${file}`);
    }
  }
  checkSingleLineSwitcher("README.md", readmeText, rootOverviewFiles);
  for (const pkg of packages) {
    const pkgOverview = `docs/packages/${pkg.dir}/overview.en-US.md`;
    if (!readmeText.includes(`](${base}/${pkgOverview})`)) {
      fail(`README.md: missing link to ${pkgOverview}`);
    }
  }
}

// 3. Root overviews (9 locales)
checkTranslatedGroup(
  rootOverviewFiles,
  "docs/overview/overview.en-US.md",
  "@zealakit/media",
  { checkStatus: true },
);

// 4. Package overviews (27 files) & real npm cards (3 files)
let pkgOverviewCount = 0;
for (const pkg of packages) {
  const pkgFiles = locales.map(
    (locale) => `docs/packages/${pkg.dir}/overview.${locale}.md`,
  );
  pkgOverviewCount += pkgFiles.length;
  checkTranslatedGroup(
    pkgFiles,
    `docs/packages/${pkg.dir}/overview.en-US.md`,
    pkg.name,
    { checkStatus: true },
  );

  const cardRel = `packages/${pkg.dir}/README.md`;
  const cardAbs = path.join(root, cardRel);
  if (!existsSync(cardAbs)) {
    fail(`${cardRel} is missing`);
  } else {
    if (lstatSync(cardAbs).isSymbolicLink()) {
      fail(`${cardRel} must be a real file (not a symlink)`);
    }
    const cardText = readFileSync(cardAbs, "utf8");
    checkCommon(cardRel, cardText, pkg.name, { requireNote: true });
    for (const target of pkgFiles) {
      if (!cardText.includes(`](${base}/${target})`)) {
        fail(`${cardRel}: missing link to ${target}`);
      }
    }
    checkSingleLineSwitcher(cardRel, cardText, pkgFiles);
  }
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  `check-readmes: verified root README.md, ${rootOverviewFiles.length} root overviews, ${pkgOverviewCount} package overviews, and ${packages.length} package npm cards.`,
);
