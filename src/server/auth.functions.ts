import { createServerFn } from '@tanstack/react-start';
import { getAuthConfigStatus, type AuthConfigStatusResponse } from './auth';

export type { AuthConfigStatusResponse };

export const getAuthConfigStatusFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AuthConfigStatusResponse> => getAuthConfigStatus(),
);
