import {
  RECEIPT_PROTOCOL_VERSION,
  RECEIPT_RESPONSE_SOURCE,
  isReceiptQueryRequest,
  type ReceiptMessageResult,
  type ReceiptQueryResponse,
  type ReceiptReader
} from "./receipt-protocol";
import {
  REACTION_PROTOCOL_VERSION,
  REACTION_RESPONSE_SOURCE,
  isReactionQueryRequest,
  type ReactionQueryResponse
} from "./reaction-protocol";

type WhatsAppModule = Record<string, unknown>;
type WhatsAppRequire = (moduleName: string) => WhatsAppModule;

type WidLike = string | {
  _serialized?: string;
  toString?: () => string;
  isGroup?: () => boolean;
};

type MessageKey = {
  fromMe?: boolean;
  remote?: WidLike;
  id?: string;
  _serialized?: string;
  toString?: () => string;
};

type MessageModel = {
  id?: MessageKey;
  reactions?: ModelCollection<ReactionAggregate> | ReactionAggregate[];
};

type ModelCollection<T> = {
  getModelsArray?: () => T[];
  toArray?: () => T[];
};

type ReactionAggregate = {
  aggregateEmoji?: string;
  emoji?: string;
  hasReactionByMe?: boolean;
};

type ReceiptEntry = {
  id?: WidLike;
  wid?: WidLike;
  t?: number;
};

type ContactModel = {
  id?: WidLike;
  pnForLid?: WidLike;
  phoneNumber?: WidLike;
  name?: string;
  pushname?: string;
  shortName?: string;
  verifiedName?: string;
  formattedName?: string;
  displayName?: string;
  profilePicThumb?: ProfilePicModel;
};

type ProfilePicModel = {
  eurl?: string;
  img?: string;
  imgFull?: string;
  get?: (key: string) => unknown;
  serialize?: () => Record<string, unknown>;
  toJSON?: () => Record<string, unknown>;
};

declare global {
  interface Window {
    require?: WhatsAppRequire;
  }
}

const opaqueIds = new Map<string, string>();
const readerMetadata = new Map<string, Promise<{ id: string; name: string; contact?: ContactModel }>>();
const readerPhotos = new Map<string, string>();

function serializedId(value: WidLike | MessageKey | undefined): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return null;
  if (typeof value._serialized === "string") return value._serialized;
  const stringValue = value.toString?.();
  return typeof stringValue === "string" && stringValue !== "[object Object]" ? stringValue : null;
}

function safeString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized ? normalized.slice(0, 160) : null;
}

function safePhotoString(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096 || /[\u0000-\u001F\u007F]/.test(value)) return null;
  const normalized = value.trim();
  return normalized || null;
}

function rawMessageId(message: MessageModel): string | null {
  return safeString(message.id?.id) ?? serializedId(message.id);
}

function isGroupMessage(message: MessageModel): boolean {
  if (!message.id?.fromMe) return false;
  const remote = message.id.remote;
  try {
    if (typeof remote === "object" && typeof remote?.isGroup === "function") return remote.isGroup();
  } catch {
    return false;
  }
  return serializedId(remote)?.endsWith("@g.us") === true;
}

function readerOpaqueId(contactId: string): string {
  let id = opaqueIds.get(contactId);
  if (!id) {
    id = `reader-${opaqueIds.size + 1}`;
    opaqueIds.set(contactId, id);
  }
  return id;
}

function contactDisplayName(contact: ContactModel | undefined): string {
  return safeString(contact?.name)
    ?? safeString(contact?.pushname)
    ?? safeString(contact?.shortName)
    ?? safeString(contact?.verifiedName)
    ?? safeString(contact?.formattedName)
    ?? safeString(contact?.displayName)
    ?? "Group member";
}

async function getContact(collections: WhatsAppModule, contactId: string): Promise<ContactModel | undefined> {
  const contacts = collections.Contact as {
    get?: (id: string | WidLike) => ContactModel | undefined;
    find?: (id: string | WidLike) => Promise<ContactModel | undefined>;
  } | undefined;
  const cached = contacts?.get?.(contactId);
  if (cached) return cached;
  try {
    return await contacts?.find?.(contactId);
  } catch {
    return undefined;
  }
}

async function getProfilePhoto(
  waRequire: WhatsAppRequire,
  collections: WhatsAppModule,
  contact: ContactModel | undefined,
  contactId: string
): Promise<string | undefined> {
  const photoUrl = (model: ProfilePicModel | undefined): string | undefined => {
    if (!model) return undefined;
    let serialized: Record<string, unknown> | undefined;
    try {
      serialized = model.serialize?.() ?? model.toJSON?.();
    } catch {
      // Direct properties and model.get remain available.
    }
    const values = [
      model.eurl,
      model.imgFull,
      model.img,
      model.get?.("eurl"),
      model.get?.("imgFull"),
      model.get?.("img"),
      serialized?.eurl,
      serialized?.imgFull,
      serialized?.img
    ];
    return values.map(safePhotoString).find((value): value is string => value !== null);
  };
  const cachedUrl = photoUrl(contact?.profilePicThumb);
  if (cachedUrl) return cachedUrl;

  let createdWid: WidLike | undefined;
  try {
    const widFactory = waRequire("WAWebWidFactory") as {
      createWid?: (id: string) => WidLike;
    };
    createdWid = widFactory.createWid?.(contactId);
  } catch {
    // Collections also accept serialized IDs in builds without WidFactory.
  }
  const identifiers = [...new Map([
    contact?.pnForLid,
    contact?.phoneNumber,
    contact?.id,
    createdWid,
    contactId
  ].filter((value): value is WidLike => value !== undefined).map((value) => [serializedId(value) ?? String(value), value])).values()];
  const profilePics = collections.ProfilePicThumb as {
    get?: (id: WidLike | string) => ProfilePicModel | undefined;
    find?: (id: WidLike | string) => Promise<ProfilePicModel | undefined>;
  } | undefined;
  for (const identifier of identifiers) {
    try {
      const localPhoto = photoUrl(profilePics?.get?.(identifier));
      if (localPhoto) return localPhoto;
      const foundPhoto = photoUrl(await profilePics?.find?.(identifier));
      if (foundPhoto) return foundPhoto;
    } catch {
      // Try the next LID/phone-number representation.
    }
  }

  const chats = collections.Chat as {
    get?: (id: WidLike | string) => unknown;
    find?: (id: WidLike | string) => Promise<unknown>;
  } | undefined;
  for (const identifier of identifiers) {
    try {
      const chat = chats?.get?.(identifier) ?? await chats?.find?.(identifier);
      if (!chat) continue;
      const bridge = waRequire("WAWebContactProfilePicThumbBridge") as {
        requestProfilePicFromServer?: (chat: unknown) => Promise<ProfilePicModel | undefined>;
      };
      const serverPhoto = photoUrl(await bridge.requestProfilePicFromServer?.(chat));
      if (serverPhoto) return serverPhoto;
    } catch {
      // Privacy settings or a missing chat model can make this identifier fail.
    }
  }
  return undefined;
}

function resolveReaderDetails(
  waRequire: WhatsAppRequire,
  collections: WhatsAppModule,
  contactId: string
): Promise<Omit<ReceiptReader, "readAt">> {
  let metadata = readerMetadata.get(contactId);
  if (!metadata) {
    metadata = (async () => {
      const contact = await getContact(collections, contactId);
      return {
        id: readerOpaqueId(contactId),
        name: contactDisplayName(contact),
        ...(contact ? { contact } : {})
      };
    })();
    readerMetadata.set(contactId, metadata);
  }
  return metadata.then(async ({ id, name, contact }) => {
    const cachedPhoto = readerPhotos.get(contactId);
    const photoUrl = cachedPhoto ?? await getProfilePhoto(waRequire, collections, contact, contactId);
    if (photoUrl) readerPhotos.set(contactId, photoUrl);
    return { id, name, ...(photoUrl ? { photoUrl } : {}) };
  });
}

function findMessage(collections: WhatsAppModule, messageId: string): MessageModel | undefined {
  const messages = collections.Msg as {
    get?: (id: string | MessageKey) => MessageModel | undefined;
    getModelsArray?: () => MessageModel[];
    toArray?: () => MessageModel[];
  } | undefined;
  const direct = messages?.get?.(messageId);
  if (direct) return direct;
  const models = messages?.getModelsArray?.() ?? messages?.toArray?.() ?? [];
  return models.find((message) => {
    const raw = rawMessageId(message);
    if (raw === messageId) return true;
    const serialized = serializedId(message.id);
    return serialized === messageId || serialized?.endsWith(`_${messageId}`) === true;
  });
}

async function queryMessage(messageId: string): Promise<ReceiptMessageResult> {
  const waRequire = window.require;
  if (typeof waRequire !== "function") return { messageId, status: "unsupported" };

  try {
    const collections = waRequire("WAWebCollections");
    const message = findMessage(collections, messageId);
    if (!message || !isGroupMessage(message)) return { messageId, status: "ignored" };

    const infoStore = waRequire("WAWebApiMessageInfoStore") as {
      queryMsgInfo?: (id: MessageKey) => Promise<{
        read?: ReceiptEntry[];
        readRemaining?: number;
      } | undefined>;
    };
    if (!message.id || typeof infoStore.queryMsgInfo !== "function") {
      return { messageId, status: "unsupported" };
    }

    const info = await infoStore.queryMsgInfo(message.id);
    const uniqueReaders = new Map<string, number>();
    for (const entry of Array.isArray(info?.read) ? info.read : []) {
      const contactId = serializedId(entry.id ?? entry.wid);
      const readAt = Number(entry.t);
      if (!contactId || !Number.isFinite(readAt) || readAt <= 0) continue;
      uniqueReaders.set(contactId, Math.max(uniqueReaders.get(contactId) ?? 0, readAt));
    }

    const readers = await Promise.all([...uniqueReaders].map(async ([contactId, readAt]) => ({
      ...await resolveReaderDetails(waRequire, collections, contactId),
      readAt
    })));
    readers.sort((left, right) => right.readAt - left.readAt);

    return {
      messageId,
      status: "ok",
      readers,
      readRemaining: Number.isFinite(Number(info?.readRemaining))
        ? Math.max(0, Number(info?.readRemaining))
        : readers.length > 0 ? 1 : 0
    };
  } catch {
    return { messageId, status: "error" };
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || !isReceiptQueryRequest(event.data)) return;
  const request = event.data;
  void (async () => {
    const results = await Promise.all([...new Set(request.messageIds)].map(queryMessage));
    const response: ReceiptQueryResponse = {
      source: RECEIPT_RESPONSE_SOURCE,
      version: RECEIPT_PROTOCOL_VERSION,
      type: "result",
      requestId: request.requestId,
      results
    };
    window.postMessage(response, window.location.origin);
  })();
});

function reactionModels(message: MessageModel): ReactionAggregate[] | null {
  const reactions = message.reactions;
  if (Array.isArray(reactions)) return reactions;
  if (!reactions) return [];
  if (typeof reactions.getModelsArray === "function") return reactions.getModelsArray();
  if (typeof reactions.toArray === "function") return reactions.toArray();
  return null;
}

window.addEventListener("message", (event) => {
  if (event.source !== window || !isReactionQueryRequest(event.data)) return;
  const request = event.data;
  let response: ReactionQueryResponse;
  try {
    const waRequire = window.require;
    if (typeof waRequire !== "function") throw new TypeError("unsupported");
    const message = findMessage(waRequire("WAWebCollections"), request.messageId);
    const reactions = message ? reactionModels(message) : null;
    if (!message || reactions === null) throw new TypeError("unsupported");
    response = {
      source: REACTION_RESPONSE_SOURCE,
      version: REACTION_PROTOCOL_VERSION,
      type: "own-thumbs-up-result",
      requestId: request.requestId,
      messageId: request.messageId,
      status: "ok",
      hasOwnThumbsUp: reactions.some((reaction) => (
        (reaction.aggregateEmoji === "👍" || reaction.emoji === "👍")
        && reaction.hasReactionByMe === true
      ))
    };
  } catch (error) {
    response = {
      source: REACTION_RESPONSE_SOURCE,
      version: REACTION_PROTOCOL_VERSION,
      type: "own-thumbs-up-result",
      requestId: request.requestId,
      messageId: request.messageId,
      status: error instanceof TypeError && error.message === "unsupported" ? "unsupported" : "error"
    };
  }
  window.postMessage(response, window.location.origin);
});
