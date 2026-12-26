type Description = {
  type: string;
  message: string;
  stack: string;
  code?: unknown;
  cause?: Description;
};

/**
 * Turns an error into something that is safe to write in a log.
 *
 * When a query fails, Drizzle puts the values of that query in the error: the code
 * of a login session, or the text of a comment. A log is read by more people than
 * the database is, so we keep the query and leave out its values.
 */
export function describeError(error: unknown): Description {
  if (!(error instanceof Error)) {
    return { type: typeof error, message: 'Not an error object', stack: '' };
  }
  // The stack starts with the whole message, so keep only what comes after it.
  const { stack = '' } = error;
  return {
    type: error.name,
    message: withoutValues(error.message),
    stack: stack.slice(stack.indexOf(error.message) + error.message.length),
    code: 'code' in error ? error.code : undefined,
    cause: error.cause ? describeError(error.cause) : undefined,
  };
}

export function withoutValues(message: string): string {
  return message.replace(/params: [\s\S]*/, 'params: (left out)');
}
