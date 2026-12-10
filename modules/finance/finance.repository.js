'use strict';

/**
 * @file finance.repository.js — persistence layer of the finance domain.
 *
 * The ONLY file in the module allowed to touch the models (income / expense /
 * expense-category / studentFee / feePayment). The service calls this repository
 * (never the models).
 * Step 0 of the Postgres preparation — see POSTGRES_MIGRATION_ASSESSMENT.md §7.
 */

const { escapeRegex } = require('../../shared/utils/validation-helpers');
const { notDeletedFilter, softDeletePatch } = require('../../shared/utils/soft-delete');
// The past-due boundary comes from the rule that owns it — never restated here.
const { startOfUtcDay } = require('./fee-status');

const Income          = require('./models/income.model');
const Expense         = require('./models/expense.model');
const ExpenseCategory = require('./models/expense-category.model');
const StudentFee      = require('./models/studentFee.model');
const FeePayment      = require('./models/feePayment.model');
const { countInWindows } = require('../../shared/utils/value-window');

// Populated projections kept minimal: the list/detail views only need the
// student's display identity and the expense category name. Defined once so
// every read stays consistent (and cheap).
const STUDENT_FIELDS  = 'firstName lastName matricule';
const CATEGORY_FIELDS = 'name';

// Deletion fragments derived from each model rather than hard-coded (CLAUDE.md §5.1).
// These five collections carry money: inside an aggregation `$match`, a marker that does
// not exist on the schema raises nothing — it returns 0, and a total of 0 reads as a
// figure rather than as a broken query.
const INCOME_LIVE   = notDeletedFilter(Income);
const EXPENSE_LIVE  = notDeletedFilter(Expense);
const CATEGORY_LIVE = notDeletedFilter(ExpenseCategory);
const FEE_LIVE      = notDeletedFilter(StudentFee);

// ── Income ────────────────────────────────────────────────────────────────────

/**
 * Counts a campus's incomes in a given status.
 * @param {string|ObjectId} campusId
 * @param {string} status
 * @returns {Promise<number>}
 */
const countByCampusAndStatus = (campusId, status) =>
  Income.countDocuments({ schoolCampus: campusId, status, ...INCOME_LIVE });

/** Creates an income record. @returns {Promise<Object>} */
const createIncome = (doc) => Income.create(doc);

/** Income by id (not deleted), lean — student identity populated for the detail view. */
const findIncomeById = (id, extra = {}) =>
  Income.findOne({ _id: id, ...INCOME_LIVE, ...extra })
    .populate('student', STUDENT_FIELDS)
    .lean();

/** Paginated incomes by filter (already campus-scoped by the caller). */
const paginateIncomes = async ({ filter, skip, limit, sort = { incomeDate: -1 } }) => {
  const query = { ...INCOME_LIVE, ...filter };
  const [data, total] = await Promise.all([
    Income.find(query).populate('student', STUDENT_FIELDS).sort(sort).skip(skip).limit(limit).lean(),
    Income.countDocuments(query),
  ]);
  return { data, total };
};

/** Mongoose document of an income (for mutation via save()). */
const getIncomeDoc = (id, extra = {}) =>
  Income.findOne({ _id: id, ...INCOME_LIVE, ...extra });

/** Soft-delete of an income. @returns {Promise<Object|null>} */
const softDeleteIncome = (id, extra = {}) =>
  Income.findOneAndUpdate(
    { _id: id, ...INCOME_LIVE, ...extra },
    { $set: softDeletePatch(Income) },
    { returnDocument: 'after' },
  ).lean();

/** Sum of received incomes for a campus over an optional period. */
const sumIncomes = (match) =>
  Income.aggregate([
    { $match: { ...INCOME_LIVE, status: 'received', ...match } },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);

// ── Expense ─────────────────────────────────────────────────────────────────

/** Creates an expense record. @returns {Promise<Object>} */
const createExpense = (doc) => Expense.create(doc);

/** Expense by id (not deleted), lean — category name populated for display. */
const findExpenseById = (id, extra = {}) =>
  Expense.findOne({ _id: id, ...EXPENSE_LIVE, ...extra })
    .populate('expenseCategory', CATEGORY_FIELDS)
    .lean();

/** Mongoose document of an expense (for mutation via save()). */
const getExpenseDoc = (id, extra = {}) =>
  Expense.findOne({ _id: id, ...EXPENSE_LIVE, ...extra });

/** Paginated expenses by filter (already campus-scoped by the caller). */
const paginateExpenses = async ({ filter, skip, limit, sort = { expenseDate: -1 } }) => {
  const query = { ...EXPENSE_LIVE, ...filter };
  const [data, total] = await Promise.all([
    Expense.find(query).populate('expenseCategory', CATEGORY_FIELDS).sort(sort).skip(skip).limit(limit).lean(),
    Expense.countDocuments(query),
  ]);
  return { data, total };
};

/** Soft-delete of an expense. @returns {Promise<Object|null>} */
const softDeleteExpense = (id, extra = {}) =>
  Expense.findOneAndUpdate(
    { _id: id, ...EXPENSE_LIVE, ...extra },
    { $set: softDeletePatch(Expense) },
    { returnDocument: 'after' },
  ).lean();

/** Sum of paid expenses for a campus over an optional period. */
const sumExpenses = (match) =>
  Expense.aggregate([
    { $match: { ...EXPENSE_LIVE, status: 'paid', ...match } },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);

// ── ExpenseCategory ───────────────────────────────────────────────────────────

/** Creates a category. @returns {Promise<Object>} */
const createCategory = (doc) => ExpenseCategory.create(doc);

/** All non-deleted categories, sorted by name. */
const listCategories = () =>
  ExpenseCategory.find({ ...CATEGORY_LIVE }).sort({ name: 1 }).lean();

/** Category by id (not deleted), lean. */
const findCategoryById = (id) =>
  ExpenseCategory.findOne({ _id: id, ...CATEGORY_LIVE }).lean();

/** Case-insensitive lookup of a category by exact name (duplicate guard). */
const findCategoryByName = (name) =>
  ExpenseCategory.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i'), ...CATEGORY_LIVE }).lean();

/** Soft-delete of a category. @returns {Promise<Object|null>} */
const softDeleteCategory = (id) =>
  ExpenseCategory.findOneAndUpdate(
    { _id: id, ...CATEGORY_LIVE },
    { $set: softDeletePatch(ExpenseCategory) },
    { returnDocument: 'after' },
  ).lean();

/** Count of non-deleted expenses referencing a category (deletion guard). */
const countExpensesByCategory = (categoryId) =>
  Expense.countDocuments({ expenseCategory: categoryId, ...EXPENSE_LIVE });

// ── StudentFee (debts) ────────────────────────────────────────────────────────

/** Creates a debt. @returns {Promise<Object>} document (non-lean, for reuse). */
const createFee = (doc) => StudentFee.create(doc);

/**
 * Counts a campus's debts still owing (not fully paid, not cancelled).
 * Powers the dashboard "payment alerts" KPI.
 * @param {string|ObjectId} campusId
 * @returns {Promise<number>}
 */
const countOutstandingFeesByCampus = (campusId) =>
  StudentFee.countDocuments({
    schoolCampus: campusId,
    ...FEE_LIVE,
    status: { $in: ['pending', 'partial', 'overdue'] },
  });

/** Debt by id (filtered not-deleted), lean enriched with the `balance` virtual. */
const findFeeById = (id, extra = {}) =>
  StudentFee.findOne({ _id: id, ...FEE_LIVE, ...extra })
    .populate('student', STUDENT_FIELDS)
    .lean({ virtuals: true });

/** Mongoose document of a debt (for mutation via save()). */
const getFeeDoc = (id, extra = {}) =>
  StudentFee.findOne({ _id: id, ...FEE_LIVE, ...extra });

/**
 * Paginated list of debts by a filter (already campus-scoped by the caller).
 * @returns {Promise<{ data: Object[], total: number }>}
 */
const paginateFees = async ({ filter, skip, limit, sort = { createdAt: -1 } }) => {
  const query = { ...FEE_LIVE, ...filter };
  const [data, total] = await Promise.all([
    StudentFee.find(query).populate('student', STUDENT_FIELDS).sort(sort).skip(skip).limit(limit).lean({ virtuals: true }),
    StudentFee.countDocuments(query),
  ]);
  return { data, total };
};

/** All of a student's debts (ledger), sorted by creation. */
const findFeesByStudent = (studentId, extra = {}) =>
  StudentFee.find({ student: studentId, ...FEE_LIVE, ...extra })
    .sort({ createdAt: -1 })
    .lean({ virtuals: true });

/**
 * Atomically applies a delta to `amountPaid`, guarded against overpayment and
 * cancelled debts. Single document update → safe under concurrent payments
 * (no lost-update / overpay race that a read-modify-write `save()` would allow).
 *
 * The guard `amountDue >= amountPaid + delta` rejects an overpay; for a negative
 * delta (rollback) it always holds. Returns the post-update lean doc, or null
 * when the guard fails (not found / cancelled / would overpay).
 *
 * @param {string|ObjectId} id
 * @param {number} delta  amount to add (negative to roll back)
 * @param {Object} [extra] additional scope filter (e.g. { schoolCampus })
 * @returns {Promise<Object|null>}
 */
const incrementAmountPaidGuarded = (id, delta, extra = {}) =>
  StudentFee.findOneAndUpdate(
    {
      _id: id,
      ...FEE_LIVE,
      status: { $ne: 'cancelled' },
      ...extra,
      $expr: { $gte: ['$amountDue', { $add: ['$amountPaid', delta] }] },
    },
    { $inc: { amountPaid: delta } },
    { returnDocument: 'after' },
  ).lean({ virtuals: true });

/** Persists a derived status (used after an atomic amountPaid update bypasses pre-save). */
const setFeeStatus = (id, status) =>
  StudentFee.findByIdAndUpdate(id, { $set: { status } }, { returnDocument: 'after' }).lean({ virtuals: true });

/** Soft-delete of a debt. @returns {Promise<Object|null>} */
const softDeleteFee = (id, extra = {}) =>
  StudentFee.findOneAndUpdate(
    { _id: id, ...FEE_LIVE, ...extra },
    { $set: softDeletePatch(StudentFee) },
    { returnDocument: 'after' },
  ).lean({ virtuals: true });

/**
 * Bulk-transitions every past-due unpaid debt (`pending`/`partial`) to `overdue`
 * in a single atomic write — no per-document save, no arbitrary cap, so a spike of
 * newly-overdue debts is never silently dropped. Mirrors `computeStatus` (a debt
 * with a remaining balance is `overdue` once its due DAY is over), and mirrors it
 * through `startOfUtcDay` rather than by restating the boundary: the two ran on
 * different definitions once, and the cost was a third of the pre-due cadence
 * (design note §9⑰).
 *
 * The bound is midnight of the run's own day, so a debt due today survives this
 * sweep and is still `pending` when the 07:00 pre-due sweep looks for it.
 * @param {Date} now
 * @returns {Promise<{ modifiedCount: number }>}
 */
const markPastDueOverdue = (now) =>
  StudentFee.updateMany(
    {
      ...FEE_LIVE,
      dueDate: { $ne: null, $lt: new Date(startOfUtcDay(now)) },
      status: { $in: ['pending', 'partial'] },
      $expr: { $lt: ['$amountPaid', '$amountDue'] }, // remaining balance > 0
    },
    { $set: { status: 'overdue' } }
  );

/**
 * Overdue debts due for a (re)reminder: never reminded, or last reminded before
 * `cutoff` (the dunning cadence window). Oldest due date first for fairness and
 * deterministic ordering across batches.
 * @param {Date} cutoff
 * @param {number} limit
 * @param {Object} [options]
 * @param {Array}  [options.excludeCampusIds] campuses that must not be reminded.
 * @returns {Promise<Object[]>}
 */
const findRemindableOverdueFees = (cutoff, limit = 200, { excludeCampusIds = [] } = {}) =>
  StudentFee.find({
    ...FEE_LIVE,
    status: 'overdue',
    $or: [{ lastRemindedAt: null }, { lastRemindedAt: { $lt: cutoff } }],
    // Campuses whose Finance module is not active (design doc §9.1). Excluded
    // in the QUERY rather than after the claim: `claimFeeForReminder` stamps
    // `lastRemindedAt` and bumps `reminderCount` on pickup, so a debt dropped
    // afterwards would still burn its dunning slot and stay un-remindable for a
    // whole cadence window once the module came back.
    ...(excludeCampusIds.length ? { schoolCampus: { $nin: excludeCampusIds } } : {}),
  })
    .sort({ dueDate: 1 })
    .limit(limit)
    .select('_id')
    .lean();

/**
 * Atomically claims an overdue debt for a reminder (stamps `lastRemindedAt`,
 * bumps `reminderCount`) only if it is still due for one. Returns the claimed fee
 * (lean, with virtual `balance`) or null if another instance already reminded it —
 * makes the nightly sweep multi-instance safe (no duplicate reminder).
 * @param {string|ObjectId} feeId
 * @param {Date} cutoff
 * @param {Date} now
 * @returns {Promise<Object|null>}
 */
const claimFeeForReminder = (feeId, cutoff, now) =>
  StudentFee.findOneAndUpdate(
    {
      _id: feeId,
      status: 'overdue',
      $or: [{ lastRemindedAt: null }, { lastRemindedAt: { $lt: cutoff } }],
    },
    { $set: { lastRemindedAt: now }, $inc: { reminderCount: 1 } },
    { returnDocument: 'after' }
  ).lean({ virtuals: true });

/**
 * Debts whose due date falls inside the pre-due window, page by page.
 *
 * Paged on `_id` rather than on `skip`, and for a reason specific to this sweep:
 * unlike the overdue cadence, claiming a debt here does NOT remove it from the
 * candidate set — a debt reminded at J-7 stays in the window until it falls due.
 * A `skip`-based loop would therefore never terminate on its own, and a
 * shrinking-set assumption (the one `findRemindableOverdueFees` may safely make)
 * would be wrong here.
 *
 * @param {Object} params
 * @param {Date}   params.from  start of the window (inclusive) — midnight UTC today
 * @param {Date}   params.to    end of the window (exclusive)   — midnight UTC in 8 days
 * @param {ObjectId|string|null} [params.afterId] last id of the previous page
 * @param {number} [params.limit]
 * @param {Array}  [params.excludeCampusIds] campuses whose Finance module is not active
 * @returns {Promise<Array<{_id: ObjectId, dueDate: Date}>>}
 */
const findFeesDueSoon = ({ from, to, afterId = null, limit = 200, excludeCampusIds = [] }) =>
  StudentFee.find({
    ...FEE_LIVE,
    status: { $in: ['pending', 'partial'] },
    dueDate: { $gte: from, $lt: to },
    $expr: { $lt: ['$amountPaid', '$amountDue'] }, // remaining balance > 0
    // Same rule, and the same reason, as the overdue sweep: excluded in the
    // QUERY, because the claim stamps the marker on pickup and a debt dropped
    // after the claim would burn its one notice of that kind for good.
    ...(excludeCampusIds.length ? { schoolCampus: { $nin: excludeCampusIds } } : {}),
    ...(afterId ? { _id: { $gt: afterId } } : {}),
  })
    .sort({ _id: 1 })
    .limit(limit)
    .select('_id dueDate')
    .lean();

/**
 * Atomically claims ONE pre-due notice of a given kind for a debt: pushes
 * `{ kind, sentAt }` only if that kind is not already recorded. Returns the
 * claimed debt (lean, with virtual `balance`) or null when another instance —
 * or an earlier run — already sent that notice.
 *
 * The guard is `remindersSent.kind $ne kind`, which also matches a document
 * written before the field existed (an absent path is `$ne` anything), so no
 * migration was needed to bring legacy debts into the cadence.
 *
 * `lastRemindedAt` / `reminderCount` are deliberately NOT touched: they belong to
 * the overdue cadence, and stamping them here would drop the debt out of
 * `claimFeeForReminder`'s window on the very day it falls past due
 * (`fee-reminder-kind.js`).
 *
 * @param {string|ObjectId} feeId
 * @param {string} kind  one of REMINDER_KINDS
 * @param {Date} now
 * @returns {Promise<Object|null>}
 */
const claimFeeForPreDueReminder = (feeId, kind, now) =>
  StudentFee.findOneAndUpdate(
    {
      _id: feeId,
      status: { $in: ['pending', 'partial'] },
      'remindersSent.kind': { $ne: kind },
    },
    { $push: { remindersSent: { kind, sentAt: now } } },
    { returnDocument: 'after' }
  ).lean({ virtuals: true });

/** Stamps a manual reminder (admin endpoint) — unconditional, bumps the counter. */
const touchReminded = (feeId, now) =>
  StudentFee.updateOne(
    { _id: feeId },
    { $set: { lastRemindedAt: now }, $inc: { reminderCount: 1 } }
  );

/**
 * Aging distribution of a campus's overdue debts (AI advisor aggregate, M5b).
 * PII-free by construction: bucket counters, outstanding totals and average
 * reminder counts only — never a student id. Buckets are keyed by the lower
 * bound in days overdue (0 / 31 / 61) plus the $bucket default 'over90'.
 *
 * NOTE: aggregation pipelines do NOT auto-cast — the caller passes an ObjectId.
 * @param {ObjectId} campusOid
 * @param {Date} now
 * @returns {Promise<Array<{ _id: number|string, count: number, outstanding: number, avgReminderCount: number }>>}
 */
const aggregateOverdueAging = (campusOid, now) =>
  StudentFee.aggregate([
    {
      $match: {
        schoolCampus: campusOid,
        status: 'overdue',
        ...FEE_LIVE,
        dueDate: { $ne: null },
      },
    },
    {
      $project: {
        daysOverdue: {
          $floor: { $divide: [{ $subtract: [now, '$dueDate'] }, 86400000] },
        },
        outstanding: { $subtract: ['$amountDue', '$amountPaid'] },
        reminderCount: 1,
      },
    },
    {
      $bucket: {
        groupBy: '$daysOverdue',
        boundaries: [0, 31, 61, 91],
        default: 'over90',
        output: {
          count: { $sum: 1 },
          outstanding: { $sum: '$outstanding' },
          avgReminderCount: { $avg: '$reminderCount' },
        },
      },
    },
  ]);

/**
 * Monthly received-income totals grouped on the denormalized (year, month)
 * pair (AI advisor aggregate, M5b). `match` is already campus-scoped and
 * date-bounded by the caller (ObjectId cast included — pipelines do not cast).
 * @returns {Promise<Array<{ _id: { year: number, month: number }, total: number }>>}
 */
const monthlyIncomeTotals = (match) =>
  Income.aggregate([
    { $match: { ...INCOME_LIVE, status: 'received', ...match } },
    { $group: { _id: { year: '$year', month: '$month' }, total: { $sum: '$amount' } } },
  ]);

/** Monthly paid-expense totals — same contract as monthlyIncomeTotals. */
const monthlyExpenseTotals = (match) =>
  Expense.aggregate([
    { $match: { ...EXPENSE_LIVE, status: 'paid', ...match } },
    { $group: { _id: { year: '$year', month: '$month' }, total: { $sum: '$amount' } } },
  ]);

// ── FeePayment (payments) ─────────────────────────────────────────────────────

/** Creates a payment line. @returns {Promise<Object>} */
const createPayment = (doc) => FeePayment.create(doc);

/** Payments attached to a debt, sorted by date. */
const findPaymentsByFee = (feeId) =>
  FeePayment.find({ fee: feeId }).sort({ paidAt: -1 }).lean();

/**
 * One payment line with everything its receipt prints: the debt it settles and
 * the student's display identity. Campus scoping is the caller's `extra` — the
 * receipt route passes both the campus AND, for a student, their own id.
 * @param {string|ObjectId} id
 * @param {Object} [extra] additional scope filter
 * @returns {Promise<Object|null>}
 */
const findPaymentById = (id, extra = {}) =>
  FeePayment.findOne({ _id: id, ...extra })
    .populate('student', STUDENT_FIELDS)
    .populate('fee', 'label academicYear amountDue amountPaid currency schoolCampus')
    .lean();

/** A student's payments (ledger), optionally campus-scoped. */
const findPaymentsByStudent = (studentId, extra = {}) =>
  FeePayment.find({ student: studentId, ...extra }).sort({ paidAt: -1 }).lean();

/**
 * Payments recorded on a campus in each report window (`paidAt`). FeePayment
 * carries no deletion marker (CLAUDE.md §5.1): a recorded payment is a record.
 */
const countPaymentsInWindows = (campusId, windows) =>
  countInWindows(FeePayment, { schoolCampus: campusId }, 'paidAt', windows);

module.exports = {
  countPaymentsInWindows,
  // income
  countByCampusAndStatus,
  createIncome,
  findIncomeById,
  getIncomeDoc,
  paginateIncomes,
  softDeleteIncome,
  sumIncomes,
  // expense
  createExpense,
  findExpenseById,
  getExpenseDoc,
  paginateExpenses,
  softDeleteExpense,
  sumExpenses,
  // expense category
  createCategory,
  listCategories,
  findCategoryById,
  findCategoryByName,
  softDeleteCategory,
  countExpensesByCategory,
  // fees
  createFee,
  countOutstandingFeesByCampus,
  findFeeById,
  getFeeDoc,
  paginateFees,
  findFeesByStudent,
  incrementAmountPaidGuarded,
  setFeeStatus,
  softDeleteFee,
  markPastDueOverdue,
  findRemindableOverdueFees,
  claimFeeForReminder,
  findFeesDueSoon,
  claimFeeForPreDueReminder,
  touchReminded,
  // AI advisor aggregates (M5b)
  aggregateOverdueAging,
  monthlyIncomeTotals,
  monthlyExpenseTotals,
  // payments
  createPayment,
  findPaymentById,
  findPaymentsByFee,
  findPaymentsByStudent,
};
