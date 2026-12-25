import { Request, Response, NextFunction } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  createAuthenticatedSupabaseClient,
  runWithSupabaseClient,
  supabaseAuth
} from '../../utils/supabase';
import { safeErrorMetadata } from '../utils/safeLog';
import { hasPrivateProjectAccess, projectClosed } from '../domain/projectAccess';

interface AuthenticatedFields {
  user?: {
    id: string;
    email: string;
  };
  accessToken?: string;
  supabase?: SupabaseClient;
}

export type AuthenticatedRequest<
  Params = Request['params'],
  ResBody = unknown,
  ReqBody = unknown,
  ReqQuery = Request['query']
> = Request<Params, ResBody, ReqBody, ReqQuery> & AuthenticatedFields;

export async function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Token de acesso ausente.' });
      return;
    }

    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }
    if (!await hasPrivateProjectAccess(data.user.id)) {
      res.status(403).json(projectClosed);
      return;
    }

    req.user = { id: data.user.id, email: data.user.email ?? '' };
    req.accessToken = token;
    const requestSupabase = createAuthenticatedSupabaseClient(token);
    req.supabase = requestSupabase;
    runWithSupabaseClient(requestSupabase, next);
  } catch (error) {
    console.error('authentication_failed', safeErrorMetadata(error));
    res.status(401).json({ error: 'Não foi possível validar a sessão.' });
  }
}
