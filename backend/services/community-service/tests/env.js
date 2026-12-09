process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'community-test-secret-only';
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';

// MongoDB driver 7 requires an explicit OS adapter under Jest (NODE-7832).
const mongoose = require('mongoose');
const os = require('node:os');
const connect = mongoose.connect.bind(mongoose);
mongoose.connect = (uri, options = {}) => connect(uri, { ...options, runtimeAdapters: { os } });
