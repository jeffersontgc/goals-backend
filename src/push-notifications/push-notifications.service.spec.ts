import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { PushToken } from './entities/push-token.entity';
import { PushNotificationsService } from './push-notifications.service';

describe('PushNotificationsService', () => {
  let service: PushNotificationsService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let fetchMock: jest.Mock;

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const moduleRef = await Test.createTestingModule({
      providers: [
        PushNotificationsService,
        { provide: getRepositoryToken(PushToken), useValue: repo },
        {
          provide: ConfigService,
          useValue: { get: () => 'https://exp.host/--/api/v2/push/send' },
        },
      ],
    }).compile();

    service = moduleRef.get(PushNotificationsService);
  });

  it('no llama a Expo si el usuario no tiene tokens', async () => {
    await service.send(7, { title: 'Hola', body: 'Mundo' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envia un mensaje por token registrado', async () => {
    repo.find.mockResolvedValue([
      { id: 1, token: 'ExponentPushToken[aaa]' },
      { id: 2, token: 'ExponentPushToken[bbb]' },
    ]);

    await service.send(7, {
      title: 'Hola',
      body: 'Mundo',
      data: { type: 'test' },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (fetchMock.mock.calls[0][1] as { body: string }).body,
    );
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({
      to: 'ExponentPushToken[aaa]',
      title: 'Hola',
      body: 'Mundo',
      data: { type: 'test' },
    });
  });

  it('borra los tokens que Expo reporta como no registrados', async () => {
    repo.find.mockResolvedValue([
      { id: 1, token: 'ExponentPushToken[aaa]' },
      { id: 2, token: 'ExponentPushToken[bbb]' },
    ]);
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: [
            { status: 'ok' },
            { status: 'error', details: { error: 'DeviceNotRegistered' } },
          ],
        }),
    });

    await service.send(7, { title: 'Hola', body: 'Mundo' });

    expect(repo.delete).toHaveBeenCalledWith({
      token: 'ExponentPushToken[bbb]',
    });
  });

  it('no lanza si Expo responde con error de red', async () => {
    repo.find.mockResolvedValue([{ id: 1, token: 'ExponentPushToken[aaa]' }]);
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(
      service.send(7, { title: 'Hola', body: 'Mundo' }),
    ).resolves.toBeUndefined();
  });

  it('refresca lastSeenAt si el token ya estaba registrado', async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: 'push-1',
      userId: 7,
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
    });

    await service.register(7, {
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
    });

    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, userId: 7 }),
    );
  });

  it('reasigna el token si cambio de dueno', async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: 'push-1',
      userId: 99,
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
    });

    await service.register(7, {
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
    });

    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7 }),
    );
  });

  it('al borrar un token no registrado loguea solo sus ultimos 4 caracteres', async () => {
    const deadToken = 'ExponentPushToken[secretPartOfTheToken9xyz]';
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    repo.find.mockResolvedValue([{ id: 1, token: deadToken }]);
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: [
            { status: 'error', details: { error: 'DeviceNotRegistered' } },
          ],
        }),
    });

    await service.send(7, { title: 'Hola', body: 'Mundo' });

    const logged = logSpy.mock.calls.map(([message]) => String(message));
    expect(logged).toEqual(['borrando token no registrado ***xyz]']);
    expect(logged.join()).not.toContain('secretPartOfTheToken');
    logSpy.mockRestore();
  });

  it('ya no guarda el nombre del dispositivo y vacia el que habia', async () => {
    await service.register(7, {
      token: 'ExponentPushToken[nuevo]',
      platform: 'android',
    });
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ deviceName: null }),
    );

    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: 'push-1',
      userId: 7,
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
      deviceName: 'Telefono de Ana',
    });
    await service.register(7, {
      token: 'ExponentPushToken[aaa]',
      platform: 'android',
    });
    expect(repo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 1, deviceName: null }),
    );
  });
});
