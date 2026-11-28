import knex from "knex";
import { v4 } from "uuid";
import { createLogger, transports } from "winston";
import type { AppConfig } from "../../src/app.ts";
import { setupApp } from "../../src/app.ts";
import { ExtractorUnavailableError } from "../../src/integrations/extractor/errors.ts";
import type { ExtractorClient } from "../../src/integrations/extractor/types.ts";
import type { AppJobs } from "../../src/jobs/index.ts";
import { createErrorHandlerMiddleware } from "../../src/middleware/errorHandler.ts";
import type { AppMiddleware } from "../../src/middleware/index.ts";
import { createLoggerMiddleware } from "../../src/middleware/logger.ts";
import {
    createRateLimiterControlled,
    createRateLimiterLoose,
    createRateLimiterRestrictive,
} from "../../src/middleware/rateLimiters.ts";
import { createRequestIdMiddleware } from "../../src/middleware/requestId.ts";
import { createValidatorMiddleware } from "../../src/middleware/validator.ts";
import type {
    AppRepositories,
    Database,
} from "../../src/repositories/index.ts";
import { KnexAttachmentRepository } from "../../src/repositories/knex/knexAttachmentRepository.ts";
import { KnexBookRepository } from "../../src/repositories/knex/knexBookRepository.ts";
import { KnexCookListRepository } from "../../src/repositories/knex/knexCooklistRepository.ts";
import { KnexIngredientRepository } from "../../src/repositories/knex/knexIngredientRepository.ts";
import { KnexListRepository } from "../../src/repositories/knex/knexListRepository.ts";
import { KnexMealRepository } from "../../src/repositories/knex/knexMealRepository.ts";
import { KnexPlannerRepository } from "../../src/repositories/knex/knexPlannerRepository.ts";
import { KnexRecipeRepository } from "../../src/repositories/knex/knexRecipeRepository.ts";
import { KnexTagRepository } from "../../src/repositories/knex/knexTagRepository.ts";
import { KnexUserRepository } from "../../src/repositories/knex/knexUserRepository.ts";
import type { LogRepository } from "../../src/repositories/logRepository.ts";
import { createAttachmentService } from "../../src/services/attachmentService.ts";
import { createAuthenticationService } from "../../src/services/authenticationService.ts";
import { createBookService } from "../../src/services/bookService.ts";
import { createCooklistService } from "../../src/services/cooklistService.ts";
import type { AppServices } from "../../src/services/index.ts";
import { createIngredientService } from "../../src/services/ingredientService.ts";
import { createListService } from "../../src/services/listService.ts";
import { createLogService } from "../../src/services/logService.ts";
import { createMealService } from "../../src/services/mealService.ts";
import { createPlannerService } from "../../src/services/plannerService.ts";
import { createRecipeService } from "../../src/services/recipeService.ts";
import { createTagService } from "../../src/services/tagService.ts";
import { createUserService } from "../../src/services/userService.ts";
import {
    createPopulateAttachmentUri,
    defaultAttachmentUri,
} from "../../src/utils/attachmentUri.ts";
import testConfig from "./knexfile.testing.ts";

export const accessSecret = v4();
export const refreshSecret = v4();

const populateAttachmentUri = createPopulateAttachmentUri(defaultAttachmentUri);

const defaultLogRepository: LogRepository = {
    readAccessLogs: async () => ({ entries: [] }),
    readErrorLogs: async () => ({ entries: [] }),
};

const defaultAppRepositories: AppRepositories = {
    attachmentRepository: KnexAttachmentRepository,
    bookRepository: KnexBookRepository,
    cooklistRepository: KnexCookListRepository,
    fileRepository: {
        create: async () => [{ attachmentId: v4(), succeeded: true }],
        delete: async () => [{ attachmentId: v4(), succeeded: true }],
    },
    ingredientRepository: KnexIngredientRepository,
    listRepository: KnexListRepository,
    logRepository: defaultLogRepository,
    mealRepository: KnexMealRepository,
    plannerRepository: KnexPlannerRepository,
    recipeRepository: KnexRecipeRepository,
    tagRepository: KnexTagRepository,
    userRepository: KnexUserRepository,
};

export const silentLogger = createLogger({
    transports: [new transports.Console({ silent: true })],
});

const defaultAppMiddleware: AppMiddleware = {
    validator: createValidatorMiddleware({ accessSecret }),
    errorHandler: createErrorHandlerMiddleware({ logger: silentLogger }),
    logger: createLoggerMiddleware({ logger: silentLogger }),
    requestId: createRequestIdMiddleware(),
    rateLimiterControlled: createRateLimiterControlled(),
    rateLimiterLoose: createRateLimiterLoose(),
    rateLimiterRestrictive: createRateLimiterRestrictive(),
};

const defaultAppJobs: AppJobs = {
    refreshIngredientsAsset: {
        run: async () => true,
    },
    createUserStarterData: {
        run: async () => true,
    },
    purgeDeletedUsers: {
        run: async () => true,
    },
    purgeDeletedAttachments: {
        run: async () => true,
    },
};

const defaultExtractor: ExtractorClient = {
    extractRecipeMetadata: async () => {
        throw new ExtractorUnavailableError(
            "Recipe extractor is not configured in tests",
        );
    },
    extractRecipe: async () => {
        throw new ExtractorUnavailableError(
            "Recipe extractor is not configured in tests",
        );
    },
    fetchImage: async () => {
        throw new ExtractorUnavailableError(
            "Recipe extractor is not configured in tests",
        );
    },
};

export const db = knex(testConfig);

export const createTestApp = ({
    database,
    repositories,
    middleware,
    services,
    jobs,
    config,
    extractor = defaultExtractor,
}: {
    database: Database;
    repositories?: Partial<AppRepositories>;
    middleware?: Partial<AppMiddleware>;
    services?: Partial<AppServices>;
    jobs?: Partial<AppJobs>;
    config?: Partial<AppConfig>;
    extractor?: ExtractorClient;
}) => {
    const appRepositories = {
        ...defaultAppRepositories,
        ...repositories,
    };

    const appJobs = {
        ...defaultAppJobs,
        ...jobs,
    };

    return setupApp({
        services: {
            attachmentService: createAttachmentService(
                database,
                appRepositories,
                {
                    populateAttachmentUri,
                    imageFetcher: extractor,
                },
            ),
            authenticationService: createAuthenticationService(
                database,
                appRepositories,
                {
                    accessExpiration: 1000,
                    accessSecret,
                    refreshExpiration: 1000,
                    refreshSecret,
                },
            ),
            bookService: createBookService(database, appRepositories, {
                populateAttachmentUri,
            }),
            cooklistService: createCooklistService(database, appRepositories, {
                populateAttachmentUri,
            }),
            ingredientService: createIngredientService(
                database,
                appRepositories,
                appJobs,
            ),
            listService: createListService(database, appRepositories),
            logService: createLogService(database, appRepositories),
            mealService: createMealService(database, appRepositories, {
                populateAttachmentUri,
            }),
            plannerService: createPlannerService(database, appRepositories, {
                populateAttachmentUri,
            }),
            recipeService: createRecipeService(database, appRepositories, {
                populateAttachmentUri,
                extractor,
            }),
            tagService: createTagService(database, appRepositories),
            userService: createUserService(database, appRepositories, appJobs),
            ...services,
        },
        middleware: {
            ...defaultAppMiddleware,
            rateLimiterControlled: createRateLimiterControlled(),
            rateLimiterLoose: createRateLimiterLoose(),
            rateLimiterRestrictive: createRateLimiterRestrictive(),
            ...middleware,
        },
        config: {
            allowedOrigin: "test.origin",
            externalHost: "https://test.host",
            uploadDirectory: "uploads",
            attachmentDirectory: "uploads",
            assetDirectory: "assets",
            trustProxyHops: 0,
            ...config,
        },
    });
};
