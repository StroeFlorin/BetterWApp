export const RECEIPT_PROTOCOL_VERSION = 1 as const;
export const RECEIPT_REQUEST_SOURCE = "betterwapp-receipt-request" as const;
export const RECEIPT_RESPONSE_SOURCE = "betterwapp-receipt-response" as const;
export const MAX_RECEIPT_MESSAGE_IDS = 50;

export type ReceiptReader = {
  id: string;
  name: string;
  photoUrl?: string;
  readAt: number;
};

export type ReceiptMessageResult =
  | {
    messageId: string;
    status: "ok";
    readers: ReceiptReader[];
    readRemaining: number;
  }
  | {
    messageId: string;
    status: "ignored" | "unsupported" | "error";
  };

export type ReceiptQueryRequest = {
  source: typeof RECEIPT_REQUEST_SOURCE;
  version: typeof RECEIPT_PROTOCOL_VERSION;
  type: "query";
  requestId: string;
  messageIds: string[];
};

export type ReceiptQueryResponse = {
  source: typeof RECEIPT_RESPONSE_SOURCE;
  version: typeof RECEIPT_PROTOCOL_VERSION;
  type: "result";
  requestId: string;
  results: ReceiptMessageResult[];
};

export function isValidMessageId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 5 && value.length <= 512 && !/\s/.test(value);
}

export function isReceiptQueryRequest(value: unknown): value is ReceiptQueryRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Partial<ReceiptQueryRequest>;
  return request.source === RECEIPT_REQUEST_SOURCE
    && request.version === RECEIPT_PROTOCOL_VERSION
    && request.type === "query"
    && typeof request.requestId === "string"
    && request.requestId.length > 0
    && request.requestId.length <= 128
    && Array.isArray(request.messageIds)
    && request.messageIds.length > 0
    && request.messageIds.length <= MAX_RECEIPT_MESSAGE_IDS
    && request.messageIds.every(isValidMessageId);
}
