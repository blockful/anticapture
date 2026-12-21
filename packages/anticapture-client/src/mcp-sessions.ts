import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const IDLE_TIMEOUT_MS = 30 * 60_000;

type Session = {
  transport: StreamableHTTPServerTransport;
  lastActivity: number;
};

export class McpSessions {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly createServer: () => McpServer) {}

  get size() {
    return this.sessions.size;
  }

  async getOrCreate(requestSessionId: string | undefined) {
    if (requestSessionId) {
      const session = this.sessions.get(requestSessionId);
      if (!session) return null;
      session.lastActivity = Date.now();
      return session.transport;
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      // A rejected request without an ID must never retain a server.
      onsessioninitialized: (id) => {
        this.sessions.set(id, { transport, lastActivity: Date.now() });
      },
    });

    // connect() wraps this hook with the SDK's own cleanup. Calling server.close()
    // here would close the same transport again and recurse indefinitely.
    transport.onclose = () => {
      if (transport.sessionId) this.sessions.delete(transport.sessionId);
    };
    await this.createServer().connect(transport);
    return transport;
  }

  async closeIdle() {
    const now = Date.now();
    const idle = [...this.sessions.values()].filter(
      (session) => now - session.lastActivity >= IDLE_TIMEOUT_MS,
    );
    await Promise.all(idle.map(({ transport }) => transport.close()));
  }

  closeStreams() {
    for (const { transport } of this.sessions.values()) {
      transport.closeStandaloneSSEStream();
    }
  }

  async closeAll() {
    await Promise.all(
      [...this.sessions.values()].map(({ transport }) => transport.close()),
    );
  }
}
