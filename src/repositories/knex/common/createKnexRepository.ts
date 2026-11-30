import { mapDatabaseError } from "./databaseErrors.ts";

export const createKnexRepository = <T extends object>(repository: T): T =>
    Object.fromEntries(
        Object.entries(repository).map(([key, value]) => [
            key,
            typeof value === "function"
                ? async (...args: unknown[]) => {
                      try {
                          return await value.apply(repository, args);
                      } catch (error) {
                          throw mapDatabaseError(error);
                      }
                  }
                : value,
        ]),
    ) as T;
