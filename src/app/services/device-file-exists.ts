export type DeviceFileExists = 'yes' | 'no' | 'unknown';

/**
 * Interpret a WLED /edit?func=exists&path=/file response.
 * New editor: missing file → 404; present file → 400 "Invalid function"
 * (exists is not a real func, so the handler never reads the file).
 * Anything else (old SPIFFSEditor HTML, PIN, network) is unknown.
 */
export function interpretExistsResponse(
  status: number,
  body: string | null | undefined
): DeviceFileExists {
  if (status === 404) {
    return 'no';
  }
  if (status === 400) {
    const text = typeof body === 'string' ? body : '';
    if (text.toLowerCase().includes('invalid function')) {
      return 'yes';
    }
  }
  return 'unknown';
}
