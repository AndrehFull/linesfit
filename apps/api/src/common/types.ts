/** Usuário autenticado da requisição. Toda consulta de domínio é escopada por tenantId + userId. */
export interface AuthUser {
  userId: string;
  tenantId: string;
  timezone: string;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
    user?: AuthUser;
  }
}
