import { assertEquals } from "jsr:@std/assert@1";
import { assertSpyCalls, spy } from "jsr:@std/testing@1/mock";
import { createHandler } from "./index.ts";

const CUSTOMER_ID = "00000000-0000-0000-0000-000000000001";
const EXPO_ENDPOINT = "https://exp.host/--/api/v2/push/send";

const baseAdjustment = {
  customer_id: CUSTOMER_ID,
  tyres_balance: 15,
  updated_at: new Date().toISOString(),
};

const makeRequest = (body: unknown, headers: HeadersInit = {}) =>
  new Request("https://edge.local/notify-tyre-update", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });

Deno.test("createHandler rejects unauthorized requests", async () => {
  const handler = createHandler({
    expectedAuthToken: "secret-token",
    adjustCustomerTyres: async () => baseAdjustment,
    fetchDeviceTokens: async () => [],
    removeDeviceTokens: async () => {},
    fetchImpl: fetch,
    expoPushEndpoint: EXPO_ENDPOINT,
  });

  const response = await handler(
    makeRequest({ customerId: "abc", delta: 1, reason: "test" }),
  );

  assertEquals(response.status, 401);
  const body = await response.json();
  assertEquals(body.error, "Unauthorized");
});

Deno.test("createHandler handles successful push and prunes invalid tokens", async () => {
  const adjustSpy = spy(async () => baseAdjustment);
  const tokens = [
    { id: crypto.randomUUID(), expo_push_token: "ExponentPushToken[valid]" },
    { id: crypto.randomUUID(), expo_push_token: "ExponentPushToken[stale]" },
  ];
  const fetchedTokensSpy = spy(async () => tokens);
  const removedTokensSpy = spy(async (_ids: string[]) => {});
  const fetchSpy = spy(
    async (_input: string | Request | URL, init?: RequestInit): Promise<Response> => {
      const messages = JSON.parse((init?.body as string) ?? "[]");

      return new Response(
        JSON.stringify({
          data: messages.map((_msg: unknown, index: number) =>
            index === 0
              ? { status: "ok" }
              : { status: "error", details: { error: "DeviceNotRegistered" } }
          ),
        }),
        { status: 200 },
      );
    },
  );

  const handler = createHandler({
    expectedAuthToken: "secret-token",
    adjustCustomerTyres: adjustSpy,
    fetchDeviceTokens: fetchedTokensSpy,
    removeDeviceTokens: removedTokensSpy,
    fetchImpl: fetchSpy,
    expoPushEndpoint: EXPO_ENDPOINT,
  });

  const response = await handler(
    makeRequest(
      {
        customerId: CUSTOMER_ID,
        delta: 5,
        reason: "admin-adjustment",
        metadata: { source: "test" },
      },
      { authorization: "Bearer secret-token" },
    ),
  );

  assertEquals(response.status, 200);
  const payload = await response.json();
  assertEquals(payload.balance, baseAdjustment.tyres_balance);
  assertEquals(payload.notifications.attempted, 2);
  assertEquals(payload.notifications.sent, 1);
  assertEquals(payload.notifications.failed, 1);
  assertEquals(payload.notifications.invalidTokens, 1);

  assertSpyCalls(adjustSpy, 1);
  assertSpyCalls(fetchedTokensSpy, 1);
  assertSpyCalls(fetchSpy, 1);
  assertSpyCalls(removedTokensSpy, 1);
});

Deno.test("createHandler returns early when no device tokens", async () => {
  const adjustSpy = spy(async () => baseAdjustment);
  const fetchTokensSpy = spy(async () => []);
  const fetchSpy = spy(async () => new Response("", { status: 500 }));
  const removeSpy = spy(async () => {});

  const handler = createHandler({
    expectedAuthToken: null,
    adjustCustomerTyres: adjustSpy,
    fetchDeviceTokens: fetchTokensSpy,
    removeDeviceTokens: removeSpy,
    fetchImpl: fetchSpy,
    expoPushEndpoint: EXPO_ENDPOINT,
  });

  const response = await handler(
    makeRequest({ customerId: CUSTOMER_ID, delta: -3, reason: "redeem" }),
  );

  assertEquals(response.status, 200);
  const payload = await response.json();
  assertEquals(payload.notifications.attempted, 0);
  assertEquals(payload.notifications.sent, 0);
  assertEquals(payload.notifications.failed, 0);

  assertSpyCalls(fetchSpy, 0);
  assertSpyCalls(removeSpy, 0);
});

Deno.test("createHandler validates payload", async () => {
  const handler = createHandler({
    expectedAuthToken: null,
    adjustCustomerTyres: async () => baseAdjustment,
    fetchDeviceTokens: async () => [],
    removeDeviceTokens: async () => {},
    fetchImpl: fetch,
    expoPushEndpoint: EXPO_ENDPOINT,
  });

  const response = await handler(makeRequest({ customerId: "abc", delta: 0, reason: "" }));
  assertEquals(response.status, 400);
  const payload = await response.json();
  assertEquals(payload.error, "delta must be a non-zero number");
});
