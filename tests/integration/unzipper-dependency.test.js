'use strict';

/**
 * @file unzipper-dependency.test.js
 * @description Real-library regression for GHSA-2756-j7rr-9464 (unzipper <= 0.12.3),
 * reached through `exceljs`, whose streaming workbook reader is its only consumer.
 * The application reads spreadsheets with `workbook.xlsx.readFile` (JSZip), never
 * through unzipper; the `exceljs → unzipper` override in package.json lifts the
 * pinned 0.10 line to the patched release, and these tests pin both the fix and
 * the compatibility of the reader exceljs builds on it.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { finished } = require('node:stream/promises');
const ExcelJS = require('exceljs');

/** Resolves a package exactly as exceljs resolves it. */
const fromExceljs = (name) => require(require.resolve(name, { paths: [path.dirname(require.resolve('exceljs'))] }));

const unzipper = fromExceljs('unzipper');
const JSZip = fromExceljs('jszip');

let workspace;
beforeEach(() => { workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'unzipper-probe-')); });
afterEach(() => { fs.rmSync(workspace, { recursive: true, force: true }); });

test('Extract keeps an entry whose path only shares the target prefix inside the target', async () => {
  const zip = new JSZip();
  zip.file('inside.txt', 'kept');
  // `<workspace>/out-evil/…` starts with `<workspace>/out`: the sibling-prefix bypass.
  zip.file('../out-evil/escaped.txt', 'written outside the extraction root');
  const archive = await zip.generateAsync({ type: 'nodebuffer' });

  const target = path.join(workspace, 'out');
  const extraction = Readable.from([archive]).pipe(unzipper.Extract({ path: target }));
  await finished(extraction).catch(() => {});

  expect(fs.existsSync(path.join(workspace, 'out-evil', 'escaped.txt'))).toBe(false);
  expect(fs.readFileSync(path.join(target, 'inside.txt'), 'utf8')).toBe('kept');
});

test('the exceljs streaming reader still reads a real workbook through unzipper', async () => {
  const file = path.join(workspace, 'probe.xlsx');
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Students').addRows([['matricule', 'name'], ['STU-001', 'Synthetic Student']]);
  await workbook.xlsx.writeFile(file);

  const rows = [];
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, { sharedStrings: 'cache', worksheets: 'emit' });
  for await (const worksheet of reader) {
    for await (const row of worksheet) rows.push(row.values.slice(1));
  }
  expect(rows).toEqual([['matricule', 'name'], ['STU-001', 'Synthetic Student']]);
});
