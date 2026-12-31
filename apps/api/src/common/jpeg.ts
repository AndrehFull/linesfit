/**
 * Lê as dimensões e remove metadados (EXIF com GPS, XMP, comentários) sem recomprimir. null = não é um JPEG íntegro.
 */
export function cleanJpeg(input: Buffer): { data: Buffer; width: number; height: number } | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const parts: Buffer[] = [input.subarray(0, 2)];
  let width = 0;
  let height = 0;
  let i = 2;
  while (i + 4 <= input.length) {
    if (input[i] !== 0xff) return null;
    const marker = input[i + 1]!;
    if (marker === 0xff) { i++; continue; }
    const size = input.readUInt16BE(i + 2);
    const end = i + 2 + size;
    if (size < 2 || end > input.length) return null;
    // SOF0–SOF15, menos DHT (C4), JPG (C8) e DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (size < 8) return null;
      height = input.readUInt16BE(i + 5);
      width = input.readUInt16BE(i + 7);
    }
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!metadata) parts.push(input.subarray(i, end));
    i = end;
    if (marker === 0xda) {
      // corta também o que vier depois do fim da imagem (prévia embutida, vídeo de "foto viva")
      const eoi = input.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (eoi < i || !width || !height) return null;
      parts.push(input.subarray(i, eoi + 2));
      return { data: Buffer.concat(parts), width, height };
    }
  }
  return null;
}
