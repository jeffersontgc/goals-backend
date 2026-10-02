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

  describe('sendWithOutcome', () => {
    const twoTokens = [
      { id: 1, token: 'ExponentPushToken[aaa]' },
      { id: 2, token: 'ExponentPushToken[bbb]' },
    ];
    const respondWith = (tickets: unknown[]): void => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: tickets }),
      });
    };
    const payload = { title: 'Hola', body: 'Mundo' };

    it('sin tokens da no_tokens y no llama a Expo', async () => {
      expect(await service.sendWithOutcome(7, payload)).toBe('no_tokens');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('con al menos un ticket ok da sent', async () => {
      repo.find.mockResolvedValue(twoTokens);
      respondWith([{ status: 'ok' }, { status: 'ok' }]);

      expect(await service.sendWithOutcome(7, payload)).toBe('sent');
    });

    it('si fetch lanza (red o timeout) da failed', async () => {
      repo.find.mockResolvedValue(twoTokens);
      fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));

      expect(await service.sendWithOutcome(7, payload)).toBe('failed');
    });

    it('si Expo responde fuera de 2xx da failed', async () => {
      repo.find.mockResolvedValue(twoTokens);
      fetchMock.mockResolvedValue({ ok: false, status: 503 });

      expect(await service.sendWithOutcome(7, payload)).toBe('failed');
    });

    it('si todos los tickets vienen con error da failed y borra los no registrados', async () => {
      repo.find.mockResolvedValue(twoTokens);
      respondWith([
        { status: 'error', details: { error: 'MessageRateExceeded' } },
        { status: 'error', details: { error: 'DeviceNotRegistered' } },
      ]);

      expect(await service.sendWithOutcome(7, payload)).toBe('failed');
      expect(repo.delete).toHaveBeenCalledWith({
        token: 'ExponentPushToken[bbb]',
      });
    });

    it('un token malo entre varios no es un fallo: sent, y borra el no registrado', async () => {
      repo.find.mockResolvedValue(twoTokens);
      respondWith([
        { status: 'ok' },
        { status: 'error', details: { error: 'DeviceNotRegistered' } },
      ]);

      expect(await service.sendWithOutcome(7, payload)).toBe('sent');
      expect(repo.delete).toHaveBeenCalledTimes(1);
      expect(repo.delete).toHaveBeenCalledWith({
        token: 'ExponentPushToken[bbb]',
      });
    });

    it('envia con timeout para que una peticion colgada cuente como fallo', async () => {
      repo.find.mockResolvedValue(twoTokens);
      respondWith([{ status: 'ok' }, { status: 'ok' }]);

      await service.sendWithOutcome(7, payload);

      const init = fetchMock.mock.calls[0][1] as { signal?: AbortSignal };
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('send sigue sin lanzar en ninguno de los fallos', async () => {
      repo.find.mockResolvedValue(twoTokens);

      fetchMock.mockRejectedValueOnce(new Error('timeout'));
      await expect(service.send(7, payload)).resolves.toBeUndefined();

      fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
      await expect(service.send(7, payload)).resolves.toBeUndefined();

      repo.find.mockRejectedValueOnce(new Error('db caida'));
      await expect(service.send(7, payload)).resolves.toBeUndefined();
    });

    it('los logs de fallo no incluyen tokens', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      repo.find.mockResolvedValue(twoTokens);
      fetchMock.mockRejectedValueOnce(
        new Error('fallo con ExponentPushToken[aaa]'),
      );
      await service.sendWithOutcome(7, payload);
      respondWith([{ status: 'error' }, { status: 'error' }]);
      await service.sendWithOutcome(7, payload);

      const logged = JSON.stringify([
        ...errorSpy.mock.calls,
        ...warnSpy.mock.calls,
      ]);
      expect(logged).not.toContain('ExponentPushToken');
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    });
  });
});
