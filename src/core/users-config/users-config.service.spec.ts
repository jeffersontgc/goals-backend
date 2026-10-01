import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { User } from '@/core/users/entities/user.entity';

import { UsersConfig } from './entities/users-config.entity';
import { DEFAULT_BRAND_COLORS } from './users-config.defaults';
import { UsersConfigService } from './users-config.service';

describe('UsersConfigService', () => {
  let svc: UsersConfigService;

  const repo = {
    create: jest.fn((x: Partial<UsersConfig>) => x),
    save: jest.fn(async (x: Partial<UsersConfig>) => x),
    findOne: jest.fn(),
    update: jest.fn(),
  };

  const user = { id: 7, uuid: 'user-uuid' } as User;

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersConfigService,
        { provide: getRepositoryToken(UsersConfig), useValue: repo },
      ],
    }).compile();
    svc = moduleRef.get(UsersConfigService);
  });

  describe('createDefault', () => {
    it('crea la configuracion con los colores del sistema de diseno', async () => {
      const created = await svc.createDefault(user);

      expect(created).toMatchObject({
        userId: user.id,
        accentColor: '#3452e0',
        sidebarColor: '#111827',
        buttonColor: '#3452e0',
        backgroundColor: '#f6f8fb',
      });
      expect(created.uuid).toEqual(expect.any(String));
    });

    it('usa el repositorio de la transaccion cuando recibe un manager', async () => {
      const txRepo = {
        create: jest.fn((x: Partial<UsersConfig>) => x),
        save: jest.fn(async (x: Partial<UsersConfig>) => x),
      };
      const manager = {
        getRepository: jest.fn(() => txRepo),
      } as unknown as EntityManager;

      const created = await svc.createDefault(user, manager);

      expect(created).toMatchObject(DEFAULT_BRAND_COLORS);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });
});
