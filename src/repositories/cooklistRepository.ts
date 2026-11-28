import type { Attachment } from "./attachmentRepository.ts";
import type { Meal } from "./mealRepository.ts";
import type { Database, RepositoryService } from "./repository.ts";
import type { User } from "./userRepository.ts";

export type CookListMealCourse =
    | "breakfast"
    | "lunch"
    | "dinner"
    | "snack"
    | "dessert"
    | "drink"
    | "component"
    | "side";

type CookListMealResponse = {
    mealId: Meal["mealId"];
    course: CookListMealCourse;
    owner: {
        userId: User["userId"];
        firstName: User["firstName"];
    };
    sequence: Meal["sequence"] | null;
    description: Meal["description"] | null;
    source: Meal["source"] | null;
    recipeId: Meal["recipeId"] | null;
    notes: Meal["notes"] | null;
    heroImage: {
        attachmentId: string;
        preview?: string;
    } | null;
};

type ReadAllMealsRequest = {
    userId: User["userId"];
    filter?: {
        courses?: ReadonlyArray<CookListMealCourse>;
        search?: string;
    };
};

type ReadAllMealsResponse = {
    meals: ReadonlyArray<CookListMealResponse>;
};

type CreateCookListMealPayload = {
    course: CookListMealCourse;
    sequence?: Meal["sequence"];
    description?: Meal["description"];
    source?: Meal["source"];
    recipeId?: Meal["recipeId"];
    notes?: Meal["notes"];
    heroImage?: Attachment["attachmentId"];
};

type CreateMealsRequest = {
    userId: User["userId"];
    meals: ReadonlyArray<CreateCookListMealPayload>;
};

type CreateMealsResponse = {
    meals: ReadonlyArray<CookListMealResponse>;
};

type UpdateCookListMealPayload = {
    course?: CookListMealCourse | null;
    sequence?: Meal["sequence"];
    description?: Meal["description"];
    source?: Meal["source"];
    recipeId?: Meal["recipeId"];
    notes?: Meal["notes"];
    heroImage?: Attachment["attachmentId"] | null;
    mealId: Meal["mealId"];
};

type UpdateMealsRequest = {
    userId: User["userId"];
    meals: ReadonlyArray<UpdateCookListMealPayload>;
};

type UpdateMealsResponse = {
    meals: ReadonlyArray<CookListMealResponse>;
};

type DeleteMealsRequest = {
    meals: ReadonlyArray<{
        mealId: Meal["mealId"];
    }>;
};

type DeleteMealsResponse = {
    count: number;
};

type VerifyMealPermissionsRequest = {
    userId: User["userId"];
    meals: ReadonlyArray<{
        mealId: Meal["mealId"];
    }>;
};

type VerifyMealPermissionsResponse = {
    userId: User["userId"];
    meals: ReadonlyArray<{
        mealId: Meal["mealId"];
        hasPermissions: boolean;
    }>;
};

export interface CookListRepository<TDatabase extends Database = Database> {
    createMeals: RepositoryService<
        TDatabase,
        CreateMealsRequest,
        CreateMealsResponse
    >;
    deleteMeals: RepositoryService<
        TDatabase,
        DeleteMealsRequest,
        DeleteMealsResponse
    >;
    readAllMeals: RepositoryService<
        TDatabase,
        ReadAllMealsRequest,
        ReadAllMealsResponse
    >;
    updateMeals: RepositoryService<
        TDatabase,
        UpdateMealsRequest,
        UpdateMealsResponse
    >;
    verifyMealPermissions: RepositoryService<
        TDatabase,
        VerifyMealPermissionsRequest,
        VerifyMealPermissionsResponse
    >;
}
