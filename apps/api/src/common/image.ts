/**
 * Validação barata da imagem enviada em base64 (doc 06: allowlist de formatos efetivamente decodificados).
 * Confere alfabeto base64 e assinatura (magic bytes) compatível com o mimeType declarado,
 * para não repassar conteúdo arbitrário ao provedor de visão (custo/abuso).
 */
export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function sniff(bytes: Buffer): ImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** null se ok; senão a mensagem de erro (pt-BR) para 400. */
export function validateImageBase64(imageBase64: string, mimeType: ImageMime): string | null {
  const data = imageBase64.replace(/^data:[^,]*,/, '');
  if (data.length % 4 !== 0 || !BASE64_RE.test(data)) return 'Imagem inválida: envie o arquivo em base64.';
  const detected = sniff(Buffer.from(data.slice(0, 24), 'base64'));
  if (!detected) return 'Formato de imagem não suportado (use JPEG, PNG ou WebP).';
  if (detected !== mimeType) return `O conteúdo é ${detected}, mas foi declarado ${mimeType}.`;
  return null;
}
