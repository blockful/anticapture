import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test, type TestContext } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpSessions } from "./mcp-sessions.ts";

const fixture = async (t: TestContext) => {
  const onClose = t.mock.fn();
  const sessions = new McpSessions(() => {
    const server = new McpServer({ name: "test", version: "1" });
    server.server.onclose = onClose;
    return server;
  });
  const http = createServer(async (req, res) => {
    const id = req.headers["mcp-session-id"];
    const transport = await sessions.getOrCreate(
      typeof id === "string" ? id : undefined,
    );
    if (!transport) {
      res.writeHead(404).end();
      return;
    }
    await transport.handleRequest(req, res);
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  t.after(async () => {
    await sessions.closeAll();
    http.close();
  });
  const address = http.address();
  assert.ok(address && typeof address !== "string");
  const request = async (method: string, id?: string) => {
    const res = await fetch(`http://127.0.0.1:${address.port}/mcp`, {
      method: method === "DELETE" ? "DELETE" : "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(id && { "mcp-session-id": id }),
      },
      body:
        method === "DELETE"
          ? undefined
          : JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method,
              params: {
                protocolVersion: "2025-06-18",
                clientInfo: { name: "test", version: "1" },
                capabilities: {},
              },
            }),
    });
    await res.text();
    return res;
  };
  const initialize = async () => {
    const res = await request("initialize");
    assert.equal(res.status, 200);
    const id = res.headers.get("mcp-session-id");
    assert.ok(id);
    return id;
  };

  return { sessions, onClose, request, initialize };
};

test("a rejected request never registers a session", async (t) => {
  const { sessions, request } = await fixture(t);

  assert.equal((await request("ping")).status, 400);
  assert.equal(sessions.size, 0);
});

test("DELETE runs SDK cleanup once and removes only its own session", async (t) => {
  const { sessions, onClose, request, initialize } = await fixture(t);
  const first = await initialize();
  const second = await initialize();

  assert.equal((await request("DELETE", first)).status, 200);
  assert.equal(onClose.mock.callCount(), 1);
  assert.equal(sessions.size, 1);
  assert.equal((await request("ping", first)).status, 404);
  assert.equal((await request("ping", second)).status, 200);
  await sessions.closeAll();
  assert.equal(onClose.mock.callCount(), 2);
  assert.equal(sessions.size, 0);
});

test("only idle sessions expire and activity renews the timeout", async (t) => {
  const { sessions, onClose, request, initialize } = await fixture(t);
  const start = Date.now();
  let now = start;
  t.mock.method(Date, "now", () => now);
  const idle = await initialize();
  const active = await initialize();

  now += 20 * 60_000;
  assert.equal((await request("ping", active)).status, 200);
  now += 10 * 60_000;
  await sessions.closeIdle();

  assert.equal(onClose.mock.callCount(), 1);
  assert.equal((await request("ping", idle)).status, 404);
  assert.equal((await request("ping", active)).status, 200);
});
