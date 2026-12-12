/**
 * iPhone photos (HEIC) can't be read by the server's image library (its HEVC decoder isn't
 * shipped, for patent reasons), and most browsers can't show them either. So we turn them into
 * JPEGs right here before upload. The decoder (~1 MB gzipped) loads only when someone picks one.
 */
export function isHeicFile(f: File) {
  return /\.(heic|heif)$/i.test(f.name) || /^image\/hei[cf]/i.test(f.type);
}

export async function toJpeg(f: File): Promise<File> {
  const { heicTo } = await import('heic-to/next');
  const blob = await heicTo({ blob: f, type: 'image/jpeg', quality: 0.9 });
  return new File([blob], f.name.replace(/\.(heic|heif)$/i, '') + '.jpg', {
    type: 'image/jpeg',
    lastModified: f.lastModified,
  });
}
