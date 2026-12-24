/**
 * A refusal the caller can act on. Every guardrail and business rule throws one of these;
 * the MCP layer and the REST layer turn it into a structured error with a remedy.
 */
export type ErrorCode =
  | "NOT_FOUND"
  | "MEAL_PLAN_HELD"
  | "RESTAURANT_CLOSED"
  | "OUT_OF_AREA"
  | "DELEGATION_LIMIT"
  | "DISH_UNSAFE"
  | "CART_EMPTY"
  | "IDEMPOTENCY_KEY_REUSED"
  | "CART_OTHER_RESTAURANT"
  | "CART_CHANGED"
  | "OVER_LIMIT"
  | "QUANTITY_INVALID"
  | "CONFIRMATION_REQUIRED"
  | "CONFIRMATION_NOT_FOUND"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "ACK_REQUIRED"
  | "SECOND_CONFIRMATION_REQUIRED"
  | "STEP_UP_INVALID"
  | "NEEDS_APPROVAL"
  | "NOT_A_YES"
  | "APPROVAL_DECLINED"
  | "PASSKEY_REQUIRED"
  | "CANNOT_CANCEL"
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "SOLD_OUT";

export class CommerceError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    /** What the caller can do instead. Written for an assistant to relay to a person. */
    public readonly remedy?: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "CommerceError";
  }

  toJSON() {
    return { error: this.code, message: this.message, remedy: this.remedy, ...this.details };
  }
}

export const HTTP_STATUS: Record<ErrorCode, number> = {
  MEAL_PLAN_HELD: 409,
  NOT_FOUND: 404,
  RESTAURANT_CLOSED: 409,
  OUT_OF_AREA: 422,
  DELEGATION_LIMIT: 403,
  DISH_UNSAFE: 422,
  CART_EMPTY: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  CART_OTHER_RESTAURANT: 409,
  CART_CHANGED: 409,
  OVER_LIMIT: 422,
  QUANTITY_INVALID: 400,
  CONFIRMATION_REQUIRED: 428,
  CONFIRMATION_NOT_FOUND: 404,
  CONFIRMATION_EXPIRED: 410,
  CONFIRMATION_USED: 409,
  ACK_REQUIRED: 428,
  SECOND_CONFIRMATION_REQUIRED: 428,
  STEP_UP_INVALID: 403,
  NEEDS_APPROVAL: 428,
  NOT_A_YES: 428,
  APPROVAL_DECLINED: 403,
  PASSKEY_REQUIRED: 403,
  CANNOT_CANCEL: 409,
  INVALID_INPUT: 400,
  FORBIDDEN: 403,
  SOLD_OUT: 409,
};
