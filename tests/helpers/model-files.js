'use strict';

/**
 * @file model-files.js
 * @description Loads every Mongoose model file of the backend from disk.
 *
 * Contract tests read model files from disk rather than trusting
 * `mongoose.modelNames()`: several registries require their models lazily, so a
 * model no test imported would otherwise be invisible to the check — and
 * invisible is how it would reach production.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const MODEL_ROOTS = Object.freeze(['modules', 'shared']);

/**
 * Lists every `*.model.js` file below `dir`.
 *
 * @param {string} dir
 * @param {string[]} [acc]
 * @returns {string[]}
 */
const modelFiles = (dir, acc = []) => {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name === 'node_modules' || item.name.startsWith('.')) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) modelFiles(full, acc);
    else if (/\.model\.js$/.test(item.name)) acc.push(full);
  }
  return acc;
};

/**
 * Requires every model file under `modules/` and `shared/`, so that each schema is
 * compiled and registered on the default Mongoose connection.
 *
 * @returns {void}
 */
const loadAllModels = () => {
  for (const root of MODEL_ROOTS) {
    for (const file of modelFiles(path.join(ROOT, root))) require(file);
  }
};

module.exports = { loadAllModels };
