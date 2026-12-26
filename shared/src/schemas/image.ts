import { z } from 'zod';

// Profile photos and logos. The browser shrinks a picture to 128 x 128 before it
// sends it, so it is only a few KB and can be saved as text next to the name.
// Links are refused: a link could make every teammate's browser call a stranger's
// server.
export const imageSchema = z
  .string()
  .max(100_000, 'This picture is too large.')
  .regex(/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/, 'This is not a picture.');
