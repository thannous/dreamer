import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

import { handleRevenueCatWebhook } from './handler.ts';

serve((req: Request) => handleRevenueCatWebhook(req));
