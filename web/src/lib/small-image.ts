const SIZE = 128; // twice the largest size on screen, so it stays sharp

/**
 * Turns a picture from the user's computer into a small square, as text the API can save.
 * "crop" fills the square and cuts off the edges, for faces. "whole" keeps all of
 * the picture and leaves empty space, for logos.
 */
export async function toSmallImage(file: File, fit: 'crop' | 'whole'): Promise<string> {
  const address = URL.createObjectURL(file);
  try {
    const picture = new Image();
    picture.src = address;
    await picture.decode();

    const { naturalWidth: width, naturalHeight: height } = picture;
    const scale = fit === 'crop' ? SIZE / Math.min(width, height) : SIZE / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const pen = canvas.getContext('2d')!;
    pen.imageSmoothingQuality = 'high';
    // Centred: what does not fit is the same on both sides.
    pen.drawImage(
      picture,
      (SIZE - width * scale) / 2,
      (SIZE - height * scale) / 2,
      width * scale,
      height * scale,
    );
    // Browsers that cannot write WebP give a PNG instead, which the API also accepts.
    return canvas.toDataURL('image/webp', 0.85);
  } catch {
    throw new Error('This file could not be opened as a picture. Try a PNG or JPG.');
  } finally {
    URL.revokeObjectURL(address);
  }
}
