export const RATE_LIMIT_CODES = [
  "RATE_LIMITED",
  "AUTH_RATE_LIMITED",
  "MUTATION_RATE_LIMITED",
  "EXPENSIVE_RATE_LIMITED",
  "REALTIME_CONNECTION_LIMIT",
  "STORAGE_RATE_LIMITED",
] as const;

export const FORBIDDEN_CODES = [
  "PERMISSION_DENIED",
  "INSTITUTION_ACCESS_DENIED",
  "INSTITUTION_SUSPENDED",
  "INSTITUTION_ARCHIVED",
  "MEMBERSHIP_INVITED",
  "MEMBERSHIP_SUSPENDED",
  "MEMBERSHIP_ARCHIVED",
  "AUTHORIZATION_CONTEXT_REQUIRED",
  "PLATFORM_ADMIN_REQUIRED",
  "PLATFORM_ADMIN_REVOKED",
  "SELF_PROVISIONING_DENIED",
  "SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN",
  "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
  "PLATFORM_ADMIN_TARGET_INACTIVE",
  "FEATURE_DISABLED",
] as const;

export const errorSchemas = {
  ApiError: {
    type: "object",
    required: ["success", "error"],
    properties: {
      success: { type: "boolean", enum: [false] },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string" },
          message: { type: "string" },
          details: { description: "Optional structured error details." },
          retryAfter: { type: "integer", minimum: 1 },
          requestId: { type: "string" },
        },
      },
    },
  },
  ValidationError: {
    type: "object",
    required: ["success", "error"],
    properties: {
      success: { type: "boolean", enum: [false] },
      error: {
        type: "object",
        required: ["code", "message", "details"],
        properties: {
          code: { type: "string", enum: ["VALIDATION_ERROR"] },
          message: { type: "string", enum: ["Request validation failed"] },
          details: {
            type: "array",
            items: {
              type: "object",
              properties: {
                path: { type: "string" },
                message: { type: "string" },
              },
            },
          },
          requestId: { type: "string" },
        },
      },
    },
  },
  RateLimitedError: {
    type: "object",
    required: ["success", "error"],
    properties: {
      success: { type: "boolean", enum: [false] },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", enum: [...RATE_LIMIT_CODES] },
          message: { type: "string" },
          retryAfter: { type: "integer", minimum: 1 },
          requestId: { type: "string" },
        },
      },
    },
  },
  ForbiddenError: {
    type: "object",
    required: ["success", "error"],
    properties: {
      success: { type: "boolean", enum: [false] },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", enum: [...FORBIDDEN_CODES] },
          message: { type: "string" },
          requestId: { type: "string" },
        },
      },
    },
  },
};

export type ErrorSchemasType = {
  ApiError: {
    type: "object";
    required: ["success", "error"];
    properties: {
      success: { type: "boolean"; enum: [false] };
      error: {
        type: "object";
        required: ["code", "message"];
        properties: {
          code: { type: "string" };
          message: { type: "string" };
          details?: unknown;
          retryAfter?: { type: "integer"; minimum: 1 };
          requestId: { type: "string" };
        };
      };
    };
  };
  ValidationError: {
    type: "object";
    required: ["success", "error"];
    properties: {
      success: { type: "boolean"; enum: [false] };
      error: {
        type: "object";
        required: ["code", "message", "details"];
        properties: {
          code: { type: "string"; enum: ["VALIDATION_ERROR"] };
          message: { type: "string"; enum: ["Request validation failed"] };
          details: {
            type: "array";
            items: {
              type: "object";
              properties: {
                path: { type: "string" };
                message: { type: "string" };
              };
            };
          };
          requestId: { type: "string" };
        };
      };
    };
  };
  RateLimitedError: {
    type: "object";
    required: ["success", "error"];
    properties: {
      success: { type: "boolean"; enum: [false] };
      error: {
        type: "object";
        required: ["code", "message"];
        properties: {
          code: { type: "string"; enum: (typeof RATE_LIMIT_CODES)[number][] };
          message: { type: "string" };
          retryAfter: { type: "integer"; minimum: 1 };
          requestId: { type: "string" };
        };
      };
    };
  };
};