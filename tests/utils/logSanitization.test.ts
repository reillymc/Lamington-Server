import { describe, it } from "node:test";
import { expect } from "expect";
import {
    redactSensitiveText,
    sanitizeLogMessage,
    truncateLogPath,
} from "../../src/utils/logSanitization.ts";

describe("Log sanitization", () => {
    it("should strip ANSI escapes and control characters", () => {
        const value = `\u001b[31mAccess\u001b[0m\n\tdenied\u0000\u007f\u009f`;

        expect(sanitizeLogMessage(value)).toEqual("Access denied");
    });

    it("should redact credentials, emails and URL query strings", () => {
        const value =
            "Failed for jane@example.com with Bearer abc.def and https://user:pass@example.com/path?token=secret#frag";

        expect(sanitizeLogMessage(value)).toEqual(
            "Failed for [redacted-email] with Bearer [redacted-token] and https://[redacted]@example.com/path?[redacted]",
        );
    });

    it("should redact raw JWT values", () => {
        const value =
            "Rejected token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature";

        expect(sanitizeLogMessage(value)).toEqual(
            "Rejected token [redacted-token]",
        );
    });

    it("should truncate long messages", () => {
        expect(sanitizeLogMessage("a".repeat(20), 10)).toEqual("aaaaaaa...");
        expect(sanitizeLogMessage("abcdef", 2)).toEqual("ab");
    });

    it("should truncate long paths", () => {
        expect(truncateLogPath("a".repeat(600))).toHaveLength(500);
    });

    it("should preserve stack formatting while redacting sensitive text", () => {
        const stack =
            "Error: failed for jane@example.com\n    at handler (/app/src/file.ts:1:2)\n    token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature";

        const redacted = redactSensitiveText(stack);

        expect(redacted).toContain("[redacted-email]");
        expect(redacted).toContain("[redacted-token]");
        expect(redacted).toContain("\n    at handler");
        expect(redacted).not.toContain("jane@example.com");
    });
});
