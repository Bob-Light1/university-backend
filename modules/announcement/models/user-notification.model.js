'use strict';

const mongoose = require('mongoose');

// Stores per-user read receipts for announcements.
// Created when a user marks an announcement as read (lazy — no fan-out on publish).
const userNotificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    announcement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Announcement',
      required: true,
    },
    schoolCampus: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campus',
      required: true,
    },
    readAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

// One read-receipt per user per announcement
userNotificationSchema.index({ userId: 1, announcement: 1 }, { unique: true });
// For "mark all as read" and unread-count queries
userNotificationSchema.index({ userId: 1, schoolCampus: 1 });
// "Value delivered" report. Named: owned and created by scripts/prepare-institution-showcase.js.
userNotificationSchema.index({ schoolCampus: 1, readAt: 1 }, { name: 'user_notification_campus_read' });

module.exports = mongoose.model('UserNotification', userNotificationSchema);
