/**
 * Validates req.params, req.query, and req.body with Zod safeParse.
 * Stores parsed results on req.validated without mutating req.query or req.params.
 */
export function validate(schemas = {}) {
  return (req, res, next) => {
    const validated = {
      params: req.validated?.params,
      query: req.validated?.query,
      body: req.validated?.body,
    };

    const issues = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        validated[part] = result.data;
      }
    }

    if (issues.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: issues[0].message || 'Validation failed',
        errors: issues,
      });
    }

    req.validated = validated;
    return next();
  };
}

export default validate;
