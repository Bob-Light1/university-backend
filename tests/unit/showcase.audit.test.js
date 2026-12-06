'use strict';

/**
 * @file showcase.audit.test.js
 * @description Showcase validation and its audit-journal projection.
 *
 * The journal must record that a text changed without ever storing the text,
 * must accept the showcase as a GLOBAL entity (no campus), and must keep
 * refusing a global scope for every campus-scoped entity.
 */
const mongoose = require('mongoose');
const { validateShowcasePatch } = require('../../modules/campus/validations/showcase.schema');
const { source, project, FIELDS } = require('../../modules/campus/showcase.audit');
const { effectiveConfig, applyPatch } = require('../../modules/campus/showcase.service');
const { service: audit, constants: { LIMIT, MODE, SCOPE, ACTION, ACTOR } } = require('../../modules/audit');
const { validateMetadata } = require('../../modules/audit/audit.validation');
const { projectChanges } = require('../../modules/audit/audit.projection');

describe('validateShowcasePatch', () => {
  test('accepts a complete, valid change', () => {
    expect(validateShowcasePatch({
      revision: 3, mode: 'institution', sections: { figures: true, faq: false },
      figureKeys: ['students'], defaultLocale: 'fr',
      copy: { fr: { heroTitle: 'Bienvenue', heroBody: null }, ar: { closingTitle: 'مرحبا' } },
    })).toEqual([]);
  });

  test.each([
    ['body', null],
    ['body', []],
    ['revision', { mode: 'full' }],
    ['revision', { revision: -1, mode: 'full' }],
    ['revision', { revision: 1.5, mode: 'full' }],
    ['body', { revision: 0 }],
    ['theme', { revision: 0, theme: 'dark' }],
    ['mode', { revision: 0, mode: 'banner' }],
    ['sections', { revision: 0, sections: [] }],
    ['sections.hero', { revision: 0, sections: { hero: false } }],
    ['sections.faq', { revision: 0, sections: { faq: 'no' } }],
    ['figureKeys', { revision: 0, figureKeys: ['revenue'] }],
    ['figureKeys', { revision: 0, figureKeys: ['students', 'students'] }],
    ['defaultLocale', { revision: 0, defaultLocale: 'xx' }],
    ['copy.xx', { revision: 0, copy: { xx: { heroTitle: 'a' } } }],
    ['copy.fr', { revision: 0, copy: { fr: 'Bienvenue' } }],
    ['copy.fr.tagline', { revision: 0, copy: { fr: { tagline: 'a' } } }],
    ['copy.fr.heroTitle', { revision: 0, copy: { fr: { heroTitle: 42 } } }],
    ['copy.fr.heroTitle', { revision: 0, copy: { fr: { heroTitle: 'x'.repeat(121) } } }],
  ])('refuses %s', (field, body) => {
    expect(validateShowcasePatch(body)).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
  });

  test('length limits apply to the trimmed text', () => {
    expect(validateShowcasePatch({ revision: 0, copy: { fr: { heroTitle: `  ${'x'.repeat(120)}  ` } } })).toEqual([]);
  });
});

describe('showcase audit projection', () => {
  test('stays within the journal change limit', () => {
    expect(Object.keys(FIELDS).length).toBeLessThanOrEqual(LIMIT.CHANGES);
  });

  test('a text change is recorded as redacted — the event never carries the text', () => {
    const before = effectiveConfig(null);
    const after = applyPatch(before, { copy: { fr: { heroTitle: 'Secret announcement draft' } }, mode: 'institution' });
    const changes = projectChanges(source, project(before), project(after));
    expect(changes).toEqual(expect.arrayContaining([
      { field: 'copy_fr_heroTitle', mode: MODE.REDACTED },
      expect.objectContaining({ field: 'mode', before: 'full', after: 'institution' }),
    ]));
    expect(JSON.stringify(changes)).not.toMatch(/Secret announcement draft/);
  });

  test('every field of a fully written configuration is projectable', () => {
    const everything = effectiveConfig({
      sections: { figures: true }, figureKeys: ['teachers'],
      copy: Object.fromEntries(['en', 'fr', 'es', 'ar', 'zh-CN', 'de', 'pt', 'it', 'ru', 'ja'].map((locale) => [locale, {
        heroTitle: 't', heroBody: 'b', closingTitle: 'c', closingBody: 'd',
      }])),
    });
    const changes = projectChanges(source, project(effectiveConfig(null)), project(everything));
    expect(changes.length).toBeLessThanOrEqual(LIMIT.CHANGES);
    expect(changes.filter((change) => change.mode === MODE.REDACTED)).toHaveLength(40);
  });
});

describe('journal scope for the showcase', () => {
  const metadata = (entityType, scope, module) => ({
    entityType, module, entityId: new mongoose.Types.ObjectId(), scope,
    schoolCampus: scope === SCOPE.CAMPUS ? new mongoose.Types.ObjectId() : null, partnerId: null,
    action: ACTION.CONFIGURE, source: { module, operation: 'configure' },
    actor: { kind: ACTOR.USER, id: new mongoose.Types.ObjectId(), role: 'ADMIN', source: 'configure' },
    reason: null, related: [],
  });

  test('the showcase is a GLOBAL entity owned by the campus module', () => {
    expect(() => validateMetadata(metadata('InstitutionShowcase', SCOPE.GLOBAL, 'campus'))).not.toThrow();
    expect(() => validateMetadata(metadata('InstitutionShowcase', SCOPE.CAMPUS, 'campus'))).toThrow('AUDIT_SCOPE_REQUIRED');
  });

  test('a campus-scoped entity still cannot be journaled as global', () => {
    expect(() => validateMetadata(metadata('Announcement', SCOPE.GLOBAL, 'announcement'))).toThrow('AUDIT_SCOPE_REQUIRED');
  });

  test('a mutation can be allocated with the showcase source', () => {
    expect(() => audit.createMutation(source, {
      entityId: new mongoose.Types.ObjectId(), scope: SCOPE.GLOBAL, schoolCampus: null,
      operation: 'configure', action: ACTION.CONFIGURE,
      actor: { kind: ACTOR.USER, id: new mongoose.Types.ObjectId().toString(), role: 'ADMIN', source: 'configure' },
    })).not.toThrow();
  });
});
