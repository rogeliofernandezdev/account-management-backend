import { AccountDayError } from '@domain/errors/index.js';
import type { Movement } from '@domain/entities/index.js';
import type { Money } from '@domain/value-objects/index.js';

export type AccountDayStatus = 'OPEN' | 'CLOSED';

export interface AccountDayInput {
  accountNumber: string;
  /** The day, `YYYY-MM-DD`. */
  date: string;
  /** The balance the day starts with, in the currency of the account. */
  openingBalance: Money;
  movements?: readonly Movement[];
  status?: AccountDayStatus;
}

function formatCents(absCents: number): string {
  const whole = Math.trunc(absCents / 100);
  const fraction = String(absCents % 100).padStart(2, '0');
  return `${whole}.${fraction}`;
}

/**
 * A day of a bank account: it starts with a balance, collects the movements of the day and, when the bank reports its
 * closing balance, is closed. While it is open it changes only through its methods.
 */
export class AccountDay {
  readonly accountNumber: string;
  readonly date: string;
  readonly openingBalance: Money;
  private readonly _movements: Movement[];
  private _status: AccountDayStatus;

  private constructor(input: AccountDayInput) {
    this.accountNumber = input.accountNumber;
    this.date = input.date;
    this.openingBalance = input.openingBalance;
    this._movements = [...(input.movements ?? [])];
    this._status = input.status ?? 'OPEN';
  }

  /** A day that starts now: open and without movements. */
  static open(
    input: Pick<AccountDayInput, 'accountNumber' | 'date' | 'openingBalance'>,
  ): AccountDay {
    return new AccountDay(input);
  }

  /** A day as its repository read it. */
  static read(input: AccountDayInput): AccountDay {
    return new AccountDay(input);
  }

  get movements(): readonly Movement[] {
    return this._movements;
  }

  get status(): AccountDayStatus {
    return this._status;
  }

  /** The opening balance plus the credits minus the debits. */
  get calculatedClosing(): Money {
    return this._movements.reduce(
      (balance, movement) =>
        movement.kind === 'CREDIT' ? balance.plus(movement.amount) : balance.minus(movement.amount),
      this.openingBalance,
    );
  }

  /**
   * Adds a movement of the day.
   * @throws AccountDayError with DAY_CLOSED or CURRENCY_MISMATCH.
   */
  addMovement(movement: Movement): void {
    if (this._status === 'CLOSED') {
      throw new AccountDayError('DAY_CLOSED', [
        `El día ${this.date} de la cuenta ${this.accountNumber}.`,
      ]);
    }
    if (movement.amount.currency !== this.openingBalance.currency) {
      throw new AccountDayError('CURRENCY_MISMATCH', [
        `La cuenta está en ${this.openingBalance.currency} y el movimiento en ${movement.amount.currency}.`,
      ]);
    }
    this._movements.push(movement);
  }

  /**
   * Closes the day when the balance reported by the bank matches the calculated closing.
   * @throws AccountDayError with DAY_CLOSED, CURRENCY_MISMATCH or CLOSING_BALANCE_MISMATCH.
   */
  close(reportedBalance: Money): void {
    if (this._status === 'CLOSED') {
      throw new AccountDayError('DAY_CLOSED', [
        `El día ${this.date} de la cuenta ${this.accountNumber}.`,
      ]);
    }
    if (reportedBalance.currency !== this.openingBalance.currency) {
      throw new AccountDayError('CURRENCY_MISMATCH', [
        `La cuenta está en ${this.openingBalance.currency} y el saldo reportado en ${reportedBalance.currency}.`,
      ]);
    }
    const difference = reportedBalance.minus(this.calculatedClosing);
    if (!difference.isZero()) {
      const amount = formatCents(Math.abs(difference.cents));
      const detail =
        difference.cents < 0
          ? `Al banco le faltan ${amount} ${difference.currency}.`
          : `Al banco le sobran ${amount} ${difference.currency}.`;
      throw new AccountDayError('CLOSING_BALANCE_MISMATCH', [detail]);
    }
    this._status = 'CLOSED';
  }
}
