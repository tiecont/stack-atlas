export const errorsEn = {
  'errors.genericTitle': 'Something went wrong',
  'errors.genericDetail': 'The request could not be completed. Please try again.',
  'errors.networkOffline': 'Unable to reach the Stack Atlas API. Check your connection and retry.',
  'errors.unauthorizedTitle': 'Sign in required',
  'errors.unauthorizedDetail': 'Your session has expired or you need to sign in to continue.',
  'errors.forbiddenTitle': 'Access denied',
  'errors.forbiddenDetail': 'Your current account does not have permission for this action.',
  'errors.notFoundTitle': 'Resource not found',
  'errors.notFoundDetail': 'The requested item could not be found.',
  'errors.conflictTitle': 'Conflict detected',
  'errors.conflictDetail': 'This resource changed before your update was applied.',
  'errors.rateLimitedTitle': 'Too many requests',
  'errors.rateLimitedDetail': 'Please wait briefly before trying again.',
  'errors.tooManySubmissionsTitle': 'Too many submissions',
  'errors.paymentRequiredTitle': 'Compute credit limit reached',
  'errors.paymentRequiredDetail':
    'Your workspace has exhausted its current compute credits. Contact your organization admin.',
  'errors.accountLocked':
    'Account temporarily locked due to repeated failed sign-in attempts. Try again later.',
  'errors.invalidCredentials': 'The email or password is incorrect.',
  'errors.invalidMfaCode': 'Invalid credentials or TOTP verification code.',
  'errors.emailAlreadyExists': 'An account with this email already exists.',
  'errors.validationFailed': 'Check the highlighted fields and try again.',
  'errors.stdinTooLarge': 'Custom stdin input cannot exceed 16 KiB.',
  'errors.avatarHostBlocked':
    'Avatar URL must use HTTPS on avatars.githubusercontent.com or gravatar.com/avatar.',
  'errors.serviceUnavailableTitle': 'Service temporarily unavailable',
  'errors.serviceUnavailableDetail':
    'An upstream dependency is recovering. Please retry in a few moments.',
  'errors.retryAction': 'Try again',
  'errors.goHome': 'Back to Stack Atlas',
} as const;
