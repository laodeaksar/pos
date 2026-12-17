import { createServerFn } from '@tanstack/react-start';
import {
  authenticateWithSupabasePassword,
  getAuthConfigStatus,
  loginCredentialsSchema,
  type AuthConfigStatusResponse,
  type OnlineLoginResponse,
} from './auth';

export type { AuthConfigStatusResponse, OnlineLoginResponse };

export const getAuthConfigStatusFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AuthConfigStatusResponse> => getAuthConfigStatus(),
);

export const loginWithSupabaseFn = createServerFn({ method: 'POST' })
  .validator((raw: unknown) => loginCredentialsSchema.parse(raw))
  .handler(async ({ data }): Promise<OnlineLoginResponse> => {
    return authenticateWithSupabasePassword(data);
  });
