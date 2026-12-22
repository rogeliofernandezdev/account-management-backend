import { CloseAccountDay } from '@application/usecases/index.js';
import { AccountDay } from '@domain/aggregates/index.js';
import { Movement } from '@domain/entities/index.js';
import { Money } from '@domain/value-objects/index.js';
import { configureApp } from '@infrastructure/presentation/http/configureApp.js';
import { CloseAccountDayController } from '@infrastructure/presentation/http/v1/closeAccountDay.controller.js';
import { InMemoryAccountDayRepository } from '@infrastructure/repository/inMemoryAccountDay.repository.js';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

const URL = '/v1/account-days/104020010/2026-11-16/closings';
const CLOSING = {
  reportedBalanceInCents: 115_000,
  currency: 'PEN',
};

describe('POST /v1/account-days/:accountNumber/:date/closings', () => {
  let app: INestApplication;
  let repository: InMemoryAccountDayRepository;
  const httpServer = () => app.getHttpServer() as Parameters<typeof request>[0];

  beforeEach(async () => {
    const day = AccountDay.open({
      accountNumber: '104020010',
      date: '2026-11-16',
      openingBalance: Money.of(100_000, 'PEN'),
    });
    day.addMovement(new Movement('CREDIT', Money.of(25_000, 'PEN'), 'Cobranza'));
    day.addMovement(new Movement('DEBIT', Money.of(10_000, 'PEN'), 'Proveedor'));
    repository = new InMemoryAccountDayRepository([day]);

    const module = await Test.createTestingModule({
      controllers: [CloseAccountDayController],
      providers: [
        {
          provide: CloseAccountDay,
          useFactory: () => new CloseAccountDay({ accountDayRepository: repository }),
        },
      ],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('answers 201 and persists the closed day', async () => {
    await request(httpServer()).post(URL).send(CLOSING).expect(201);

    const day = await repository.find('104020010', '2026-11-16');
    expect(day?.status).toBe('CLOSED');
  });

  it('answers 422 when the body is badly written', async () => {
    await request(httpServer())
      .post(URL)
      .send({ ...CLOSING, reportedBalanceInCents: 1150.5 })
      .expect(422);
  });

  it('answers 400 with the difference when the balance does not match', async () => {
    const response = await request(httpServer())
      .post(URL)
      .send({ ...CLOSING, reportedBalanceInCents: 114_000 })
      .expect(400);

    const body = response.body as {
      error: { code: string; message: string; details: string[] };
    };
    expect(body.error.code).toBe('CLOSING_BALANCE_MISMATCH');
    expect(body.error.details).toEqual(['Al banco le faltan 10.00 PEN.']);

    const day = await repository.find('104020010', '2026-11-16');
    expect(day?.status).toBe('OPEN');
  });

  it('answers 400 with DAY_CLOSED when closing a day that is already closed', async () => {
    await request(httpServer()).post(URL).send(CLOSING).expect(201);

    const response = await request(httpServer()).post(URL).send(CLOSING).expect(400);

    const body = response.body as { error: { code: string } };
    expect(body.error.code).toBe('DAY_CLOSED');
  });

  it('answers 400 with DAY_NOT_FOUND when the day does not exist', async () => {
    const response = await request(httpServer())
      .post('/v1/account-days/104020010/2026-11-17/closings')
      .send(CLOSING)
      .expect(400);

    const body = response.body as { error: { code: string } };
    expect(body.error.code).toBe('DAY_NOT_FOUND');
  });
});
