import {
  RECEIPT_PROTOCOL_VERSION,
  RECEIPT_REQUEST_SOURCE,
  RECEIPT_RESPONSE_SOURCE,
  type ReceiptQueryResponse
} from "../src/receipt-protocol";
import {
  REACTION_PROTOCOL_VERSION,
  REACTION_REQUEST_SOURCE,
  REACTION_RESPONSE_SOURCE,
  type ReactionQueryResponse
} from "../src/reaction-protocol";

const GROUP_MESSAGE = "GROUPMESSAGEABCDEF";
const INCOMING_MESSAGE = "INCOMINGMESSAGEABCDEF";
const DIRECT_MESSAGE = "DIRECTMESSAGEABCDEF";
const LONG_PHOTO_URL = `https://pps.whatsapp.net/v/t61.24694-24/photo.jpg?${"signed=".padEnd(240, "x")}`;

describe("main-world receipt bridge", () => {
  beforeAll(async () => {
    await import("../src/receipt-bridge");
  });

  afterEach(() => {
    delete window.require;
  });

  it("finds raw DOM IDs and returns only read receipts for outgoing group messages", async () => {
    const messages = [
      { id: { id: GROUP_MESSAGE, fromMe: true, remote: { _serialized: "120363000000000000@g.us" }, _serialized: `true_120363000000000000@g.us_${GROUP_MESSAGE}` } },
      { id: { id: INCOMING_MESSAGE, fromMe: false, remote: { _serialized: "120363000000000000@g.us" }, _serialized: `false_120363000000000000@g.us_${INCOMING_MESSAGE}` } },
      { id: { id: DIRECT_MESSAGE, fromMe: true, remote: { _serialized: "40700000000@c.us" }, _serialized: `true_40700000000@c.us_${DIRECT_MESSAGE}` } }
    ];
    const contacts = new Map([
      ["reader-a@c.us", { id: { _serialized: "reader-a@c.us" }, name: "Saved Name" }],
      ["reader-b@c.us", { id: { _serialized: "reader-b@c.us" }, pushname: "Push Name" }]
    ]);
    const waRequire = vi.fn((moduleName: string) => {
      if (moduleName === "WAWebCollections") {
        return {
          Msg: { get: () => undefined, getModelsArray: () => messages },
          Contact: { get: (id: string) => contacts.get(id) },
          ProfilePicThumb: {
            get: () => undefined,
            find: vi.fn().mockResolvedValue({ img: LONG_PHOTO_URL })
          }
        };
      }
      if (moduleName === "WAWebApiMessageInfoStore") {
        return {
          queryMsgInfo: vi.fn().mockResolvedValue({
            delivery: [{ id: { _serialized: "delivery-only@c.us" }, t: 300 }],
            played: [{ id: { _serialized: "played-only@c.us" }, t: 300 }],
            read: [
              { id: { _serialized: "reader-a@c.us" }, t: 100 },
              { id: { _serialized: "reader-b@c.us" }, t: 200 },
              { id: { _serialized: "reader-a@c.us" }, t: 150 }
            ],
            readRemaining: 2
          })
        };
      }
      if (moduleName === "WAWebContactProfilePicThumbBridge") {
        return { requestProfilePicFromServer: vi.fn().mockResolvedValue({ eurl: "https://pps.whatsapp.net/p.jpg" }) };
      }
      throw new Error(`Unexpected module ${moduleName}`);
    });
    Object.defineProperty(window, "require", { configurable: true, value: waRequire });
    const postMessage = vi.spyOn(window, "postMessage");

    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_REQUEST_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "query",
        requestId: "request-1",
        messageIds: [GROUP_MESSAGE, INCOMING_MESSAGE, DIRECT_MESSAGE]
      }
    }));

    await vi.waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
        source: RECEIPT_RESPONSE_SOURCE,
        requestId: "request-1"
      }), window.location.origin);
    });
    const response = postMessage.mock.calls.find((call) => (
      (call[0] as Partial<ReceiptQueryResponse>).source === RECEIPT_RESPONSE_SOURCE
    ))?.[0] as ReceiptQueryResponse;
    expect(response.results[1]).toEqual({ messageId: INCOMING_MESSAGE, status: "ignored" });
    expect(response.results[2]).toEqual({ messageId: DIRECT_MESSAGE, status: "ignored" });
    expect(response.results[0]).toMatchObject({
      messageId: GROUP_MESSAGE,
      status: "ok",
      readRemaining: 2,
      readers: [
        { name: "Push Name", readAt: 200, photoUrl: LONG_PHOTO_URL },
        { name: "Saved Name", readAt: 150, photoUrl: LONG_PHOTO_URL }
      ]
    });
    expect(JSON.stringify(response)).not.toContain("delivery-only");
    expect(JSON.stringify(response)).not.toContain("played-only");
  });

  it("fails closed when WhatsApp modules are unavailable and rejects malformed requests", async () => {
    const postMessage = vi.spyOn(window, "postMessage");
    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_REQUEST_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "query",
        requestId: "unsupported-request",
        messageIds: [GROUP_MESSAGE]
      }
    }));

    await vi.waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
        source: RECEIPT_RESPONSE_SOURCE,
        results: [{ messageId: GROUP_MESSAGE, status: "unsupported" }]
      }), window.location.origin);
    });
    postMessage.mockClear();

    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: RECEIPT_REQUEST_SOURCE,
        version: RECEIPT_PROTOCOL_VERSION,
        type: "query",
        requestId: "malformed-request",
        messageIds: []
      }
    }));
    await Promise.resolve();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("reports only thumbs-up reactions made by the current user", async () => {
    const messages = [
      {
        id: { id: GROUP_MESSAGE },
        reactions: {
          getModelsArray: () => [
            { aggregateEmoji: "👍", hasReactionByMe: true },
            { aggregateEmoji: "❤️", hasReactionByMe: false }
          ]
        }
      },
      {
        id: { id: INCOMING_MESSAGE },
        reactions: [{ aggregateEmoji: "👍", hasReactionByMe: false }]
      }
    ];
    Object.defineProperty(window, "require", {
      configurable: true,
      value: (moduleName: string) => {
        if (moduleName === "WAWebCollections") {
          return { Msg: { get: () => undefined, getModelsArray: () => messages } };
        }
        throw new Error(`Unexpected module ${moduleName}`);
      }
    });
    const postMessage = vi.spyOn(window, "postMessage");

    for (const [requestId, messageId] of [["own-like", GROUP_MESSAGE], ["other-like", INCOMING_MESSAGE]]) {
      window.dispatchEvent(new MessageEvent("message", {
        source: window,
        data: {
          source: REACTION_REQUEST_SOURCE,
          version: REACTION_PROTOCOL_VERSION,
          type: "query-own-thumbs-up",
          requestId,
          messageId
        }
      }));
    }

    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: REACTION_RESPONSE_SOURCE,
      requestId: "own-like",
      status: "ok",
      hasOwnThumbsUp: true
    }), window.location.origin));
    const responses = postMessage.mock.calls.map((call) => call[0] as Partial<ReactionQueryResponse>);
    expect(responses).toContainEqual(expect.objectContaining({
      source: REACTION_RESPONSE_SOURCE,
      requestId: "other-like",
      status: "ok",
      hasOwnThumbsUp: false
    }));
  });

  it("reports unsupported reaction state when WhatsApp models are unavailable", async () => {
    const postMessage = vi.spyOn(window, "postMessage");
    window.dispatchEvent(new MessageEvent("message", {
      source: window,
      data: {
        source: REACTION_REQUEST_SOURCE,
        version: REACTION_PROTOCOL_VERSION,
        type: "query-own-thumbs-up",
        requestId: "reaction-unsupported",
        messageId: GROUP_MESSAGE
      }
    }));

    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      source: REACTION_RESPONSE_SOURCE,
      requestId: "reaction-unsupported",
      status: "unsupported"
    }), window.location.origin));
  });
});
