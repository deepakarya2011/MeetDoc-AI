import { ApiError } from '../utils/errors.js';

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join('.'),
        message: i.message,
      }));
      return next(new ApiError(400, details[0]?.message || 'Validation failed', details));
    }
    req.validatedBody = result.data;
    next();
  };
}
