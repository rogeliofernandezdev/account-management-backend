import { CloseAccountDay } from '@application/usecases/index.js';
import { AccountDay } from '@domain/aggregates/index.js';
import { Movement } from '@domain/entities/index.js';
import { Money } from '@domain/value-objects/index.js';
import { InMemoryAccountDayRepository } from '@infrastructure/repository/inMemoryAccountDay.repository.js';

const COMMAND = {
  accountNumber: '104020010',
  date: '2026-11-16',
  reportedBalanceInCents: 115_000,
  currency: 'PEN',
};

describe('Closing the day of an account', () => {
  it('closes the day and persists its closed status', async () => {
    const day = AccountDay.open({
      accountNumber: '104020010',
      date: '2026-11-16',
      openingBalance: Money.of(100_000, 'PEN'),
    });
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));
    const accountDayRepository = new InMemoryAccountDayRepository([day]);

    await new CloseAccountDay({ accountDayRepository }).execute(COMMAND);

    const saved = await accountDayRepository.find('104020010', '2026-11-16');
    expect(saved?.status).toBe('CLOSED');
  });

  it('keeps the day open when the bank balance does not match', async () => {
    const accountDayRepository = new InMemoryAccountDayRepository([
      AccountDay.open({
        accountNumber: '104020010',
        date: '2026-11-16',
        openingBalance: Money.of(100_000, 'PEN'),
      }),
    ]);

    await expect(
      new CloseAccountDay({ accountDayRepository }).execute({
        ...COMMAND,
        reportedBalanceInCents: 99_000,
      }),
    ).rejects.toMatchObject({
      code: 'CLOSING_BALANCE_MISMATCH',
      details: ['Al banco le faltan 10.00 PEN.'],
    });

    const saved = await accountDayRepository.find('104020010', '2026-11-16');
    expect(saved?.status).toBe('OPEN');
  });

  it('refuses a day that does not exist', async () => {
    const accountDayRepository = new InMemoryAccountDayRepository();

    await expect(
      new CloseAccountDay({ accountDayRepository }).execute(COMMAND),
    ).rejects.toMatchObject({
      code: 'DAY_NOT_FOUND',
    });
  });
});
