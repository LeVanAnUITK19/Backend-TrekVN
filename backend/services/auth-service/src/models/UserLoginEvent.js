'use strict';

const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: ['PASSWORD', 'GOOGLE'], required: true },
  ipAddress: { type: String, maxlength: 100, default: null, set: (value) => value?.slice(0, 100) },
  userAgent: { type: String, maxlength: 512, default: null, set: (value) => value?.slice(0, 512) },
  loggedAt: { type: Date, default: Date.now, immutable: true },
}, { collection: 'user_login_events', versionKey: false });

schema.index({ userId: 1, loggedAt: -1 });

module.exports = mongoose.model('UserLoginEvent', schema);
