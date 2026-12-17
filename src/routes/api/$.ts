import { createFileRoute } from '@tanstack/react-router';
import { apiApp } from '@/server/hono.app';

export const Route = createFileRoute('/api/$')({
  server: {
    handlers: {
      ANY: ({ request }) => apiApp.fetch(request),
    },
  },
});
