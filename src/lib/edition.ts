/**
 * Two builds from one codebase:
 * - "admin": DAIMONION's own app. Always disguised as COHA Workflow; codewords open chat and Office Point.
 * - "user": the friends' app (and the web app). Plain Marconi; new accounts wait for the admin's approval.
 */
export const EDITION: 'admin' | 'user' = import.meta.env.VITE_EDITION === 'admin' ? 'admin' : 'user'
export const IS_ADMIN_APP = EDITION === 'admin'
