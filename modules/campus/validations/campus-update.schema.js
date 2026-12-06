'use strict';

/**
 * @file campus-update.schema.js
 * @description Role-aware field allowlist for PUT /api/campus/:id.
 *
 * The route reaches the generic update, which writes whatever it receives. The
 * Campus document also carries the tenant's commercial offer, its public slug,
 * its commission rules and its admission requirements — each owned by a
 * dedicated, audited route. Without this gate a CAMPUS_MANAGER could upgrade
 * their own plan with a single request.
 *
 * Contract:
 *   - 400 — body is not a non-empty object, a key is unknown, or a value breaks
 *     a rule the schema alone cannot express (status, image URL);
 *   - 403 — the key exists but the caller's role may not write it here.
 * Every refused key is reported in `errors[{ field, message }]`; nothing is
 * silently dropped, so a client never mistakes a refusal for a saved change.
 */

const { sendError, sendValidationError } = require('../../../shared/utils/response-helpers');
const { isGlobalRole } = require('../../../shared/utils/validation-helpers');
const { toPublicUrl } = require('../../../shared/utils/public-url');

/** Writable by the campus manager and by global roles. */
const SHARED_FIELDS = Object.freeze(['manager_name', 'manager_phone', 'email', 'campus_image', 'location']);

/**
 * Writable by ADMIN / DIRECTOR only. `campus_name` belongs here: it is printed
 * on official documents and shown on the public showcase.
 */
const GLOBAL_FIELDS = Object.freeze([
  'campus_name', 'campus_number', 'campusSlug', 'programs', 'nextBatchDate', 'portalStats', 'status',
]);

/** Campus paths that exist but are owned by another route — refused for every role. */
const PROTECTED_FIELDS = Object.freeze({
  password:              'Use PATCH /api/campus/:id/password.',
  entitlement:           'Managed through the entitlement endpoints.',
  entitlementAudit:      'Append-only ledger.',
  aiEntitlementAudit:    'Append-only ledger.',
  commissionConfig:      'Managed through the partner commission settings.',
  admissionRequirements: 'Managed through the admission configuration.',
  admissionWriteVersion: 'Managed through the admission configuration.',
  defaultLanguage:       'Use PATCH /api/campus/:id/defaults.',
  defaultTimezone:       'Use PATCH /api/campus/:id/defaults.',
  defaultGradeFormat:    'Use PATCH /api/campus/:id/defaults.',
  lastLogin:             'System-managed.',
  schoolCampus:          'Not a Campus field.',
  _id:                   'Immutable.',
  __v:                   'System-managed.',
  createdAt:             'System-managed.',
  updatedAt:             'System-managed.',
});

/** Status values reachable by an edit; `archived` goes through DELETE (soft delete). */
const EDITABLE_STATUSES = Object.freeze(['active', 'inactive']);

/** Allowed keys of the nested objects, mirrored from campus.model.js. */
const NESTED_KEYS = Object.freeze({
  location:               Object.freeze(['address', 'city', 'country', 'coordinates']),
  'location.coordinates': Object.freeze(['lat', 'lng']),
  portalStats:            Object.freeze(['studentsTrained', 'placementRate', 'partnerCompanies']),
});

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Reports keys of a nested object that the schema does not declare.
 * @returns {Array<{field: string, message: string}>}
 */
const unknownNestedKeys = (path, value) => {
  if (!isPlainObject(value)) return [{ field: path, message: `${path} must be an object.` }];
  const allowed = NESTED_KEYS[path];
  const errors = [];
  for (const key of Object.keys(value)) {
    const child = `${path}.${key}`;
    if (!allowed.includes(key)) {
      errors.push({ field: child, message: `${child} is not an editable field.` });
    } else if (NESTED_KEYS[child] && value[key] !== null && value[key] !== undefined) {
      errors.push(...unknownNestedKeys(child, value[key]));
    }
  }
  return errors;
};

/**
 * Value rules the Mongoose schema does not enforce on this route.
 * @returns {Array<{field: string, message: string}>}
 */
const valueErrors = (body) => {
  const errors = [];
  if ('status' in body && !EDITABLE_STATUSES.includes(body.status)) {
    errors.push({ field: 'status', message: `status must be one of: ${EDITABLE_STATUSES.join(', ')}. Archive with DELETE.` });
  }
  if ('campus_image' in body && body.campus_image !== null && body.campus_image !== ''
      && !toPublicUrl(body.campus_image, { allowLoopbackHttp: false })) {
    errors.push({ field: 'campus_image', message: 'campus_image must be a credential-free https URL.' });
  }
  for (const path of ['location', 'portalStats']) {
    if (path in body && body[path] !== null) errors.push(...unknownNestedKeys(path, body[path]));
  }
  return errors;
};

/**
 * Express middleware — runs after authenticate/authorize, before the generic update.
 */
const validateCampusUpdate = (req, res, next) => {
  const body = req.body;
  if (!isPlainObject(body) || Object.keys(body).length === 0) {
    return sendValidationError(res, [{ field: 'body', message: 'Provide at least one field to update.' }]);
  }

  const keys = Object.keys(body);
  const unknown = keys
    .filter((key) => !SHARED_FIELDS.includes(key) && !GLOBAL_FIELDS.includes(key) && !(key in PROTECTED_FIELDS))
    .map((field) => ({ field, message: `${field} is not an editable campus field.` }));
  if (unknown.length) return sendValidationError(res, unknown);

  const global = isGlobalRole(req.user.role);
  const forbidden = keys
    .filter((key) => key in PROTECTED_FIELDS || (!global && GLOBAL_FIELDS.includes(key)))
    .map((field) => ({ field, message: PROTECTED_FIELDS[field] ?? `${field} can only be changed by an administrator or director.` }));
  if (forbidden.length) {
    return sendError(res, 403, 'Some fields cannot be changed with your role or through this route.', forbidden);
  }

  const invalid = valueErrors(body);
  if (invalid.length) return sendValidationError(res, invalid);

  return next();
};

module.exports = {
  validateCampusUpdate,
  SHARED_FIELDS,
  GLOBAL_FIELDS,
  PROTECTED_FIELDS,
  EDITABLE_STATUSES,
};
