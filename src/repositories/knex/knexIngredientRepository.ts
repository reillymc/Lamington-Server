import { SYSTEM_USER_ID } from "../../utils/systemUser.ts";
import type {
    Ingredient,
    IngredientRepository,
} from "../ingredientRepository.ts";
import { createKnexRepository } from "./common/createKnexRepository.ts";
import { toUndefined } from "./common/dataFormatting/toUndefined.ts";
import { withContentAuthor } from "./common/queryBuilders/withContentAuthor.ts";
import { createContentRows } from "./common/repositoryMethods/content.ts";
import { verifyContentPermissions } from "./common/repositoryMethods/contentPermissions.ts";
import type { ContentAuthorColumns } from "./common/rowTypes.ts";
import type { KnexDatabase } from "./knex.ts";
import { ContentTable, IngredientTable, lamington } from "./spec/index.ts";

type IngredientRow = Pick<
    Ingredient,
    "ingredientId" | "name" | "namePlural" | "description"
> &
    ContentAuthorColumns;

const formatIngredient = (
    ingredient: IngredientRow,
): Awaited<
    ReturnType<IngredientRepository["readAll"]>
>["ingredients"][number] => ({
    ingredientId: ingredient.ingredientId,
    name: ingredient.name,
    namePlural: toUndefined(ingredient.namePlural),
    description: toUndefined(ingredient.description),
    owner:
        ingredient.createdBy !== SYSTEM_USER_ID
            ? {
                  userId: ingredient.createdBy,
                  firstName: ingredient.firstName,
              }
            : undefined,
});

const selectIngredients = (db: KnexDatabase) =>
    db(lamington.ingredient)
        .select(
            IngredientTable.ingredientId,
            IngredientTable.namePlural,
            IngredientTable.name,
            IngredientTable.description,
        )
        .leftJoin(
            lamington.content,
            IngredientTable.ingredientId,
            ContentTable.contentId,
        )
        .modify(withContentAuthor);

export const KnexIngredientRepository = createKnexRepository<
    IngredientRepository<KnexDatabase>
>({
    readAll: async (db, { userId, filter }) => {
        const result: IngredientRow[] = await selectIngredients(db)
            .where((builder) => {
                builder.where({ [ContentTable.createdBy]: SYSTEM_USER_ID });
                if (userId !== undefined) {
                    builder.orWhere({ [ContentTable.createdBy]: userId });
                }
            })
            .modify((qb) => {
                if (filter?.owner) {
                    qb.where({ [ContentTable.createdBy]: filter.owner });
                }
            });

        return {
            userId,
            ingredients: result.map(formatIngredient),
        };
    },
    create: async (db, { ingredients, userId }) => {
        const newContent = await createContentRows(
            db,
            userId,
            ingredients.length,
        );

        const ingredientsToCreate = newContent.map(({ contentId }, index) => ({
            ...ingredients[index],
            ingredientId: contentId,
        }));

        await db(lamington.ingredient).insert(
            ingredientsToCreate.map(
                ({ name, ingredientId, description, namePlural }) => ({
                    name,
                    ingredientId,
                    description,
                    namePlural,
                }),
            ),
        );

        const result: IngredientRow[] = await selectIngredients(db).whereIn(
            IngredientTable.ingredientId,
            newContent.map(({ contentId }) => contentId),
        );

        return {
            userId,
            ingredients: result.map(formatIngredient),
        };
    },
    verifyPermissions: async (db, { userId, ingredients }) => {
        const requestedIds = ingredients.map(
            ({ ingredientId }) => ingredientId,
        );

        const permissions = await verifyContentPermissions(
            db,
            userId,
            requestedIds,
            "O",
            {
                table: lamington.ingredient,
                idColumn: IngredientTable.ingredientId,
            },
            { includeSystem: true },
        );

        return {
            userId,
            ingredients: requestedIds.map((ingredientId) => ({
                ingredientId,
                hasPermissions: permissions[ingredientId] ?? false,
            })),
        };
    },
});
