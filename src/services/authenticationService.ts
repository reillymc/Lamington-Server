import type { components } from "../routes/spec/index.ts";
import { UniqueViolationError } from "../utils/databaseErrors.ts";
import { UnauthorizedError } from "../utils/errors.ts";
import {
    comparePassword,
    hashPassword,
    isPasswordWithinByteLimits,
} from "../utils/password.ts";
import {
    createAccessToken,
    createRefreshToken,
    verifyRefreshToken,
} from "../utils/token.ts";
import {
    CreatedDataFetchError,
    type CreateService,
    InvalidOperationError,
} from "./service.ts";

export interface AuthenticationService {
    changePassword(
        userId: string,
        passwordChange: components["schemas"]["PasswordChange"],
        accessTokenVersion?: number,
    ): Promise<void>;
    login(
        credentials: components["schemas"]["AuthLogin"],
    ): Promise<components["schemas"]["AuthResponse"]>;
    register(
        user: components["schemas"]["AuthRegister"],
    ): Promise<components["schemas"]["AuthRegisterResponse"]>;
    refresh(
        refreshToken: string,
    ): Promise<components["schemas"]["AuthResponse"]>;
}

type AuthenticationServiceConfig = {
    accessSecret: string;
    accessExpiration: number;
    refreshSecret: string;
    refreshExpiration: number;
};

export const createAuthenticationService: CreateService<
    AuthenticationService,
    "userRepository",
    never,
    AuthenticationServiceConfig
> = (database, { userRepository }, config) => ({
    changePassword: async (
        userId,
        { currentPassword, newPassword },
        accessTokenVersion,
    ) => {
        const {
            users: [user],
        } = await userRepository.readCredentials(database, {
            users: [{ userId }],
        });

        if (
            !user ||
            user.status === "P" ||
            user.status === "B" ||
            user.status === "D"
        ) {
            throw new UnauthorizedError("User not found");
        }

        if ((accessTokenVersion ?? 0) !== user.tokenVersion) {
            throw new UnauthorizedError("Access token has been revoked");
        }

        if (!(await comparePassword(currentPassword, user.password))) {
            throw new InvalidOperationError(
                "user",
                "Current password is incorrect",
            );
        }

        if (await comparePassword(newPassword, user.password)) {
            throw new InvalidOperationError(
                "user",
                "New password must be different from the current password",
            );
        }

        if (!isPasswordWithinByteLimits(newPassword)) {
            throw new InvalidOperationError(
                "user",
                "New password must be between 12 and 72 characters",
            );
        }

        const password = await hashPassword(newPassword);

        const {
            users: [updatedUser],
        } = await userRepository.updatePassword(database, {
            users: [
                {
                    userId,
                    password,
                    currentPassword: user.password,
                },
            ],
        });

        if (!updatedUser) {
            throw new InvalidOperationError(
                "user",
                "Password was changed by another request",
            );
        }
    },
    register: async (user) => {
        const password = await hashPassword(user.password);
        try {
            const { users } = await userRepository.create(database, {
                users: [
                    {
                        email: user.email.toLowerCase().trim(),
                        firstName: user.firstName,
                        lastName: user.lastName,
                        password,
                        status: "P",
                    },
                ],
            });

            const [createdUser] = users;

            if (!createdUser) {
                throw new CreatedDataFetchError("user");
            }

            return {
                user: {
                    userId: createdUser.userId,
                    email: createdUser.email,
                    status: createdUser.status,
                },
            };
        } catch (e: unknown) {
            if (e instanceof UniqueViolationError) {
                throw new InvalidOperationError("user");
            }
            throw e;
        }
    },
    login: async ({ email, password }) => {
        const {
            users: [user],
        } = await userRepository.readCredentials(database, {
            users: [{ email: email.toLowerCase().trim() }],
        });

        if (!user || user.status === "D" || user.status === "B") {
            throw new UnauthorizedError();
        }

        const isValid = await comparePassword(password, user.password);
        if (!isValid) {
            throw new UnauthorizedError();
        }

        const userPending = user.status === "P";

        return {
            authorization: {
                access: createAccessToken(
                    config.accessSecret,
                    config.accessExpiration,
                    user,
                    user.tokenVersion,
                ),
                refresh: createRefreshToken(
                    config.refreshSecret,
                    config.refreshExpiration,
                    user,
                    user.tokenVersion,
                ),
            },
            user: {
                userId: user.userId,
                email: user.email,
                status: user.status,
            },
            message: userPending ? "Account is pending approval" : undefined,
        };
    },
    refresh: async (refreshToken) => {
        let userId: string;
        let tokenVersion: number | undefined;
        try {
            const decoded = verifyRefreshToken(
                config.refreshSecret,
                refreshToken,
            );
            userId = decoded.userId;
            tokenVersion = decoded.tokenVersion;
        } catch (error) {
            throw new UnauthorizedError("Invalid Refresh Token", error);
        }

        const {
            users: [user],
        } = await userRepository.readCredentials(database, {
            users: [{ userId }],
        });

        if (!user || user.status === "B" || user.status === "D") {
            throw new UnauthorizedError("User not found");
        }

        if (user.status === "P") {
            throw new UnauthorizedError("User account access pending");
        }

        if ((tokenVersion ?? 0) !== user.tokenVersion) {
            throw new UnauthorizedError("Refresh token has been revoked");
        }

        return {
            authorization: {
                access: createAccessToken(
                    config.accessSecret,
                    config.accessExpiration,
                    user,
                    user.tokenVersion,
                ),
                refresh: createRefreshToken(
                    config.refreshSecret,
                    config.refreshExpiration,
                    user,
                    user.tokenVersion,
                ),
            },
            user: {
                userId: user.userId,
                email: user.email,
                status: user.status,
            },
        };
    },
});
