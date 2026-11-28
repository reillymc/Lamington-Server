import { stripVTControlCharacters } from "node:util";

const MAX_MESSAGE_LENGTH = 1000;
const MAX_PATH_LENGTH = 500;
const MAX_STACK_LENGTH = 10000;

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const BEARER_PATTERN = /\bBearer\s+[a-z0-9._~+/=-]+/gi;
const JWT_PATTERN = /\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+\b/gi;
const URL_CREDENTIALS_PATTERN = /\b(https?:\/\/)[^/\s@]+@/gi;
const URL_QUERY_PATTERN = /\b(https?:\/\/[^\s?#]+)[?#][^\s]*/gi;
const CONTROL_CHARACTER_PATTERN = /\p{Cc}/gu;

const truncate = (value: string, maxLength: number): string => {
    if (value.length <= maxLength) {
        return value;
    }

    if (maxLength <= 3) {
        return value.slice(0, maxLength);
    }

    return `${value.slice(0, maxLength - 3)}...`;
};

const stripControlCharacters = (
    value: string,
    preserveWhitespace: boolean,
): string =>
    stripVTControlCharacters(value).replace(
        CONTROL_CHARACTER_PATTERN,
        (character) =>
            character === "\n" || character === "\r" || character === "\t"
                ? preserveWhitespace
                    ? character
                    : " "
                : "",
    );

const applyRedactions = (value: string): string =>
    value
        .replace(URL_CREDENTIALS_PATTERN, "$1[redacted]@")
        .replace(URL_QUERY_PATTERN, "$1?[redacted]")
        .replace(BEARER_PATTERN, "Bearer [redacted-token]")
        .replace(JWT_PATTERN, "[redacted-token]")
        .replace(EMAIL_PATTERN, "[redacted-email]");

const sanitizeText = (
    value: string,
    maxLength: number,
    preserveWhitespace: boolean,
): string => {
    const redacted = applyRedactions(
        stripControlCharacters(value, preserveWhitespace).trim(),
    );

    return truncate(
        preserveWhitespace ? redacted : redacted.replace(/\s+/g, " ").trim(),
        maxLength,
    );
};

export const redactSensitiveText = (
    value: string,
    maxLength = MAX_STACK_LENGTH,
): string => sanitizeText(value, maxLength, true);

export const sanitizeLogMessage = (
    value: string,
    maxLength = MAX_MESSAGE_LENGTH,
): string => sanitizeText(value, maxLength, false);

export const truncateLogPath = (
    value: string,
    maxLength = MAX_PATH_LENGTH,
): string => truncate(value, maxLength);
