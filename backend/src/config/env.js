const path = require('path');
const dotenv = require('dotenv');

const isVercelDeployment = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_URL ||
    process.env.VERCEL_ENV ||
    process.env.FRONTEND_URL?.includes('.vercel.app'),
);
const envFile = path.resolve(__dirname, '../../.env');
if (process.env.NODE_ENV !== 'production' && !isVercelDeployment) {
  dotenv.config({ path: envFile });
}

const required = (name, fallback) => {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

const PORT = Number(process.env.PORT || 5001);
const NODE_ENV = process.env.NODE_ENV || 'development';
const isProductionDeployment = NODE_ENV === 'production' || isVercelDeployment;
const configuredBackendUrl = process.env.BACKEND_URL || process.env.BASE_URL;
const vercelProductionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const deployedBackendUrl = vercelProductionHost
  ? /^https?:\/\//i.test(vercelProductionHost)
    ? vercelProductionHost
    : `https://${vercelProductionHost}`
  : 'https://codesense-ai-5prf.vercel.app';
const isLocalUrl = (value) =>
  value.split(',').some((url) => /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url.trim()));
const BACKEND_URL =
  isProductionDeployment && configuredBackendUrl && isLocalUrl(configuredBackendUrl)
    ? deployedBackendUrl
    : configuredBackendUrl || (isProductionDeployment ? deployedBackendUrl : `http://localhost:${PORT}`);
const configuredFrontendUrl = process.env.FRONTEND_URL;
const FRONTEND_URL =
  isProductionDeployment && configuredFrontendUrl && isLocalUrl(configuredFrontendUrl)
    ? 'https://codesense-ai-4jnb.vercel.app'
    : configuredFrontendUrl || (isProductionDeployment ? 'https://codesense-ai-4jnb.vercel.app' : BACKEND_URL);
const callbackUrl = (configuredUrl, provider) =>
  isProductionDeployment && configuredUrl && isLocalUrl(configuredUrl)
    ? `${BACKEND_URL}/api/auth/${provider}/callback`
    : configuredUrl || `${BACKEND_URL}/api/auth/${provider}/callback`;

module.exports = {
  PORT,
  BACKEND_URL,
  NODE_ENV,
  MONGODB_URI: required('MONGODB_URI'),
  JWT_ACCESS_SECRET: required('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: required('JWT_REFRESH_SECRET'),
  JWT_ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || '15m',
  JWT_REFRESH_EXPIRES: process.env.JWT_REFRESH_EXPIRES || '7d',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'models/gemini-2.5-flash-lite',
  FRONTEND_URL,
  GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID || '',
  GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET || '',
  OAUTH_CALLBACK_URL: process.env.OAUTH_CALLBACK_URL || '',
  GITHUB_CALLBACK_URL: callbackUrl(process.env.GITHUB_CALLBACK_URL || process.env.OAUTH_CALLBACK_URL, 'github'),
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  GOOGLE_CALLBACK_URL: callbackUrl(process.env.GOOGLE_CALLBACK_URL || process.env.OAUTH_CALLBACK_URL, 'google'),
};
