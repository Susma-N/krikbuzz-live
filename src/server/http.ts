import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AppError } from './db/repository.js';

export function handleApiError(err: unknown, context = 'API'): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.statusCode }
    );
  }
  if (err instanceof ZodError) {
    const first = err.errors[0];
    return NextResponse.json(
      {
        error: first?.message || 'Invalid request payload',
        code: 'VALIDATION_ERROR',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      },
      { status: 400 }
    );
  }
  if (err instanceof SyntaxError) {
    return NextResponse.json(
      { error: 'Invalid JSON request body', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }
  console.error(`[${context}] Unexpected error:`, err);
  return NextResponse.json(
    { error: 'Internal server error', code: 'INTERNAL_ERROR' },
    { status: 500 }
  );
}
