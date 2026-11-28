// src/middleware/errorHandler.js
import { randomUUID } from "node:crypto";
import {
    ValidationError, UniqueConstraintError, ForeignKeyConstraintError,
    DatabaseError, ConnectionError, TimeoutError,
} from "sequelize";

// ─────────────────────────────────────────────────────────────────
// CUSTOM APP ERROR CLASS
// ─────────────────────────────────────────────────────────────────

export class AppError extends Error {
    // `options.cause` keeps the original error for the logs without sending it to the client
    constructor(message, statusCode = 400, code = "APP_ERROR", details = null, options = {}) {
        super(message, { cause: options.cause });
        this.name = "AppError";
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        this.isOperational = true; // safe to show `message` to the client
        Error.captureStackTrace(this, this.constructor);
    }
}

// ─────────────────────────────────────────────────────────────────
// TYPED ERROR FACTORIES  — use these throughout your app
// ─────────────────────────────────────────────────────────────────

export const NotFoundError = (resource = "Resource") =>
    new AppError(`${resource} not found`, 404, "NOT_FOUND");

export const UnauthorizedError = (msg = "Unauthorized") =>
    new AppError(msg, 401, "UNAUTHORIZED");

export const ForbiddenError = (msg = "You don't have permission") =>
    new AppError(msg, 403, "FORBIDDEN");

export const BadRequestError = (msg, details = null) =>
    new AppError(msg, 400, "BAD_REQUEST", details);

export const ConflictError = (resource = "Resource") =>
    new AppError(`${resource} already exists`, 409, "CONFLICT");

export const UnprocessableError = (msg, details = null) =>
    new AppError(msg, 422, "UNPROCESSABLE", details);

export const TooManyRequestsError = () =>
    new AppError("Too many requests, please slow down", 429, "RATE_LIMITED");

export const ServiceUnavailableError = () =>
    new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE");

// ─────────────────────────────────────────────────────────────────
// REQUEST ID  — register first in app.js so every log/response can be matched
// ─────────────────────────────────────────────────────────────────

export function requestId(req, res, next) {
    req.id = req.get("x-request-id") || randomUUID();
    res.set("X-Request-Id", req.id);
    next();
}

// ─────────────────────────────────────────────────────────────────
// SEQUELIZE ERRORS  → { statusCode, code, message, details }
// Order matters: UniqueConstraintError and ForeignKeyConstraintError are
// subclasses of ValidationError / DatabaseError, so they must be checked first.
// ─────────────────────────────────────────────────────────────────

function handleSequelizeError(err) {
    if (err instanceof UniqueConstraintError) {
        // Only name the field when it is a plain column name (expression indexes give odd paths)
        const fields = err.errors.map((e) => e.path).filter((p) => /^\w+$/.test(p));
        return {
            statusCode: 409,
            code: "DUPLICATE_ENTRY",
            message: fields.length ? `${fields.join(", ")} already exists` : "A record with this value already exists",
            details: null, // never echo the submitted value
        };
    }

    if (err instanceof ValidationError) {
        return {
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            details: err.errors.map((e) => ({ field: e.path, message: e.message })), // no `value`
        };
    }

    if (err instanceof ForeignKeyConstraintError) {
        return { statusCode: 409, code: "REFERENCE_ERROR", message: "Related record is missing or still in use", details: null };
    }

    if (err instanceof ConnectionError) {            // includes pool "acquire" timeouts
        return { statusCode: 503, code: "DB_CONNECTION_ERROR", message: "Service temporarily unavailable", details: null };
    }

    if (err instanceof TimeoutError) {
        return { statusCode: 504, code: "DB_TIMEOUT", message: "Database query timed out", details: null };
    }

    if (err instanceof DatabaseError) {
        // Map known PostgreSQL error codes. Anything else is a bug in our SQL: treat as 500.
        switch (err.original?.code) {
            case "57014": return { statusCode: 504, code: "DB_TIMEOUT", message: "The request took too long", details: null }; // statement_timeout
            case "22P02": return { statusCode: 400, code: "INVALID_INPUT", message: "Invalid input value", details: null }; // e.g. malformed uuid
            case "23514": return { statusCode: 422, code: "CONSTRAINT_VIOLATION", message: "Value not allowed", details: null }; // check constraint
            case "40P01":
            case "40001": return { statusCode: 503, code: "RETRY_LATER", message: "Please try again", details: null }; // deadlock / serialization
            default: return null; // falls through to the generic 500
        }
    }

    return null;
}

// ─────────────────────────────────────────────────────────────────
// OTHER KNOWN ERRORS  (JWT, Multer, body parser)
// ─────────────────────────────────────────────────────────────────

function handleKnownError(err) {
    // JWT
    if (err.name === "JsonWebTokenError") return { statusCode: 401, code: "INVALID_TOKEN", message: "Invalid token" };
    if (err.name === "TokenExpiredError") return { statusCode: 401, code: "TOKEN_EXPIRED", message: "Token has expired" };
    if (err.name === "NotBeforeError") return { statusCode: 401, code: "TOKEN_NOT_ACTIVE", message: "Token not yet active" };

    // Multer
    if (err.code === "LIMIT_FILE_SIZE") return { statusCode: 413, code: "FILE_TOO_LARGE", message: "File size exceeds limit" };
    if (err.code === "LIMIT_UNEXPECTED_FILE") return { statusCode: 400, code: "UNEXPECTED_FILE", message: "Unexpected file field" };
    if (err.name === "MulterError") return { statusCode: 400, code: "UPLOAD_ERROR", message: "Invalid file upload" };

    // Express body parser (express.json / urlencoded)
    if (err.type === "entity.parse.failed") return { statusCode: 400, code: "INVALID_JSON", message: "Malformed JSON in request body" };
    if (err.type === "entity.too.large") return { statusCode: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" };

    // Other client errors raised by Express / middleware (http-errors): safe to show
    const status = err.status ?? err.statusCode;
    if (err.expose === true && Number.isInteger(status) && status >= 400 && status < 500) {
        return { statusCode: status, code: "REQUEST_ERROR", message: err.message };
    }

    return null;
}

// ─────────────────────────────────────────────────────────────────
// ANY ERROR → ONE CLIENT-SAFE SHAPE
// ─────────────────────────────────────────────────────────────────

function normalize(err) {
    if (err instanceof AppError) {
        return { statusCode: err.statusCode, code: err.code, message: err.message, details: err.details };
    }
    const known = handleSequelizeError(err) ?? handleKnownError(err);
    if (known) return { details: null, ...known };

    // Unknown / programming error: never reveal anything
    return { statusCode: 500, code: "INTERNAL_SERVER_ERROR", message: "Something went wrong", details: null };
}

// ─────────────────────────────────────────────────────────────────
// GLOBAL ERROR HANDLER MIDDLEWARE  (register last, exactly 4 params)
// ─────────────────────────────────────────────────────────────────

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    // Debug info (stack) is exposed ONLY when NODE_ENV is exactly "development".
    // Production, staging, test and an unset NODE_ENV all stay safe.
    const isDev = process.env.NODE_ENV === "development";

    const out = normalize(err);

    // ── Logging: one structured line per error, level chosen by status ──
    // 5xx = our problem (with stack). 4xx = client problem (short warning).
    // Never log the whole Sequelize error: it carries `.sql` and `.parameters` (user data).
    const entry = {
        level: out.statusCode >= 500 ? "error" : "warn",
        requestId: req.id,
        method: req.method,
        url: req.originalUrl,
        status: out.statusCode,
        code: out.code,
        message: err.message,
        ...(err.original?.code && { pgCode: err.original.code }),
        ...(out.statusCode >= 500 && { stack: err.cause?.stack ?? err.stack }),
    };
    console[entry.level === "error" ? "error" : "warn"](JSON.stringify(entry));

    res.status(out.statusCode).json({
        success: false,
        error: {
            code: out.code,
            message: out.message,
            ...(out.details && { details: out.details }),
            ...(isDev && { stack: err.stack }),
        },
        requestId: req.id,
        timestamp: new Date().toISOString(),
    });
}

// ─────────────────────────────────────────────────────────────────
// 404 HANDLER  — register AFTER all routes, BEFORE errorHandler
// Forwards to errorHandler so 404s share the same format, logging and requestId
// ─────────────────────────────────────────────────────────────────

export function notFoundHandler(req, res, next) {
    next(new AppError(`Route ${req.method} ${req.originalUrl} does not exist`, 404, "ROUTE_NOT_FOUND"));
}