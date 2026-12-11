'use strict';

const UserLoginEvent = require('../models/UserLoginEvent');
const logger = require('../config/logger');

const recordLogin = async (userId, method, context = {}) => {
  try {
    await UserLoginEvent.create({ userId, method, ipAddress: context.ipAddress, userAgent: context.userAgent });
  } catch (error) {
    logger.warn(`[UserLoginEvent] Failed to record login: ${error.message}`);
  }
};

module.exports = { recordLogin };
