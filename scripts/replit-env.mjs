/* eslint-disable no-undef */
// Development only: do not change the managed database or hosted auth settings.
if (process.env.REPLIT_DEPLOYMENT === "1") {
  throw new Error("The Replit demo launcher is not a production entry point.");
}
if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be configured in Replit Secrets.");
}
Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://runner@127.0.0.1:55432/education_platform_dev",
  TEST_DATABASE_URL: "postgresql://runner@127.0.0.1:55432/education_grades_validation",
  DB_TEST_CONFIRMATION: "development",
  AUTH_MODE: "local",
  AUTH_LOCAL_JWT_SECRET: process.env.SESSION_SECRET,
  VITE_AUTH_MODE: "local",
  VITE_API_BASE_URL: "/api/v1",
  API_HOST: "127.0.0.1",
  API_PORT: "3001",
  API_CORS_ORIGIN: "http://127.0.0.1:5000",
  WEB_PORT: "5000",
  STORAGE_PROVIDER: "local",
});
// Never redirect tooling toward a different database through an inherited override.
delete process.env.DATABASE_MIGRATION_URL;
