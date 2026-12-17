import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerToken } from "@/lib/api-auth";
import { verifyAgentToken } from "@/lib/auth";
import { DEFAULT_BANK } from "@/lib/hindsight";
import { createSuperiorMcpServer } from "@/lib/mcp-server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Hosted Streamable-HTTP MCP endpoint.
 * Auth: Authorization: Bearer sup_agt_…  (one token = one project)
 * Stateless JSON-RPC (no session state needed on serverless).
 */
export async function POST(req: Request) {
  const raw = bearerToken(req);
  if (!raw) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing agent token. Use Authorization: Bearer sup_agt_…" }, id: null },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } }
    );
  }
  let tok;
  try {
    tok = await verifyAgentToken(raw);
  } catch (e) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32603, message: `Auth check failed: ${e instanceof Error ? e.message : String(e)}` }, id: null },
      { status: 500 }
    );
  }
  if (!tok) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Invalid or revoked agent token" }, id: null },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } }
    );
  }

  const server = createSuperiorMcpServer({
    projectId: tok.project.id,
    bank: tok.project.bank_id || DEFAULT_BANK,
    slug: tok.project.slug || tok.project.id,
    agent: tok.label || tok.agent || "mcp-agent",
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(req);
}

function methodNotAllowed() {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed. Use POST for JSON-RPC requests." }, id: null },
    { status: 405, headers: { Allow: "POST" } }
  );
}

export async function GET() {
  return methodNotAllowed();
}

export async function DELETE() {
  return methodNotAllowed();
}
