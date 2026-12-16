/**
 * Typed application errors → the stable error envelope (blueprint 6.1):
 * { error: { code, message_en, message_bn, details, request_id } }
 */
export class AppError extends Error {
  constructor(code, status, messageEn, messageBn, details) {
    super(messageEn);
    this.code = code;
    this.status = status;
    this.messageEn = messageEn;
    this.messageBn = messageBn ?? messageEn;
    this.details = details;
  }
}

export const errors = {
  validation: (details, en = 'The request is not valid.', bn = 'অনুরোধটি সঠিক নয়।') => new AppError('VALIDATION_FAILED', 400, en, bn, details),
  unauthorized: (en = 'Please log in.', bn = 'অনুগ্রহ করে লগইন করুন।') => new AppError('UNAUTHORIZED', 401, en, bn),
  forbidden: (en = 'You are not allowed to do this.', bn = 'আপনার এই কাজের অনুমতি নেই।') => new AppError('FORBIDDEN', 403, en, bn),
  notFound: (what = 'Resource', bn = 'খুঁজে পাওয়া যায়নি।') => new AppError('NOT_FOUND', 404, `${what} not found.`, bn),
  conflict: (code, en, bn, details) => new AppError(code, 409, en, bn, details),
  unprocessable: (code, en, bn, details) => new AppError(code, 422, en, bn, details),
  rateLimited: () => new AppError('RATE_LIMITED', 429, 'Too many attempts. Please wait and try again.', 'অনেকবার চেষ্টা হয়েছে। একটু পরে আবার চেষ্টা করুন।'),
  aiUnavailable: (en = 'The AI service is not available right now.') =>
    new AppError('UPSTREAM_AI_UNAVAILABLE', 503, en, 'AI সেবা এখন পাওয়া যাচ্ছে না।'),
  internal: () => new AppError('INTERNAL_ERROR', 500, 'Something went wrong.', 'কিছু একটা সমস্যা হয়েছে।'),
};

/** Map database errors to friendly codes (blueprint 6.4 step 5). */
export function fromDbError(err) {
  const msg = String(err?.message || '');
  if (msg.includes('append-only')) {
    return new AppError('LEDGER_IMMUTABLE', 409, 'The ledger is append-only; add a correction instead.', 'লেজার পরিবর্তন করা যায় না; সংশোধনী এন্ট্রি যোগ করুন।');
  }
  if (err?.code === '23505') return new AppError('DUPLICATE', 409, 'This record already exists.', 'এটি আগেই আছে।', { constraint: err.constraint });
  if (err?.code === '23514' || err?.code === '23502') return new AppError('VALIDATION_FAILED', 400, 'The data broke a database rule.', 'তথ্য নিয়ম মানেনি।', { constraint: err.constraint });
  if (err?.code === '23503') return new AppError('VALIDATION_FAILED', 400, 'A referenced record does not exist.', 'সম্পর্কিত তথ্য পাওয়া যায়নি।');
  return null;
}
