import type { AttachmentService } from "./attachmentService.ts";
import type { AuthenticationService } from "./authenticationService.ts";
import type { BookService } from "./bookService.ts";
import type { CooklistService } from "./cooklistService.ts";
import type { IngredientService } from "./ingredientService.ts";
import type { ListService } from "./listService.ts";
import type { LogService } from "./logService.ts";
import type { MealService } from "./mealService.ts";
import type { PlannerService } from "./plannerService.ts";
import type { RecipeService } from "./recipeService.ts";
import type { TagService } from "./tagService.ts";
import type { UserService } from "./userService.ts";

export type AppServices = {
    attachmentService: AttachmentService;
    authenticationService: AuthenticationService;
    bookService: BookService;
    cooklistService: CooklistService;
    ingredientService: IngredientService;
    listService: ListService;
    logService: LogService;
    mealService: MealService;
    plannerService: PlannerService;
    recipeService: RecipeService;
    tagService: TagService;
    userService: UserService;
};
