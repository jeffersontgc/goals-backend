import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { AppLanguage } from '@/common/enums';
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
    find: jest.fn(),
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

  describe('findLanguagesByUserIds', () => {
    it('devuelve el idioma de cada usuario en una sola consulta', async () => {
      repo.find.mockResolvedValue([
        { userId: 7, language: AppLanguage.ES },
        { userId: 8, language: AppLanguage.EN },
      ]);

      const languages = await svc.findLanguagesByUserIds([7, 8]);

      expect(repo.find).toHaveBeenCalledTimes(1);
      expect(languages).toEqual(
        new Map([
          [7, AppLanguage.ES],
          [8, AppLanguage.EN],
        ]),
      );
    });

    it('sin ids no consulta', async () => {
      expect(await svc.findLanguagesByUserIds([])).toEqual(new Map());
      expect(repo.find).not.toHaveBeenCalled();
    });
  });
});
