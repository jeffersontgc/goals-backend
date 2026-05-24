// Raise throttler limit for e2e tests to avoid hitting the per-IP cap
// when many register/login calls happen back-to-back. Force override .env.
process.env.NODE_ENV = "test";
process.env.THROTTLE_LIMIT = "100000";
process.env.THROTTLE_TTL = "60";
// eslint-disable-next-line no-console
console.log(`[e2e-setup] NODE_ENV=${process.env.NODE_ENV} THROTTLE_LIMIT=${process.env.THROTTLE_LIMIT}`);
