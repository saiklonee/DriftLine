import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { InvalidInviteError, NotAMemberError } from './db/withWorkspace.js';

/** Throw this to answer with a status and a message the user may read. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

/** Every error in every route ends up here and becomes `{ message }`. */
export function handleError(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { statusCode, message } = readableError(error, request.log);
  return reply.status(statusCode).send({ message });
}

type Log = { warn: (error: unknown) => void; error: (error: unknown) => void };

/** What a person may read about an error. The details of an unexpected one stay in our log. */
export function readableError(error: unknown, log: Log): { statusCode: number; message: string } {
  if (error instanceof NotAMemberError) {
    return { statusCode: 404, message: 'Workspace not found.' };
  }
  if (error instanceof InvalidInviteError) {
    return {
      statusCode: 404,
      message: 'This invite link does not work any more. Ask for a new one.',
    };
  }
  if (error instanceof ZodError) {
    return { statusCode: 400, message: error.issues[0]?.message ?? 'Invalid request.' };
  }
  if (error instanceof HttpError) {
    // 500 and above is a problem on our side, such as an AI that does not answer.
    if (error.statusCode >= 500) log.warn(error);
    return { statusCode: error.statusCode, message: error.message };
  }
  // Fastify's own complaints, for example about text that is not JSON.
  const { statusCode } = error as FastifyError;
  if (error instanceof Error && statusCode && statusCode < 500) {
    return { statusCode, message: error.message };
  }
  log.error(error);
  return { statusCode: 500, message: 'Something went wrong. Try again.' };
}
