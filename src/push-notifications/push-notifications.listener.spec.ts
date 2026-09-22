import { Test } from '@nestjs/testing';

import { PushNotificationsListener } from './push-notifications.listener';
import { PushNotificationsService } from './push-notifications.service';

describe('PushNotificationsListener', () => {
  const send = jest.fn().mockResolvedValue(undefined);
  let listener: PushNotificationsListener;

  beforeEach(async () => {
    send.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        PushNotificationsListener,
        { provide: PushNotificationsService, useValue: { send } },
      ],
    }).compile();
    listener = moduleRef.get(PushNotificationsListener);
  });

  it('envia el push de meta completada con el nombre de la meta', async () => {
    await listener.onGoalCompleted({
      userId: 7,
      goalId: 3,
      goal: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop nueva' },
    });

    expect(send).toHaveBeenCalledWith(7, {
      title: 'Meta completada',
      body: 'Lograste tu meta: Laptop nueva',
      data: { type: 'goal_completed', goalUuid: 'goal-uuid-1' },
    });
  });

  it('no propaga el error si el envio falla', async () => {
    send.mockRejectedValue(new Error('boom'));

    await expect(
      listener.onGoalCompleted({
        userId: 7,
        goalId: 3,
        goal: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop nueva' },
      }),
    ).resolves.toBeUndefined();
  });
});
