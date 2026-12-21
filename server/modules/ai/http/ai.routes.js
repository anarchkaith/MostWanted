import { executeChatUseCase } from '../../../ai/usecases/chat.js';
import { executeIntentUseCase } from '../../../ai/usecases/intent.js';
import { executeReportCorrelationUseCase } from '../../../ai/usecases/reportCorrelation.js';
import { executeReportAssistUseCase } from '../../../ai/usecases/reportAssist.js';
import { hasAiProvider } from '../../../ai/client.js';
import { AI_DAILY_QUOTA_PER_USER, consumeAiDailyQuota } from '../../../ai/dailyQuota.js';

/**
 * La cuota anónima se comparte entre visitantes de una misma dirección de red.
 */
function enforceAiDailyQuota(req, res, next, prefix = '') {
  const identity = req.session?.authUser?.id
    ? `user:${req.session.authUser.id}`
    : `network:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  const quota = consumeAiDailyQuota(`${prefix}${identity}`);
  res.set('X-AI-Quota-Limit', String(quota.limit));
  res.set('X-AI-Quota-Remaining', String(quota.remaining));
  if (!quota.allowed) {
    return res.status(429).json({
      error: `Alcanzaste el límite de ${AI_DAILY_QUOTA_PER_USER} consultas HEX por día. Se reinicia a medianoche (hora de Buenos Aires).`,
      quota: { limit: quota.limit, used: quota.used, remaining: 0 },
    });
  }
  return next();
}

function enforceAnonymousIntentQuota(req, res, next) {
  if (req.session?.authUser?.id) return next();
  return enforceAiDailyQuota(req, res, next, 'intent:');
}

/**
 * Crea middleware que valida que exista al menos un proveedor IA disponible.
 */
function ensureAiProvider(config) {
  return function ensureAiProviderMiddleware(req, res, next) {
    if (!hasAiProvider(config)) {
      return res.status(500).json({
        error: 'No hay proveedores HEX configurados. Activa Ollama local o credenciales de produccion.',
      });
    }
    return next();
  };
}

/**
 * Envuelve handlers de IA para mapear errores de upstream en respuestas uniformes.
 */
function withAiErrorHandler(handler, timeoutMsg, fallbackMsg, mapUpstreamError) {
  return async function aiRouteHandler(req, res) {
    try {
      return await handler(req, res);
    } catch (error) {
      const mapped = mapUpstreamError(error, timeoutMsg, fallbackMsg);
      return res.status(mapped.status).json(mapped.payload);
    }
  };
}

/**
 * Registra endpoints de chat, intencion y correlacion IA.
 */
export function registerAiRoutes(app, deps) {
  const {
    aiConfig,
    rootDir,
    rateLimits,
    requireNonEmptyBody,
    requireBodyObject,
    mapUpstreamError,
    getReportesForAi,
    getPlayerIntel,
  } = deps;

  const ensureAiProviderMiddleware = ensureAiProvider(aiConfig);

  app.post('/api/ia-chat', rateLimits.ai, ensureAiProviderMiddleware, requireNonEmptyBody, enforceAiDailyQuota, withAiErrorHandler(async (req, res) => {
    const reportes = await getReportesForAi();
    const result = await executeChatUseCase({ config: aiConfig, body: req.body, reportes, getPlayerIntel });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, details: result.details });
    }
    return res.status(result.status).json(result.payload);
  }, 'El chat HEX no respondio a tiempo.', 'No se pudo conectar con la API HEX.', mapUpstreamError));

  app.post('/api/ia-intent', rateLimits.intent, requireBodyObject, enforceAnonymousIntentQuota, withAiErrorHandler(async (req, res) => {
    const result = await executeIntentUseCase({ config: aiConfig, body: req.body });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, details: result.details });
    }
    return res.status(result.status).json(result.payload);
  }, 'El clasificador de intencion no respondio a tiempo.', 'No se pudo clasificar la consulta.', mapUpstreamError));

  app.post('/api/ia-report-correlation', rateLimits.ai, ensureAiProviderMiddleware, requireNonEmptyBody, enforceAiDailyQuota, withAiErrorHandler(async (req, res) => {
    const reportes = await getReportesForAi();
    const result = await executeReportCorrelationUseCase({ config: aiConfig, body: req.body, reportes });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, details: result.details });
    }
    return res.status(result.status).json(result.payload);
  }, 'La correlacion HEX no respondio a tiempo.', 'No se pudo correlacionar el reporte.', mapUpstreamError));

  app.post('/api/ia-report-assist', rateLimits.ai, ensureAiProviderMiddleware, requireBodyObject, enforceAiDailyQuota, withAiErrorHandler(async (req, res) => {
    const result = await executeReportAssistUseCase({ config: aiConfig, body: req.body });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, details: result.details });
    }
    return res.status(result.status).json(result.payload);
  }, 'La ayuda HEX no respondio a tiempo.', 'No se pudo generar la ayuda HEX.', mapUpstreamError));
}
