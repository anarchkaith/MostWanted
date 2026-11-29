import { publicDataText } from '../../shared/publicDataText.js';

export async function readApiResponse(response, fallbackMessage) {
  const fallback = publicDataText(fallbackMessage);
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error(`${fallback} El servidor no devolvió JSON válido (HTTP ${response.status}).`);
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`${fallback} La respuesta del servidor tiene un formato inválido.`);
  }
  if (!response.ok || payload.ok === false) {
    const message = [payload.message, payload.error].find(value => typeof value === 'string' && value.trim());
    throw Object.assign(new Error(publicDataText(message || `${fallback} (HTTP ${response.status}).`)), {
      status: response.status,
      retryAfterSeconds: Number(payload.retryAfterSeconds) || 0,
    });
  }
  return payload;
}
