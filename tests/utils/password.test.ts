import { describe, it } from "node:test";
import { expect } from "expect";
import { isPasswordWithinByteLimits } from "../../src/utils/password.ts";

describe("Password byte limits", () => {
    it("should reject passwords shorter than 12 bytes", () => {
        expect(isPasswordWithinByteLimits("a".repeat(11))).toBe(false);
    });

    it("should accept a 12 byte password", () => {
        expect(isPasswordWithinByteLimits("a".repeat(12))).toBe(true);
    });

    it("should accept a 72 byte password", () => {
        expect(isPasswordWithinByteLimits("a".repeat(72))).toBe(true);
    });

    it("should reject passwords longer than 72 bytes", () => {
        expect(isPasswordWithinByteLimits("a".repeat(73))).toBe(false);
    });

    it("should count UTF-8 bytes rather than characters", () => {
        expect(isPasswordWithinByteLimits("é".repeat(6))).toBe(true);
        expect(isPasswordWithinByteLimits("é".repeat(37))).toBe(false);
    });
});
