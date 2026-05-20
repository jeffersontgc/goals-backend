import { InputType, PartialType } from "@nestjs/graphql";

import { CreateFixedExpenseInput } from "./create-fixed-expense.input";

@InputType()
export class UpdateFixedExpenseInput extends PartialType(CreateFixedExpenseInput) {}
