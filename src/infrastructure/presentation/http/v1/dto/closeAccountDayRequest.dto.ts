import { IsInt, Matches } from 'class-validator';

export class CloseAccountDayRequestDto {
  /** Whole cents of the currency; it can be negative when the account closes overdrawn. */
  @IsInt()
  reportedBalanceInCents!: number;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;
}
