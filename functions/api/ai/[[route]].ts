import { handleApiRequest, type CloudflareEnv } from '../../../cloudflare/worker';

interface PagesFunctionContext {
  request: Request;
  env: CloudflareEnv;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return handleApiRequest(context.request, context.env);
}
