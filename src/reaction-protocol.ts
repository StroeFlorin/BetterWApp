import { isValidMessageId } from "./receipt-protocol";

export const REACTION_PROTOCOL_VERSION = 1 as const;
export const REACTION_REQUEST_SOURCE = "betterwapp-reaction-request" as const;
export const REACTION_RESPONSE_SOURCE = "betterwapp-reaction-response" as const;

export type ReactionQueryRequest = {
  source: typeof REACTION_REQUEST_SOURCE;
  version: typeof REACTION_PROTOCOL_VERSION;
  type: "query-own-thumbs-up";
  requestId: string;
  messageId: string;
};

export type ReactionQueryResponse = {
  source: typeof REACTION_RESPONSE_SOURCE;
  version: typeof REACTION_PROTOCOL_VERSION;
  type: "own-thumbs-up-result";
  requestId: string;
  messageId: string;
  status: "ok" | "unsupported" | "error";
  hasOwnThumbsUp?: boolean;
};

export function isReactionQueryRequest(value: unknown): value is ReactionQueryRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Partial<ReactionQueryRequest>;
  return request.source === REACTION_REQUEST_SOURCE
    && request.version === REACTION_PROTOCOL_VERSION
    && request.type === "query-own-thumbs-up"
    && typeof request.requestId === "string"
    && request.requestId.length > 0
    && request.requestId.length <= 128
    && isValidMessageId(request.messageId);
}

export function isReactionQueryResponse(value: unknown): value is ReactionQueryResponse {
  if (!value || typeof value !== "object") return false;
  const response = value as Partial<ReactionQueryResponse>;
  return response.source === REACTION_RESPONSE_SOURCE
    && response.version === REACTION_PROTOCOL_VERSION
    && response.type === "own-thumbs-up-result"
    && typeof response.requestId === "string"
    && response.requestId.length > 0
    && response.requestId.length <= 128
    && isValidMessageId(response.messageId)
    && (
      (response.status === "ok" && typeof response.hasOwnThumbsUp === "boolean")
      || ((response.status === "unsupported" || response.status === "error") && response.hasOwnThumbsUp === undefined)
    );
}
