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
  if (error instanceof NotAMemberError) {
    return reply.status(404).send({ message: 'Workspace not found.' });
  }
  if (error instanceof InvalidInviteError) {
    return reply.status(404).send({
      message: 'This invite link does not work any more. Ask for a new one.',
    });
  }
  if (error instanceof ZodError) {
    return reply.status(400).send({ message: error.issues[0]?.message ?? 'Invalid request.' });
  }
  if (error instanceof HttpError) {
    // 500 and above is a problem on our side, such as an AI that does not answer.
    if (error.statusCode >= 500) request.log.warn(error);
    return reply.status(error.statusCode).send({ message: error.message });
  }
  // Fastify's own complaints, for example about text that is not JSON.
  if ('statusCode' in error && error.statusCode && error.statusCode < 500) {
    return reply.status(error.statusCode).send({ message: error.message });
  }
  // Unexpected: keep the details in our log and out of the answer.
  request.log.error(error);
  return reply.status(500).send({ message: 'Something went wrong. Try again.' });
}
