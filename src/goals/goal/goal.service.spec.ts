import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { GoalStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { Goal } from './entities/goal.entity';
import { GoalEditableFields, GoalRepository } from './goal.repository';
import { GoalService } from './goal.service';

const GOAL_UUID = 'b7c1f0e2-3a4d-4e5f-8a9b-0c1d2e3f4a5b';
const OWNER = { id: 7 } as User;

const buildStoredGoal = (): Goal =>
  Object.assign(new Goal(), {
    id: 1,
    uuid: GOAL_UUID,
    userId: OWNER.id,
    name: 'Laptop',
    targetAmount: '1000.00',
    currentAmount: '0.00',
    status: GoalStatus.PENDING,
    imageUrl: null,
    productLink: null,
    targetDate: null,
    category: null,
  });

/**
 * Repositorio en memoria: cada lectura devuelve una copia, como la BD real, asi
 * que una copia leida antes de un abono queda desactualizada.
 */
const createInMemoryGoalRepository = (stored: Goal) => ({
  findByUuid: jest.fn(async (uuid: string) =>
    uuid === stored.uuid ? Object.assign(new Goal(), stored) : null,
  ),
  updateEditableFields: jest.fn(
    async (_id: number, fields: GoalEditableFields) => {
      Object.assign(stored, fields);
    },
  ),
  save: jest.fn(async (goal: Goal) => Object.assign(stored, goal)),
});

describe('GoalService.update', () => {
  let service: GoalService;
  let stored: Goal;
  let events: { emit: jest.Mock };

  beforeEach(async () => {
    stored = buildStoredGoal();
    events = { emit: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        GoalService,
        {
          provide: GoalRepository,
          useValue: createInMemoryGoalRepository(stored),
        },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();
    service = moduleRef.get(GoalService);
  });

  it('no pisa un abono que entra entre la lectura y la escritura', async () => {
    const repository = createInMemoryGoalRepository(stored);
    const originalFind = repository.findByUuid.getMockImplementation();
    // Primera lectura (la del update): justo despues, entra un abono de 300.
    let isFirstRead = true;
    repository.findByUuid.mockImplementation(async (uuid: string) => {
      const snapshot = await originalFind!(uuid);
      if (isFirstRead) {
        isFirstRead = false;
        Object.assign(stored, {
          currentAmount: '300.00',
          status: GoalStatus.IN_PROGRESS,
        });
      }
      return snapshot;
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        GoalService,
        { provide: GoalRepository, useValue: repository },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    const updated = await moduleRef
      .get(GoalService)
      .update(OWNER, GOAL_UUID, { name: 'Laptop nueva' });

    expect(stored.currentAmount).toBe('300.00');
    expect(stored.status).toBe(GoalStatus.IN_PROGRESS);
    expect(stored.name).toBe('Laptop nueva');
    expect(updated.currentAmount).toBe('300.00');
  });

  it('el historial recibe el antes y el despues distintos', async () => {
    await service.update(OWNER, GOAL_UUID, { name: 'Laptop nueva' });

    expect(events.emit).toHaveBeenCalledWith(
      GOALS_EVENTS.GOAL_UPDATED,
      expect.objectContaining({
        before: expect.objectContaining({ name: 'Laptop' }),
        after: expect.objectContaining({ name: 'Laptop nueva' }),
      }),
    );
  });
});
