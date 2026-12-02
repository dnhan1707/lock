import { isApiError } from '@/api/client';

/**
 * Turn an API error into messages next to the right fields, plus one form-level message.
 * `fieldCodes` maps error codes to the field they belong to, for example { PHONE_TAKEN: 'phone' }.
 */
export function toFormErrors<F extends string>(
  error: unknown,
  fields: readonly F[],
  fieldCodes: Partial<Record<string, F>> = {},
): { fieldErrors: Partial<Record<F, string>>; formError: string | null } {
  if (!isApiError(error)) return { fieldErrors: {}, formError: 'Something went wrong. Please try again.' };

  const field = fieldCodes[error.code];
  if (field) return { fieldErrors: { [field]: error.message } as Partial<Record<F, string>>, formError: null };

  if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
    const fieldErrors: Partial<Record<F, string>> = {};
    for (const item of error.details as { loc?: unknown[]; msg?: string }[]) {
      const name = item.loc?.[1];
      if (typeof name === 'string' && (fields as readonly string[]).includes(name) && !fieldErrors[name as F]) {
        fieldErrors[name as F] = item.msg ?? 'Invalid value.';
      }
    }
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors, formError: null };
  }
  return { fieldErrors: {}, formError: error.message };
}
