import AppError from '../utils/AppError.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const payload = {
      status: 'error',
      message: err.message,
    };
    if (err.errors !== undefined) {
      payload.errors = err.errors;
    }
    return res.status(err.statusCode).json(payload);
  }

  // Handle malformed JSON request bodies from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid JSON payload',
    });
  }

  console.error('Unhandled server error:', err.message);
  return res.status(500).json({
    status: 'error',
    message: 'Internal server error',
  });
}

export default errorHandler;
