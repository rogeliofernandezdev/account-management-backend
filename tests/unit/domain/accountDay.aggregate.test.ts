import { AccountDay } from '@domain/aggregates/index.js';
import { Movement } from '@domain/entities/index.js';
import { Money } from '@domain/value-objects/index.js';

const dayOf = () =>
  AccountDay.open({
    accountNumber: '104020010',
    date: '2026-11-16',
    openingBalance: Money.of(100_000, 'PEN'),
  });

describe('The day of an account', () => {
  it('calculates its closing as the opening plus the credits minus the debits', () => {
    const day = dayOf();
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));

    expect(day.calculatedClosing.cents).toBe(115_000);
  });

  it('starts open and without movements', () => {
    const day = dayOf();

    expect(day.status).toBe('OPEN');
    expect(day.movements).toHaveLength(0);
    expect(day.calculatedClosing.cents).toBe(100_000);
  });

  it('refuses a movement in another currency than the account', () => {
    const day = dayOf();

    expect(() => day.addMovement(new Movement('CREDIT', Money.of(1, 'USD'), 'Cobranza'))).toThrow(
      expect.objectContaining({ code: 'CURRENCY_MISMATCH' }) as Error,
    );
    expect(day.movements).toHaveLength(0);
  });

  it('refuses a movement when the day is closed', () => {
    const day = AccountDay.read({
      accountNumber: '104020010',
      date: '2026-11-16',
      openingBalance: Money.of(100_000, 'PEN'),
      status: 'CLOSED',
    });

    expect(() => day.addMovement(new Movement('CREDIT', Money.of(1, 'PEN'), 'Cobranza'))).toThrow(
      expect.objectContaining({ code: 'DAY_CLOSED' }) as Error,
    );
  });

  it('closes when the balance reported by the bank equals the calculated closing', () => {
    const day = dayOf();
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));

    day.close(Money.of(115_000, 'PEN'));

    expect(day.status).toBe('CLOSED');
  });

  it('stays open and reports the shortage when the bank reports less than calculated', () => {
    const day = dayOf();
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));

    expect(() => day.close(Money.of(114_000, 'PEN'))).toThrow(
      expect.objectContaining({
        code: 'CLOSING_BALANCE_MISMATCH',
        details: ['Al banco le faltan 10.00 PEN.'],
      }) as Error,
    );
    expect(day.status).toBe('OPEN');
  });

  it('stays open and reports the surplus when the bank reports more than calculated', () => {
    const day = dayOf();
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));

    expect(() => day.close(Money.of(116_000, 'PEN'))).toThrow(
      expect.objectContaining({
        code: 'CLOSING_BALANCE_MISMATCH',
        details: ['Al banco le sobran 10.00 PEN.'],
      }) as Error,
    );
    expect(day.status).toBe('OPEN');
  });

  it('refuses closing in another currency than the account', () => {
    const day = dayOf();

    expect(() => day.close(Money.of(100_000, 'USD'))).toThrow(
      expect.objectContaining({ code: 'CURRENCY_MISMATCH' }) as Error,
    );
    expect(day.status).toBe('OPEN');
  });

  it('refuses closing a day that is already closed', () => {
    const day = dayOf();
    day.close(Money.of(100_000, 'PEN'));

    expect(() => day.close(Money.of(100_000, 'PEN'))).toThrow(
      expect.objectContaining({ code: 'DAY_CLOSED' }) as Error,
    );
  });
});
