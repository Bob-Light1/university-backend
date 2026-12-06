const express = require('express');
const {
  getUploadSignature,
  createCampus,
  getAllCampus,
  loginCampus,
  updateCampus,
  getOneCampus,
  updateCampusPassword,
  deleteCampus,
  restoreCampus,
  getCampusContext,
  getCampusClasses,
  getCampusTeachers,
  getCampusStudents,
  getCampusDashboardStats,
  getCampusStudentsStats,
  getCampusDepartments,
  getCampusMentors,
  getCampusParents,
  getCampusSubjects,
  updateCampusDefaults,
} = require('./controllers/campus.controller');

const {
  getEntitlement: getCampusEntitlement,
  updateEntitlement: updateCampusEntitlement,
} = require('./controllers/campus.entitlement.controller');

const { authenticate, authorize, optionalAuth } = require('../../shared/middleware/auth');
const { validateCampusUpdate } = require('./validations/campus-update.schema');
const { loginLimiter, strictLimiter, apiLimiter, showcaseLimiter } = require('../../shared/middleware/rate-limiter');
const { getPublicShowcase } = require('./controllers/campus.showcase.controller');
const { getCampusValueReport } = require('./controllers/campus.value.controller');


const router = express.Router();

// ========================================
// PUBLIC ROUTES (No Authentication)
// ========================================

/**
 * @route   POST /api/campus/login
 * @desc    Campus manager login
 * @access  Public
 */
router.post("/login", loginLimiter, loginCampus);

/**
 * @route   GET /api/campus/all
 * @desc    Get all campuses (with pagination)
 * @access  Public (PII-free projection) — authenticated ADMIN/DIRECTOR get the
 *          full record. optionalAuth lets the same endpoint serve both the
 *          public portal and the admin console without leaking manager
 *          contact details or commission config to anonymous callers.
 */
router.get("/all", apiLimiter, optionalAuth, getAllCampus);

/**
 * @route   GET /api/campus/showcase?locale=
 * @desc    Public institution showcase (home page): mode, sections, establishment
 *          text, active campuses with portal links, opted-in floored figures.
 *          Identical for every visitor of a locale — no identity is read, the
 *          response is HTTP-cacheable. Metered by its own limiter (see
 *          rate-limiter.js) instead of the general API budget.
 * @access  Public
 */
router.get("/showcase", showcaseLimiter, getPublicShowcase);

// ========================================
// PROTECTED ROUTES (Authentication Required)
// All routes below require authentication
// ========================================
router.use(authenticate);

// ========================================
// CAMPUS MANAGEMENT ROUTES
// ========================================

/**
 * @route   GET /api/campus/upload-signature
 * @desc    Return a signed Cloudinary upload params so the browser can upload
 *          the campus image directly to Cloudinary (no backend file transfer).
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/upload-signature",
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  getUploadSignature
);

/**
 * @route   POST /api/campus/create
 * @desc    Create a new campus (campus_image is a Cloudinary URL sent by the browser)
 * @access  ADMIN, DIRECTOR only
 */
router.post(
  "/create",
  strictLimiter,
  authorize(['ADMIN', 'DIRECTOR']),
  createCampus
);

/**
 * @route   GET /api/campus/:id
 * @desc    Get single campus details
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus only)
 */
router.get(
  "/:id", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  getOneCampus
);

/**
 * @route   PUT /api/campus/:id
 * @desc    Update campus identity, contact and portal presentation fields.
 *          The body is checked against a role-aware allowlist first: the offer,
 *          commission, admission and i18n defaults each have their own route.
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus; contact and location only)
 */
router.put(
  "/:id",
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  validateCampusUpdate,
  updateCampus
);

/**
 * @route   PATCH /api/campus/:id/defaults
 * @desc    Update campus i18n defaults (language, timezone, gradeFormat)
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus only)
 */
router.patch(
  '/:id/defaults',
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  updateCampusDefaults
);

/**
 * @route   GET /api/campus/:id/entitlement
 * @desc    Modules of the campus offer with their effective state — the
 *          manager's own pilot screen (CAMPUS_ENTITLEMENT_DESIGN.md §5).
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus only)
 */
router.get(
  '/:id/entitlement',
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  getCampusEntitlement
);

/**
 * @route   PATCH /api/campus/:id/entitlement
 * @desc    Usage layer: switch modules off or back on INSIDE the offer.
 *          Body { modules: [{ key, state, until?, reason }] }. Can only ever
 *          restrict — widening is refused (403), `plan` is refused (400).
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus only)
 */
router.patch(
  '/:id/entitlement',
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  updateCampusEntitlement
);

/**
 * @route   PATCH /api/campus/:id/password
 * @desc    Update campus password
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus only)
 */
router.patch(
  "/:id/password",
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  updateCampusPassword
);

/**
 * @route   DELETE /api/campus/:id
 * @desc    Archive/delete campus
 * @access  ADMIN, DIRECTOR only
 */
router.delete(
  "/:id",
  authorize(['ADMIN', 'DIRECTOR']),
  deleteCampus
);

router.patch(
  "/:id/restore",
  authorize(['ADMIN', 'DIRECTOR']),
  restoreCampus
);

// ========================================
// CAMPUS CONTEXT & RESOURCES ROUTES
// ========================================

/**
 * @route   GET /api/campus/:campusId/context
 * @desc    Get campus context with basic statistics
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/context", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusContext
);

/**
 * @route   GET /api/campus/:campusId/dashboard
 * @desc    Get campus dashboard statistics
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/dashboard", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusDashboardStats
);

/**
 * @route   GET /api/campus/:campusId/value
 * @desc    "Value delivered": records the platform produced for the campus over a
 *          rolling period (?period=30d|90d|365d), against the period before
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER (own campus)
 */
router.get(
  "/:campusId/value",
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  getCampusValueReport
);

// ========================================
// CAMPUS RESOURCES ROUTES
// ========================================

/**
 * @route   GET /api/campus/:campusId/students
 * @desc    Get all students in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/students", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusStudents
);

/**
 * @route   GET /api/campus/:campusId/teachers
 * @desc    Get all teachers in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/teachers", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusTeachers
);

/**
 * @route   GET /api/campus/:campusId/parents
 * @desc    Get all parents in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/parents", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusParents
);

/**
 * @route   GET /api/campus/:campusId/mentors
 * @desc    Get all mentors in a specific campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/mentors", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusMentors
);

/**
 * @route   GET /api/campus/:campusId/classes
 * @desc    Get all classes in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/classes", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusClasses
);

/**
 * @route   GET /api/campus/:campusId/subjects
 * @desc    Get all subjects in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/subjects", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  getCampusSubjects
);

/**
 * @route   GET /api/campus/:campusId/departments
 * @desc    Get all departments in specific campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
router.get(
  "/:campusId/departments",
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER', 'TEACHER']),
  getCampusDepartments
);

/**
 * @route   GET /api/campus/:campusId/students/stats
 * @desc    Get students statistics for all the campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 * @note    Administration should be able to see directly all important statistics
 */
router.get(
  "/:campusId/students/stats", 
  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']),
  getCampusStudentsStats
);

/**
 * @route   GET /api/campus/:id/staff
 * @desc    Get all staff in a campus
 * @access  ADMIN, DIRECTOR, CAMPUS_MANAGER
 */
/** router.get(
  *  "/:id/staff", 
  *  authorize(['ADMIN', 'DIRECTOR', 'CAMPUS_MANAGER']), 
  *  getCampusStaff
  *)
  */

module.exports = router;